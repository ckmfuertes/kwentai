import json
from typing import Any

import httpx

from tests.conftest import DbTestContext


def _bill_payload() -> dict[str, Any]:
    return {
        "title": "Friday Ramen",
        "bill_date": "2026-02-21",
        "currency": "PHP",
        "included_tax_minor": None,
        "printed_total_minor": 90000,
        "payment_note": "GCash 0917-123-4567",
        "paid_by_client_id": "p-ana",
        "participants": [
            {"client_id": "p-ana", "name": "Ana"},
            {"client_id": "p-ben", "name": "Ben"},
        ],
        "items": [
            {
                "name": "Tonkotsu Ramen",
                "quantity": 2,
                "line_total_minor": 90000,
                "allocations": [
                    {"participant_client_id": "p-ana", "weight": 1},
                    {"participant_client_id": "p-ben", "weight": 1},
                ],
            }
        ],
        "adjustments": [],
    }


async def test_public_share_toggle_rotate_revoke_and_no_pii_leak(db_ctx: DbTestContext) -> None:
    alice = await db_ctx.create_profile(email_prefix="secret-owner", display_name="Alice Owner")
    headers = db_ctx.auth_headers(alice)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app),
        base_url="http://test",
    ) as client:
        bill = (await client.post("/api/v1/bills", headers=headers, json=_bill_payload())).json()
        bill_id = bill["id"]
        slug = bill["share_slug"]
        assert bill["is_public"] is False

        # Private bill must return 404.
        assert (await client.get(f"/api/v1/share/{slug}")).status_code == 404

        # Enable public sharing.
        share_on = await client.patch(
            f"/api/v1/bills/{bill_id}/sharing",
            headers=headers,
            json={"is_public": True},
        )
        assert share_on.status_code == 200
        assert share_on.json() == {"share_slug": slug, "is_public": True}

        public_resp = await client.get(f"/api/v1/share/{slug}")
        assert public_resp.status_code == 200
        body = public_resp.json()
        assert body["title"] == "Friday Ramen"
        assert body["payer_name"] == "Ana"
        assert body["payment_note"] == "GCash 0917-123-4567"

        # Ensure zero owner PII or internal DB UUIDs appear anywhere in the public payload.
        serialized = json.dumps(body)
        assert str(alice.id) not in serialized
        assert alice.email not in serialized
        assert "owner_id" not in serialized
        assert bill_id not in serialized
        for p in bill["participants"]:
            assert p["id"] not in serialized
        for item in bill["items"]:
            assert item["id"] not in serialized

        # Mark Ben paid and confirm public view updates live.
        ben_id = bill["participants"][1]["id"]
        await client.patch(
            f"/api/v1/bills/{bill_id}/participants/{ben_id}/payment",
            headers=headers,
            json={"is_paid": True},
        )
        live_resp = await client.get(f"/api/v1/share/{slug}")
        assert live_resp.status_code == 200
        ben_public = next(
            p for p in live_resp.json()["split"]["participants"] if p["name"] == "Ben"
        )
        assert ben_public["is_paid"] is True

        # Rotate slug -> old slug dies, new slug works.
        rotated = await client.patch(
            f"/api/v1/bills/{bill_id}/sharing",
            headers=headers,
            json={"rotate_slug": True},
        )
        assert rotated.status_code == 200
        new_slug = rotated.json()["share_slug"]
        assert new_slug != slug
        assert len(new_slug) >= 16
        assert (await client.get(f"/api/v1/share/{slug}")).status_code == 404
        assert (await client.get(f"/api/v1/share/{new_slug}")).status_code == 200

        # Revoke sharing -> 404 again.
        revoked = await client.patch(
            f"/api/v1/bills/{bill_id}/sharing",
            headers=headers,
            json={"is_public": False},
        )
        assert revoked.status_code == 200
        assert revoked.json()["is_public"] is False
        assert (await client.get(f"/api/v1/share/{new_slug}")).status_code == 404
