import json
from pathlib import Path

import httpx

from app.core.config import Settings
from app.main import create_app


def _make_app() -> httpx.ASGITransport:
    return httpx.ASGITransport(app=create_app(Settings(ENVIRONMENT="test")))


async def test_demo_bills_and_split_preview_parity() -> None:
    async with httpx.AsyncClient(transport=_make_app(), base_url="http://test") as client:
        demo_resp = await client.get("/api/v1/demo/bills")
        assert demo_resp.status_code == 200
        bills = demo_resp.json()
        assert len(bills) == 3

        by_slug = {bill["slug"]: bill for bill in bills}
        assert "ph-vat-dinner" in by_slug
        assert "coffee-run-promo" in by_slug
        assert "grocery-unassigned" in by_slug

        for bill in bills:
            split = bill["split"]
            total_assigned = sum(p["total_minor"] for p in split["participants"])
            assert (
                total_assigned + split["unassigned"]["total_minor"] == split["computed_total_minor"]
            )

            preview_resp = await client.post("/api/v1/split/preview", json=bill["draft"])
            assert preview_resp.status_code == 200
            assert preview_resp.json() == split

        # Coffee run excludes zero-item participant Sam from equal delivery fee.
        sam = next(
            p for p in by_slug["coffee-run-promo"]["split"]["participants"] if p["name"] == "Sam"
        )
        assert sam["total_minor"] == 0
        assert sam["owes_minor"] == 0

        # Grocery run shows unassigned proportional tax and non-zero reconciliation delta.
        grocery_split = by_slug["grocery-unassigned"]["split"]
        assert grocery_split["unassigned"]["total_minor"] > 0
        assert grocery_split["reconciliation_delta_minor"] == 10

        static_demo_path = (
            Path(__file__).resolve().parents[2] / "frontend" / "src" / "lib" / "demo-bills.json"
        )
        assert json.loads(static_demo_path.read_text(encoding="utf-8")) == bills


async def test_split_preview_rejects_invalid_references() -> None:
    async with httpx.AsyncClient(transport=_make_app(), base_url="http://test") as client:
        resp = await client.post(
            "/api/v1/split/preview",
            json={
                "participants": [{"client_id": "a", "name": "Alice"}],
                "items": [],
                "adjustments": [],
                "paid_by_client_id": "unknown",
            },
        )
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"


async def test_split_preview_rejects_oversized_payload() -> None:
    async with httpx.AsyncClient(transport=_make_app(), base_url="http://test") as client:
        resp = await client.post(
            "/api/v1/split/preview",
            json={
                "participants": [{"client_id": f"p{i}", "name": f"P{i}"} for i in range(101)],
                "items": [],
                "adjustments": [],
            },
        )
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "validation_error"
