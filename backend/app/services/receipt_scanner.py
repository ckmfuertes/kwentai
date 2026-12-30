import asyncio
import inspect
import logging
import uuid
from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any, Literal, Protocol

from fastapi import HTTPException, status
from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models.scan_log import ScanLog
from app.schemas.receipt import ExtractedReceipt, ReceiptReconciliation, ReceiptScanResponse
from app.schemas.split import SplitAdjustmentInput, SplitInput, SplitItemInput
from app.services.splitter import compute_split

MAX_RECEIPT_BYTES = 5 * 1024 * 1024
MODEL_TIMEOUT_SECONDS = 25.0
COUNTED_SCAN_STATUSES = ("success", "not_receipt")

logger = logging.getLogger(__name__)

ScanLogStatus = Literal["success", "not_receipt", "upstream_error"]

RECEIPT_SYSTEM_PROMPT = """\
You extract structured receipt data into JSON.
Rules:
- Set is_receipt to false if the image is not a purchase receipt or invoice.
- Express all monetary values as integer minor units (multiply decimal amounts
  by 100; never use floats).
- Put the combined line total for the whole row (not unit price) in
  line_total_minor.
- Put VAT-inclusive tax strictly in included_tax_minor (informational only);
  never duplicate it in adjustments.
- Put printed additive charges (service charge, additive tax, delivery fee) in
  adjustments with positive amount_minor.
- Put bill-wide discounts or promo vouchers in adjustments with negative amount_minor.
- Default currency to PHP unless the receipt clearly indicates USD, CAD, SGD, or EUR.
- Format receipt_date as YYYY-MM-DD when readable, otherwise null.
- Add concise warnings for blurry, partial, or ambiguous values.
"""


class GeminiRetryableError(Exception):
    """Raised when the Gemini API returns a transient 429 or 503 error."""


class GeminiUpstreamError(Exception):
    """Raised on Gemini timeout, upstream failure, or invalid structured output."""


class ReceiptExtractor(Protocol):
    async def extract(
        self,
        *,
        model: str,
        image_bytes: bytes,
        mime_type: str,
    ) -> ExtractedReceipt: ...


class GoogleGenAIReceiptExtractor:
    def __init__(
        self,
        api_key: str,
        *,
        timeout_seconds: float = MODEL_TIMEOUT_SECONDS,
        client_factory: Callable[[str], Any] | None = None,
    ) -> None:
        self._api_key = api_key
        self._timeout_seconds = timeout_seconds
        self._client_factory = client_factory

    async def extract(
        self,
        *,
        model: str,
        image_bytes: bytes,
        mime_type: str,
    ) -> ExtractedReceipt:
        if not self._api_key.strip():
            raise GeminiUpstreamError("Gemini API key is not configured")

        client = (
            self._client_factory(self._api_key)
            if self._client_factory is not None
            else genai.Client(api_key=self._api_key)
        )
        try:
            image_part = types.Part.from_bytes(data=image_bytes, mime_type=mime_type)
            config = types.GenerateContentConfig(
                system_instruction=RECEIPT_SYSTEM_PROMPT,
                response_mime_type="application/json",
                response_schema=ExtractedReceipt,
            )
            response = await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=model,
                    contents=["Extract receipt data as JSON.", image_part],
                    config=config,
                ),
                timeout=self._timeout_seconds,
            )
        except TimeoutError as exc:
            logger.warning(
                "Gemini request timed out (model=%s, timeout=%ss)",
                model,
                self._timeout_seconds,
            )
            raise GeminiUpstreamError("Gemini request timed out") from exc
        except genai_errors.APIError as exc:
            if exc.code in (429, 503):
                logger.warning("Gemini transient error (model=%s, status=%s)", model, exc.code)
                raise GeminiRetryableError(f"Gemini transient error (status {exc.code})") from exc
            logger.warning("Gemini API error (model=%s, status=%s, error=%s)", model, exc.code, exc)
            raise GeminiUpstreamError(f"Gemini API error (status {exc.code})") from exc
        except Exception as exc:
            logger.warning(
                "Gemini request failed (model=%s, error=%s: %s)",
                model,
                type(exc).__name__,
                exc,
            )
            raise GeminiUpstreamError("Gemini request failed") from exc
        finally:
            aio = getattr(client, "aio", None)
            aclose = getattr(aio, "aclose", None)
            if callable(aclose):
                close_result = aclose()
                if inspect.isawaitable(close_result):
                    await close_result

        try:
            parsed = getattr(response, "parsed", None)
            if isinstance(parsed, ExtractedReceipt):
                return ExtractedReceipt.model_validate(parsed.model_dump())
            text = getattr(response, "text", None)
            if text:
                return ExtractedReceipt.model_validate_json(text)
        except ValidationError as exc:
            logger.warning(
                "Gemini returned invalid structured output (model=%s, error=%s)",
                model,
                exc,
            )
            raise GeminiUpstreamError("Invalid structured receipt output") from exc

        logger.warning("Gemini returned empty response (model=%s)", model)
        raise GeminiUpstreamError("Empty response from Gemini")


def build_receipt_extractor(settings: Settings) -> ReceiptExtractor:
    return GoogleGenAIReceiptExtractor(settings.GEMINI_API_KEY.get_secret_value())


def detect_image_mime_type(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def validate_receipt_bytes(data: bytes) -> str:
    if len(data) > MAX_RECEIPT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Receipt image exceeds 5 MB limit",
        )
    mime_type = detect_image_mime_type(data)
    if mime_type is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported image format; only JPEG, PNG, and WebP are allowed",
        )
    return mime_type


async def _enforce_daily_quotas(
    session: AsyncSession,
    user_id: uuid.UUID,
    today_utc: date,
    settings: Settings,
) -> None:
    row = (
        await session.execute(
            select(
                func.count(ScanLog.id).filter(ScanLog.user_id == user_id),
                func.count(ScanLog.id),
            ).where(
                ScanLog.scanned_date == today_utc,
                ScanLog.status.in_(COUNTED_SCAN_STATUSES),
            )
        )
    ).one()
    user_count, global_count = int(row[0]), int(row[1])

    if user_count >= settings.DAILY_SCAN_LIMIT:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Daily receipt scan limit reached",
        )
    if global_count >= settings.GLOBAL_DAILY_SCAN_LIMIT:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Global daily receipt scan limit reached",
        )


def _build_reconciliation(extracted: ExtractedReceipt) -> ReceiptReconciliation:
    result = compute_split(
        SplitInput(
            participants=[],
            items=[
                SplitItemInput(
                    item_id=str(idx),
                    name=item.name,
                    quantity=item.quantity,
                    line_total_minor=item.line_total_minor,
                )
                for idx, item in enumerate(extracted.items)
            ],
            adjustments=[
                SplitAdjustmentInput(
                    label=adj.label,
                    amount_minor=adj.amount_minor,
                    distribution=adj.distribution,
                )
                for adj in extracted.adjustments
            ],
            included_tax_minor=extracted.included_tax_minor,
            printed_total_minor=extracted.printed_total_minor,
        )
    )
    return ReceiptReconciliation(
        items_subtotal_minor=result.items_subtotal_minor,
        adjustments_total_minor=result.adjustments_total_minor,
        computed_total_minor=result.computed_total_minor,
        printed_total_minor=result.printed_total_minor,
        reconciliation_delta_minor=result.reconciliation_delta_minor,
        included_tax_minor=result.included_tax_minor,
    )


async def _record_scan_log(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    scanned_date: date,
    model_used: str,
    log_status: ScanLogStatus,
) -> None:
    session.add(
        ScanLog(
            user_id=user_id,
            scanned_date=scanned_date,
            model_used=model_used,
            status=log_status,
        )
    )
    await session.commit()


async def scan_receipt(
    *,
    session: AsyncSession,
    user_id: uuid.UUID,
    image_bytes: bytes,
    settings: Settings,
    extractor: ReceiptExtractor,
) -> ReceiptScanResponse:
    mime_type = validate_receipt_bytes(image_bytes)
    today_utc = datetime.now(UTC).date()
    await _enforce_daily_quotas(session, user_id, today_utc, settings)
    # Release DB connection back to the pool while waiting on Gemini.
    await session.rollback()

    primary_model = settings.GEMINI_PRIMARY_MODEL.strip()
    fallback_model = settings.GEMINI_FALLBACK_MODEL.strip()
    if not primary_model:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Receipt scanner model is not configured",
        )

    model_used = primary_model
    try:
        try:
            extracted = await extractor.extract(
                model=primary_model,
                image_bytes=image_bytes,
                mime_type=mime_type,
            )
        except GeminiRetryableError:
            if not fallback_model or fallback_model == primary_model:
                raise
            model_used = fallback_model
            extracted = await extractor.extract(
                model=fallback_model,
                image_bytes=image_bytes,
                mime_type=mime_type,
            )
    except (GeminiRetryableError, GeminiUpstreamError) as exc:
        await _record_scan_log(
            session,
            user_id=user_id,
            scanned_date=today_utc,
            model_used=model_used,
            log_status="upstream_error",
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Receipt scanner is temporarily unavailable",
        ) from exc

    if not extracted.is_receipt:
        await _record_scan_log(
            session,
            user_id=user_id,
            scanned_date=today_utc,
            model_used=model_used,
            log_status="not_receipt",
        )
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Uploaded image does not appear to be a receipt",
        )

    reconciliation = _build_reconciliation(extracted)
    await _record_scan_log(
        session,
        user_id=user_id,
        scanned_date=today_utc,
        model_used=model_used,
        log_status="success",
    )
    return ReceiptScanResponse(
        receipt=extracted,
        reconciliation=reconciliation,
        model_used=model_used,
    )
