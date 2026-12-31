import { expect, test } from "@playwright/test";
import { MOCK_PROFILE, seedSupabaseSession } from "./fixtures";

function makeSummary(index: number) {
  const day = String(Math.max(1, 28 - (index % 28))).padStart(2, "0");
  return {
    id: `00000000-0000-0000-0000-${String(index + 1).padStart(12, "0")}`,
    title: `Bill #${index + 1}`,
    bill_date: `2026-02-${day}`,
    currency: "PHP",
    computed_total_minor: 10000 + index * 100,
    printed_total_minor: 10000 + index * 100,
    reconciliation_delta_minor: 0,
    unassigned_total_minor: 0,
    participant_count: 2,
    paid_count: 0,
    unpaid_count: 1,
    is_public: false,
    share_slug: `slug-${index + 1}`,
    created_at: "2026-02-14T12:00:00Z",
    updated_at: "2026-02-14T12:00:00Z",
  };
}

test("/bills loads first 20 bills and auto-loads older bills on scroll", async ({
  page,
}) => {
  await seedSupabaseSession(page);
  const allBills = Array.from({ length: 25 }, (_, i) => makeSummary(i));

  await page.route("**/api/v1/me", (route) =>
    route.fulfill({ status: 200, json: MOCK_PROFILE }),
  );
  await page.route("**/api/v1/bills?*", (route) => {
    const url = new URL(route.request().url());
    const limit = Number(url.searchParams.get("limit") ?? "20");
    const offset = Number(url.searchParams.get("offset") ?? "0");
    const items = allBills.slice(offset, offset + limit);
    const has_more = offset + limit < allBills.length;
    return route.fulfill({ status: 200, json: { items, has_more } });
  });

  await page.goto("/bills");

  await expect(page.getByText("Bill #1", { exact: true })).toBeVisible();
  await expect(page.getByText("Bill #20", { exact: true })).toBeVisible();
  await expect(page.getByText("Bill #25", { exact: true })).toHaveCount(0);

  await page.getByText("Bill #20", { exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByText("Bill #25", { exact: true })).toBeVisible();
});
