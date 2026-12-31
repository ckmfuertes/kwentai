import asyncio
import uuid
from typing import Any

import httpx
import pytest

from tests.conftest import DbTestContext


def _sample_bill_payload() -> dict[str, Any]:
    return {
        "title": "Team Dinner",
        "bill_date": "2026-02-14",
        "currency": "PHP",
        "included_tax_minor": 12000,
        "printed_total_minor": 110000,
        "payment_note": "GCash 0917-000-0000",
        "paid_by_client_id": "c-ana",
        "participants": [
            {"client_id": "c-ana", "name": "Ana"},
            {"client_id": "c-ben", "name": "Ben"},
            {"client_id": "c-carla", "name": "Carla"},
        ],
        "items": [
            {
                "name": "Platter",
                "quantity": 1,
                "line_total_minor": 100000,
                "allocations": [
                    {"participant_client_id": "c-ana", "weight": 1},
                    {"participant_client_id": "c-ben", "weight": 1},
                    {"participant_client_id": "c-carla", "weight": 1},
                ],
            }
        ],
        "adjustments": [
            {"label": "Service Charge", "amount_minor": 10000, "distribution": "proportional"}
        ],
    }


async def test_bills_crud_and_summary_counts(db_ctx: DbTestContext) -> None:
    alice = await db_ctx.create_profile(email_prefix="alice", display_name="Alice")
    headers = db_ctx.auth_headers(alice)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app),
        base_url="http://test",
    ) as client:
        older = _sample_bill_payload()
        older["title"] = "Older Bill"
        older["bill_date"] = "2026-01-10"
        create_older = await client.post("/api/v1/bills", headers=headers, json=older)
        assert create_older.status_code == 201

        create_resp = await client.post(
            "/api/v1/bills",
            headers=headers,
            json=_sample_bill_payload(),
        )
        assert create_resp.status_code == 201
        bill = create_resp.json()
        bill_id = bill["id"]
        assert bill["split"]["computed_total_minor"] == 110000
        assert bill["split"]["reconciliation_delta_minor"] == 0
        assert [p["sort_order"] for p in bill["participants"]] == [0, 1, 2]
        assert bill["paid_by_participant_id"] == bill["participants"][0]["id"]

        list_resp = await client.get("/api/v1/bills", headers=headers)
        assert list_resp.status_code == 200
        page = list_resp.json()
        assert page["has_more"] is False
        summaries = page["items"]
        assert [s["title"] for s in summaries] == ["Team Dinner", "Older Bill"]
        assert summaries[0]["participant_count"] == 3
        assert summaries[0]["paid_count"] == 0
        assert summaries[0]["unpaid_count"] == 2

        get_resp = await client.get(f"/api/v1/bills/{bill_id}", headers=headers)
        assert get_resp.status_code == 200
        fetched = get_resp.json()
        assert fetched["id"] == bill_id
        assert len(fetched["items"]) == 1
        assert fetched["items"][0]["name"] == "Platter"
        assert len(fetched["items"][0]["allocations"]) == 3
        assert len(fetched["adjustments"]) == 1
        assert fetched["adjustments"][0]["amount_minor"] == 10000

        delete_resp = await client.delete(f"/api/v1/bills/{bill_id}", headers=headers)
        assert delete_resp.status_code == 204

        missing_resp = await client.get(f"/api/v1/bills/{bill_id}", headers=headers)
        assert missing_resp.status_code == 404


async def test_bola_and_inactive_user_guards(db_ctx: DbTestContext) -> None:
    alice = await db_ctx.create_profile(email_prefix="alice", display_name="Alice")
    bob = await db_ctx.create_profile(email_prefix="bob", display_name="Bob")
    pending = await db_ctx.create_profile(email_prefix="pending", status="pending")

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app),
        base_url="http://test",
    ) as client:
        created = await client.post(
            "/api/v1/bills",
            headers=db_ctx.auth_headers(alice),
            json=_sample_bill_payload(),
        )
        assert created.status_code == 201
        bill = created.json()
        bill_id = bill["id"]
        ben_id = bill["participants"][1]["id"]

        bob_headers = db_ctx.auth_headers(bob)
        assert (
            await client.get(f"/api/v1/bills/{bill_id}", headers=bob_headers)
        ).status_code == 404
        assert (
            await client.put(
                f"/api/v1/bills/{bill_id}",
                headers=bob_headers,
                json=_sample_bill_payload(),
            )
        ).status_code == 404
        assert (
            await client.delete(f"/api/v1/bills/{bill_id}", headers=bob_headers)
        ).status_code == 404
        assert (
            await client.patch(
                f"/api/v1/bills/{bill_id}/participants/{ben_id}/payment",
                headers=bob_headers,
                json={"is_paid": True},
            )
        ).status_code == 404
        assert (
            await client.patch(
                f"/api/v1/bills/{bill_id}/sharing",
                headers=bob_headers,
                json={"is_public": True},
            )
        ).status_code == 404

        pending_resp = await client.get("/api/v1/bills", headers=db_ctx.auth_headers(pending))
        assert pending_resp.status_code == 403


async def test_put_reorders_preserves_paid_computes_drift_and_clears_on_payer_switch(
    db_ctx: DbTestContext,
) -> None:
    alice = await db_ctx.create_profile(email_prefix="alice", display_name="Alice")
    headers = db_ctx.auth_headers(alice)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app),
        base_url="http://test",
    ) as client:
        bill = (
            await client.post("/api/v1/bills", headers=headers, json=_sample_bill_payload())
        ).json()
        bill_id = bill["id"]
        ana, ben, carla = bill["participants"]

        # Payer payment toggle must be rejected with 400.
        payer_toggle = await client.patch(
            f"/api/v1/bills/{bill_id}/participants/{ana['id']}/payment",
            headers=headers,
            json={"is_paid": True},
        )
        assert payer_toggle.status_code == 400

        # Mark Ben paid at original share (36667 minor units).
        paid_resp = await client.patch(
            f"/api/v1/bills/{bill_id}/participants/{ben['id']}/payment",
            headers=headers,
            json={"is_paid": True},
        )
        assert paid_resp.status_code == 200
        ben_split_before = next(
            p for p in paid_resp.json()["split"]["participants"] if p["participant_id"] == ben["id"]
        )
        assert ben_split_before["is_paid"] is True
        assert ben_split_before["paid_at"] is not None
        assert ben_split_before["paid_amount_minor"] == ben_split_before["total_minor"]
        assert ben_split_before["paid_drift_minor"] == 0

        # Reorder [Carla, Ben, Ana] and increase item total -> Ben stays paid with positive drift.
        update_payload = {
            "title": "Team Dinner (Edited)",
            "bill_date": "2026-02-14",
            "currency": "PHP",
            "included_tax_minor": 12000,
            "printed_total_minor": 120000,
            "payment_note": "GCash 0917-000-0000",
            "paid_by_client_id": "c-ana",
            "participants": [
                {"client_id": "c-carla", "id": carla["id"], "name": "Carla"},
                {"client_id": "c-ben", "id": ben["id"], "name": "Ben"},
                {"client_id": "c-ana", "id": ana["id"], "name": "Ana"},
            ],
            "items": [
                {
                    "name": "Platter + Dessert",
                    "quantity": 1,
                    "line_total_minor": 120000,
                    "allocations": [
                        {"participant_client_id": "c-carla", "weight": 1},
                        {"participant_client_id": "c-ben", "weight": 1},
                        {"participant_client_id": "c-ana", "weight": 1},
                    ],
                }
            ],
            "adjustments": [],
        }
        updated_resp = await client.put(
            f"/api/v1/bills/{bill_id}",
            headers=headers,
            json=update_payload,
        )
        assert updated_resp.status_code == 200
        updated = updated_resp.json()
        assert [p["id"] for p in updated["participants"]] == [carla["id"], ben["id"], ana["id"]]
        assert [p["sort_order"] for p in updated["participants"]] == [0, 1, 2]

        ben_split_after = next(
            p for p in updated["split"]["participants"] if p["participant_id"] == ben["id"]
        )
        assert ben_split_after["is_paid"] is True
        assert ben_split_after["paid_amount_minor"] == ben_split_before["total_minor"]
        assert ben_split_after["total_minor"] == 40000
        assert ben_split_after["paid_drift_minor"] == 40000 - ben_split_before["total_minor"]

        # Switch payer to Ben -> clears Ben's paid_at/paid_amount/is_paid and drift becomes null.
        update_payload["paid_by_client_id"] = "c-ben"
        switched_resp = await client.put(
            f"/api/v1/bills/{bill_id}",
            headers=headers,
            json=update_payload,
        )
        assert switched_resp.status_code == 200
        switched_ben = next(
            p
            for p in switched_resp.json()["split"]["participants"]
            if p["participant_id"] == ben["id"]
        )
        assert switched_ben["is_payer"] is True
        assert switched_ben["is_paid"] is False
        assert switched_ben["paid_at"] is None
        assert switched_ben["paid_amount_minor"] is None
        assert switched_ben["paid_drift_minor"] is None

        # Mark Ana unpaid after marking her paid -> clears paid fields.
        ana_paid = await client.patch(
            f"/api/v1/bills/{bill_id}/participants/{ana['id']}/payment",
            headers=headers,
            json={"is_paid": True},
        )
        assert ana_paid.status_code == 200
        ana_unpaid = await client.patch(
            f"/api/v1/bills/{bill_id}/participants/{ana['id']}/payment",
            headers=headers,
            json={"is_paid": False},
        )
        assert ana_unpaid.status_code == 200
        unpaid_ana = next(p for p in ana_unpaid.json()["participants"] if p["id"] == ana["id"])
        assert unpaid_ana["is_paid"] is False
        assert unpaid_ana["paid_at"] is None
        assert unpaid_ana["paid_amount_minor"] is None

        # Deleting the current payer (Ben) via PUT succeeds and leaves payer null.
        drop_payer_payload = {
            **update_payload,
            "paid_by_client_id": None,
            "participants": [
                {"client_id": "c-carla", "id": carla["id"], "name": "Carla"},
                {"client_id": "c-ana", "id": ana["id"], "name": "Ana"},
            ],
            "items": [
                {
                    "name": "Platter + Dessert",
                    "quantity": 1,
                    "line_total_minor": 120000,
                    "allocations": [
                        {"participant_client_id": "c-carla", "weight": 1},
                        {"participant_client_id": "c-ana", "weight": 1},
                    ],
                }
            ],
        }
        dropped_resp = await client.put(
            f"/api/v1/bills/{bill_id}",
            headers=headers,
            json=drop_payer_payload,
        )
        assert dropped_resp.status_code == 200
        assert dropped_resp.json()["paid_by_participant_id"] is None
        assert [p["id"] for p in dropped_resp.json()["participants"]] == [carla["id"], ana["id"]]


async def test_put_rejects_duplicate_and_foreign_participant_ids(db_ctx: DbTestContext) -> None:
    alice = await db_ctx.create_profile(email_prefix="alice", display_name="Alice")
    bob = await db_ctx.create_profile(email_prefix="bob", display_name="Bob")

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app),
        base_url="http://test",
    ) as client:
        alice_bill = (
            await client.post(
                "/api/v1/bills",
                headers=db_ctx.auth_headers(alice),
                json=_sample_bill_payload(),
            )
        ).json()
        bob_bill = (
            await client.post(
                "/api/v1/bills",
                headers=db_ctx.auth_headers(bob),
                json=_sample_bill_payload(),
            )
        ).json()

        alice_headers = db_ctx.auth_headers(alice)
        ana_id = alice_bill["participants"][0]["id"]
        bob_participant_id = bob_bill["participants"][0]["id"]

        dup_payload = _sample_bill_payload()
        dup_payload["participants"][0]["id"] = ana_id
        dup_payload["participants"][1]["id"] = ana_id
        dup_resp = await client.put(
            f"/api/v1/bills/{alice_bill['id']}",
            headers=alice_headers,
            json=dup_payload,
        )
        assert dup_resp.status_code == 422

        foreign_payload = _sample_bill_payload()
        foreign_payload["participants"][0]["id"] = bob_participant_id
        foreign_resp = await client.put(
            f"/api/v1/bills/{alice_bill['id']}",
            headers=alice_headers,
            json=foreign_payload,
        )
        assert foreign_resp.status_code == 422

        unknown_payload = _sample_bill_payload()
        unknown_payload["participants"][0]["id"] = str(uuid.uuid4())
        unknown_resp = await client.put(
            f"/api/v1/bills/{alice_bill['id']}",
            headers=alice_headers,
            json=unknown_payload,
        )
        assert unknown_resp.status_code == 422

        cross_bill_pay = await client.patch(
            f"/api/v1/bills/{alice_bill['id']}/participants/{bob_participant_id}/payment",
            headers=alice_headers,
            json={"is_paid": True},
        )
        assert cross_bill_pay.status_code == 404


async def test_concurrent_puts_serialize_without_500(db_ctx: DbTestContext) -> None:
    alice = await db_ctx.create_profile(email_prefix="alice", display_name="Alice")
    headers = db_ctx.auth_headers(alice)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app),
        base_url="http://test",
    ) as client:
        bill = (
            await client.post("/api/v1/bills", headers=headers, json=_sample_bill_payload())
        ).json()
        bill_id = bill["id"]
        ana, ben, carla = bill["participants"]

        def make_update(title: str) -> dict[str, Any]:
            payload = _sample_bill_payload()
            payload["title"] = title
            payload["participants"] = [
                {"client_id": "c-ana", "id": ana["id"], "name": "Ana"},
                {"client_id": "c-ben", "id": ben["id"], "name": "Ben"},
                {"client_id": "c-carla", "id": carla["id"], "name": "Carla"},
            ]
            return payload

        r1, r2 = await asyncio.gather(
            client.put(f"/api/v1/bills/{bill_id}", headers=headers, json=make_update("Edit A")),
            client.put(f"/api/v1/bills/{bill_id}", headers=headers, json=make_update("Edit B")),
        )
        assert r1.status_code == 200
        assert r2.status_code == 200


@pytest.mark.parametrize(
    "mutator",
    [
        lambda p: p.update({"paid_by_client_id": "missing"}),
        lambda p: p["items"][0]["allocations"].append(
            {"participant_client_id": "missing", "weight": 1}
        ),
        lambda p: p["items"][0]["allocations"].append(
            {"participant_client_id": "c-ana", "weight": 2}
        ),
        lambda p: p["items"][0].update({"quantity": 2_147_483_648}),
        lambda p: p["items"][0]["allocations"][0].update({"weight": 2_147_483_648}),
        lambda p: p["items"][0].update({"line_total_minor": 2**63}),
    ],
)
async def test_post_rejects_invalid_client_id_references(
    db_ctx: DbTestContext,
    mutator: Any,
) -> None:
    alice = await db_ctx.create_profile(email_prefix="alice", display_name="Alice")
    payload = _sample_bill_payload()
    mutator(payload)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app),
        base_url="http://test",
    ) as client:
        resp = await client.post(
            "/api/v1/bills",
            headers=db_ctx.auth_headers(alice),
            json=payload,
        )
    assert resp.status_code == 422


async def test_bills_list_pagination_limit_and_offset(db_ctx: DbTestContext) -> None:
    alice = await db_ctx.create_profile(email_prefix="alice-page", display_name="Alice")
    headers = db_ctx.auth_headers(alice)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=db_ctx.app),
        base_url="http://test",
    ) as client:
        for day, title in [(10, "Bill 1"), (11, "Bill 2"), (12, "Bill 3")]:
            payload = _sample_bill_payload()
            payload["title"] = title
            payload["bill_date"] = f"2026-02-{day:02d}"
            created = await client.post("/api/v1/bills", headers=headers, json=payload)
            assert created.status_code == 201

        page1 = await client.get("/api/v1/bills?limit=2&offset=0", headers=headers)
        assert page1.status_code == 200
        body1 = page1.json()
        assert [item["title"] for item in body1["items"]] == ["Bill 3", "Bill 2"]
        assert body1["has_more"] is True

        page2 = await client.get("/api/v1/bills?limit=2&offset=2", headers=headers)
        assert page2.status_code == 200
        body2 = page2.json()
        assert [item["title"] for item in body2["items"]] == ["Bill 1"]
        assert body2["has_more"] is False

        bad_limit = await client.get("/api/v1/bills?limit=101", headers=headers)
        assert bad_limit.status_code == 422
