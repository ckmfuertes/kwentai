import asyncio
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import func, select

from app.api.v1.receipts import get_receipt_extractor
from app.core.config import Settings
from app.models.bill import Bill
from app.models.scan_log import ScanLog
from app.schemas.receipt import ExtractedAdjustment, ExtractedItem, ExtractedReceipt
from app.services.receipt_scanner import (
    COUNTED_SCAN_STATUSES,
    MAX_RECEIPT_BYTES,
    GeminiRetryableError,
    GeminiUpstreamError,
    GoogleGenAIReceiptExtractor,
)
from tests.conftest import TEST_SUPABASE_URL, DbTestContext

JPEG_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01"
PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
WEBP_BYTES = b"RIFF\x24\x00\x00\x00WEBPVP8 "

PRIMARY_MODEL = "gemini-primary-test"
FALLBACK_MODEL = "gemini-fallback-test"


def _sample_receipt(*, receipt_date: str | None = "2026-12-30") -> ExtractedReceipt:
    return ExtractedReceipt(
        is_receipt=True,
        merchant_name="Kape & Co.",
        receipt_date=receipt_date,
        currency="PHP",
        items=[
            ExtractedItem(name="Iced Latte", quantity=2, line_total_minor=36000),
            ExtractedItem(name="Ensaymada", quantity=1, line_total_minor=14000),
        ],
        adjustments=[
            ExtractedAdjustment(label="Service Charge", amount_minor=5000),
            ExtractedAdjustment(label="Promo Voucher", amount_minor=-2000),
        ],
        included_tax_minor=5357,
        printed_total_minor=52500,
    )


class FakeExtractor:
    def __init__(self, outcomes: Sequence[ExtractedReceipt | Exception]) -> None:
        self._outcomes = list(outcomes)
        self.calls: list[tuple[str, str]] = []

    async def extract(
        self,
        *,
        model: str,
        image_bytes: bytes,
        mime_type: str,
    ) -> ExtractedReceipt:
        _ = image_bytes
        self.calls.append((model, mime_type))
        if not self._outcomes:
            raise AssertionError("Unexpected extra call to extractor")
        outcome = self._outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


def _configure_scanner_app(
    db_ctx: DbTestContext,
    extractor: FakeExtractor,
    *,
    daily_limit: int = 15,
    global_limit: int = 100,
) -> None:
    db_ctx.app.state.settings = Settings(
        ENVIRONMENT="test",
        SUPABASE_URL=TEST_SUPABASE_URL,
        DEV_AUTO_PROVISION_ACTIVE_PROFILE=False,
        GEMINI_API_KEY=SecretStr("test-api-key"),
        GEMINI_PRIMARY_MODEL=PRIMARY_MODEL,
        GEMINI_FALLBACK_MODEL=FALLBACK_MODEL,
        DAILY_SCAN_LIMIT=daily_limit,
        GLOBAL_DAILY_SCAN_LIMIT=global_limit,
    )
    db_ctx.app.dependency_overrides[get_receipt_extractor] = lambda: extractor


async def _scan_logs_for_user(db_ctx: DbTestContext, user_id: uuid.UUID) -> list[ScanLog]:
    async with db_ctx.session_factory() as session:
        rows = await session.scalars(
            select(ScanLog).where(ScanLog.user_id == user_id).order_by(ScanLog.created_at.asc())
        )
        return list(rows)


async def _bill_count_for_user(db_ctx: DbTestContext, user_id: uuid.UUID) -> int:
    async with db_ctx.session_factory() as session:
        return int(
            await session.scalar(select(func.count(Bill.id)).where(Bill.owner_id == user_id)) or 0
        )


@pytest.mark.parametrize(
    ("payload", "content_type", "expected_mime"),
    [
        (JPEG_BYTES, "application/octet-stream", "image/jpeg"),
        (PNG_BYTES, "text/plain", "image/png"),
        (WEBP_BYTES, "image/jpeg", "image/webp"),
    ],
)
async def test_scan_valid_receipt_formats_and_reconciliation(
    db_ctx: DbTestContext,
    payload: bytes,
    content_type: str,
    expected_mime: str,
) -> None:
    user = await db_ctx.create_profile(email_prefix="scan-ok")
    extractor = FakeExtractor([_sample_receipt(receipt_date="30/12/2026")])
    _configure_scanner_app(db_ctx, extractor)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app), base_url="http://test"
    ) as client:
        resp = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("receipt.bin", payload, content_type)},
        )

    assert resp.status_code == 200
    body = resp.json()
    assert body["model_used"] == PRIMARY_MODEL
    assert body["receipt"]["merchant_name"] == "Kape & Co."
    assert body["receipt"]["receipt_date"] is None
    assert body["receipt"]["warnings"] == ["Unrecognized receipt date format; please verify."]
    assert body["reconciliation"] == {
        "items_subtotal_minor": 50000,
        "adjustments_total_minor": 3000,
        "computed_total_minor": 53000,
        "printed_total_minor": 52500,
        "reconciliation_delta_minor": 500,
        "included_tax_minor": 5357,
    }
    assert extractor.calls == [(PRIMARY_MODEL, expected_mime)]

    logs = await _scan_logs_for_user(db_ctx, user.id)
    assert len(logs) == 1
    assert logs[0].status == "success"
    assert logs[0].model_used == PRIMARY_MODEL
    assert await _bill_count_for_user(db_ctx, user.id) == 0


async def test_scan_non_receipt_returns_422_and_counts_toward_quota(
    db_ctx: DbTestContext,
) -> None:
    user = await db_ctx.create_profile(email_prefix="not-receipt")
    extractor = FakeExtractor([ExtractedReceipt(is_receipt=False)])
    _configure_scanner_app(db_ctx, extractor, daily_limit=1)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app), base_url="http://test"
    ) as client:
        first = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("cat.jpg", JPEG_BYTES, "image/jpeg")},
        )
        second = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("receipt.jpg", JPEG_BYTES, "image/jpeg")},
        )

    assert first.status_code == 422
    assert first.json()["error"]["code"] == "unprocessable_entity"
    assert second.status_code == 429
    assert second.json()["error"]["code"] == "rate_limit_exceeded"
    assert len(extractor.calls) == 1

    logs = await _scan_logs_for_user(db_ctx, user.id)
    assert len(logs) == 1
    assert logs[0].status == "not_receipt"


async def test_scan_retryable_error_retries_once_on_fallback_model(db_ctx: DbTestContext) -> None:
    user = await db_ctx.create_profile(email_prefix="fallback")
    extractor = FakeExtractor([GeminiRetryableError("429"), _sample_receipt()])
    _configure_scanner_app(db_ctx, extractor)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app), base_url="http://test"
    ) as client:
        resp = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("receipt.png", PNG_BYTES, "image/png")},
        )

    assert resp.status_code == 200
    assert resp.json()["model_used"] == FALLBACK_MODEL
    assert extractor.calls == [
        (PRIMARY_MODEL, "image/png"),
        (FALLBACK_MODEL, "image/png"),
    ]

    logs = await _scan_logs_for_user(db_ctx, user.id)
    assert len(logs) == 1
    assert logs[0].status == "success"
    assert logs[0].model_used == FALLBACK_MODEL


async def test_scan_upstream_failures_return_503_and_do_not_burn_quota(
    db_ctx: DbTestContext,
) -> None:
    user = await db_ctx.create_profile(email_prefix="upstream-err")
    extractor = FakeExtractor(
        [
            GeminiRetryableError("429"),
            GeminiUpstreamError("fallback 500"),
            GeminiUpstreamError("timeout"),
            _sample_receipt(),
        ]
    )
    _configure_scanner_app(db_ctx, extractor, daily_limit=1)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app), base_url="http://test"
    ) as client:
        double_fail = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("a.jpg", JPEG_BYTES, "image/jpeg")},
        )
        direct_fail = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("b.jpg", JPEG_BYTES, "image/jpeg")},
        )
        success = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("c.jpg", JPEG_BYTES, "image/jpeg")},
        )

    assert double_fail.status_code == 503
    assert double_fail.json()["error"]["code"] == "service_unavailable"
    assert direct_fail.status_code == 503
    assert success.status_code == 200
    assert [c[0] for c in extractor.calls] == [
        PRIMARY_MODEL,
        FALLBACK_MODEL,
        PRIMARY_MODEL,
        PRIMARY_MODEL,
    ]

    logs = await _scan_logs_for_user(db_ctx, user.id)
    assert [log.status for log in logs] == ["upstream_error", "upstream_error", "success"]
    assert [log.model_used for log in logs] == [FALLBACK_MODEL, PRIMARY_MODEL, PRIMARY_MODEL]


async def test_scan_rejects_oversized_file_with_413(db_ctx: DbTestContext) -> None:
    user = await db_ctx.create_profile(email_prefix="oversized")
    extractor = FakeExtractor([])
    _configure_scanner_app(db_ctx, extractor)

    oversized = JPEG_BYTES + (b"\x00" * (MAX_RECEIPT_BYTES + 1 - len(JPEG_BYTES)))
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app), base_url="http://test"
    ) as client:
        resp = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("huge.jpg", oversized, "image/jpeg")},
        )

    assert resp.status_code == 413
    assert resp.json()["error"]["code"] == "payload_too_large"
    assert extractor.calls == []
    assert await _scan_logs_for_user(db_ctx, user.id) == []


@pytest.mark.parametrize(
    ("payload", "filename"),
    [
        (b"%PDF-1.7 fake document", "receipt.jpg"),
        (b"just plain text", "receipt.png"),
        (b"", "empty.webp"),
    ],
)
async def test_scan_rejects_spoofed_or_empty_mime_with_415(
    db_ctx: DbTestContext,
    payload: bytes,
    filename: str,
) -> None:
    user = await db_ctx.create_profile(email_prefix="spoofed")
    extractor = FakeExtractor([])
    _configure_scanner_app(db_ctx, extractor)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app), base_url="http://test"
    ) as client:
        resp = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": (filename, payload, "image/jpeg")},
        )

    assert resp.status_code == 415
    assert resp.json()["error"]["code"] == "unsupported_media_type"
    assert extractor.calls == []
    assert await _scan_logs_for_user(db_ctx, user.id) == []


async def test_scan_enforces_per_user_daily_quota(db_ctx: DbTestContext) -> None:
    user = await db_ctx.create_profile(email_prefix="user-quota")
    extractor = FakeExtractor([_sample_receipt(), _sample_receipt()])
    _configure_scanner_app(db_ctx, extractor, daily_limit=2, global_limit=10)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app), base_url="http://test"
    ) as client:
        r1 = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("1.jpg", JPEG_BYTES, "image/jpeg")},
        )
        r2 = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("2.jpg", JPEG_BYTES, "image/jpeg")},
        )
        r3 = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("3.jpg", JPEG_BYTES, "image/jpeg")},
        )

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r3.status_code == 429
    assert r3.json()["error"]["code"] == "rate_limit_exceeded"
    assert len(extractor.calls) == 2
    assert len(await _scan_logs_for_user(db_ctx, user.id)) == 2


async def test_scan_enforces_global_daily_quota(db_ctx: DbTestContext) -> None:
    user_a = await db_ctx.create_profile(email_prefix="global-a")
    user_b = await db_ctx.create_profile(email_prefix="global-b")
    async with db_ctx.session_factory() as session:
        existing = int(
            await session.scalar(
                select(func.count(ScanLog.id)).where(
                    ScanLog.scanned_date == datetime.now(UTC).date(),
                    ScanLog.status.in_(COUNTED_SCAN_STATUSES),
                )
            )
            or 0
        )
    extractor = FakeExtractor([_sample_receipt(), _sample_receipt()])
    _configure_scanner_app(db_ctx, extractor, daily_limit=10, global_limit=existing + 2)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app), base_url="http://test"
    ) as client:
        r1 = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user_a),
            files={"file": ("1.jpg", JPEG_BYTES, "image/jpeg")},
        )
        r2 = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user_a),
            files={"file": ("2.jpg", JPEG_BYTES, "image/jpeg")},
        )
        r3 = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user_b),
            files={"file": ("3.jpg", JPEG_BYTES, "image/jpeg")},
        )

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r3.status_code == 429
    assert r3.json()["error"]["code"] == "rate_limit_exceeded"
    assert len(extractor.calls) == 2
    assert await _scan_logs_for_user(db_ctx, user_b.id) == []


async def test_scan_rejects_pending_user_with_403(db_ctx: DbTestContext) -> None:
    pending = await db_ctx.create_profile(email_prefix="pending", status="pending")
    extractor = FakeExtractor([])
    _configure_scanner_app(db_ctx, extractor)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app), base_url="http://test"
    ) as client:
        resp = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(pending),
            files={"file": ("receipt.jpg", JPEG_BYTES, "image/jpeg")},
        )

    assert resp.status_code == 403
    assert resp.json()["error"]["code"] == "forbidden"
    assert extractor.calls == []
    assert await _scan_logs_for_user(db_ctx, pending.id) == []


async def test_concurrent_scans_respect_daily_quota_atomically(db_ctx: DbTestContext) -> None:
    user = await db_ctx.create_profile(email_prefix="burst-quota")
    calls = 0

    class SlowExtractor:
        async def extract(
            self,
            *,
            model: str,
            image_bytes: bytes,
            mime_type: str,
        ) -> ExtractedReceipt:
            nonlocal calls
            _ = (model, image_bytes, mime_type)
            calls += 1
            await asyncio.sleep(0.05)
            return _sample_receipt()

    _configure_scanner_app(
        db_ctx,
        SlowExtractor(),  # type: ignore[arg-type]
        daily_limit=2,
        global_limit=100,
    )

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app), base_url="http://test"
    ) as client:
        responses = await asyncio.gather(
            *[
                client.post(
                    "/api/v1/receipts/scan",
                    headers=db_ctx.auth_headers(user),
                    files={"file": (f"{idx}.jpg", JPEG_BYTES, "image/jpeg")},
                )
                for idx in range(5)
            ]
        )

    statuses = sorted(r.status_code for r in responses)
    assert statuses == [200, 200, 429, 429, 429]
    assert calls == 2
    logs = await _scan_logs_for_user(db_ctx, user.id)
    assert [log.status for log in logs] == ["success", "success"]


async def test_stale_pending_scan_log_does_not_block_quota(db_ctx: DbTestContext) -> None:
    from datetime import timedelta

    user = await db_ctx.create_profile(email_prefix="stale-pending")
    now = datetime.now(UTC)
    async with db_ctx.session_factory() as session:
        session.add(
            ScanLog(
                user_id=user.id,
                scanned_date=now.date(),
                model_used=PRIMARY_MODEL,
                status="pending",
                created_at=now - timedelta(minutes=3),
            )
        )
        await session.commit()

    extractor = FakeExtractor([_sample_receipt()])
    _configure_scanner_app(db_ctx, extractor, daily_limit=1, global_limit=100)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app), base_url="http://test"
    ) as client:
        resp = await client.post(
            "/api/v1/receipts/scan",
            headers=db_ctx.auth_headers(user),
            files={"file": ("fresh.jpg", JPEG_BYTES, "image/jpeg")},
        )

    assert resp.status_code == 200
    assert len(extractor.calls) == 1


def _fake_genai_client(generate_content: Any, closed: list[bool]) -> Any:
    async def aclose() -> None:
        closed.append(True)

    return SimpleNamespace(
        aio=SimpleNamespace(
            models=SimpleNamespace(generate_content=generate_content),
            aclose=aclose,
        )
    )


async def test_google_genai_extractor_empty_key_raises_upstream_error() -> None:
    extractor = GoogleGenAIReceiptExtractor(api_key="   ")
    with pytest.raises(GeminiUpstreamError, match="API key"):
        await extractor.extract(model=PRIMARY_MODEL, image_bytes=JPEG_BYTES, mime_type="image/jpeg")


async def test_google_genai_extractor_timeout_raises_upstream_error_and_closes() -> None:
    closed: list[bool] = []

    async def slow_generate(**_kwargs: Any) -> Any:
        await asyncio.sleep(1.0)
        return SimpleNamespace(parsed=None, text=None)

    extractor = GoogleGenAIReceiptExtractor(
        api_key="test-key",
        timeout_seconds=0.02,
        client_factory=lambda _key: _fake_genai_client(slow_generate, closed),
    )
    with pytest.raises(GeminiUpstreamError, match="timed out"):
        await extractor.extract(model=PRIMARY_MODEL, image_bytes=JPEG_BYTES, mime_type="image/jpeg")
    assert closed == [True]


@pytest.mark.parametrize("mode", ["parsed", "text"])
async def test_google_genai_extractor_parses_valid_response_and_closes(mode: str) -> None:
    closed: list[bool] = []
    sample = _sample_receipt(receipt_date="30/12/2026")
    response = (
        SimpleNamespace(parsed=sample, text=None)
        if mode == "parsed"
        else SimpleNamespace(parsed=None, text=sample.model_dump_json())
    )

    async def valid_generate(**_kwargs: Any) -> Any:
        return response

    extractor = GoogleGenAIReceiptExtractor(
        api_key="test-key",
        client_factory=lambda _key: _fake_genai_client(valid_generate, closed),
    )
    result = await extractor.extract(
        model=PRIMARY_MODEL,
        image_bytes=JPEG_BYTES,
        mime_type="image/jpeg",
    )

    assert result.merchant_name == "Kape & Co."
    assert result.receipt_date is None
    assert result.warnings == ["Unrecognized receipt date format; please verify."]
    assert len(result.items) == 2
    assert closed == [True]


async def test_google_genai_extractor_malformed_json_raises_upstream_error_and_closes() -> None:
    closed: list[bool] = []

    async def bad_json_generate(**_kwargs: Any) -> Any:
        return SimpleNamespace(parsed=None, text="{not valid json")

    extractor = GoogleGenAIReceiptExtractor(
        api_key="test-key",
        client_factory=lambda _key: _fake_genai_client(bad_json_generate, closed),
    )
    with pytest.raises(GeminiUpstreamError, match="Invalid structured"):
        await extractor.extract(model=PRIMARY_MODEL, image_bytes=JPEG_BYTES, mime_type="image/jpeg")
    assert closed == [True]
