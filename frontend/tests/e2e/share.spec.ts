import { expect, test } from "@playwright/test";
import { makeMockBillDetail } from "./fixtures";

test("/s/[slug] renders public read-only bill without edit controls or PII", async ({
  page,
}) => {
  const bill = makeMockBillDetail();

  await page.route("**/api/v1/share/dinner-slug", (route) =>
    route.fulfill({
      status: 200,
      json: {
        title: "Team Dinner — BGC",
        bill_date: bill.bill_date,
        currency: bill.currency,
        payment_note: "GCash 0917-555-0142",
        payer_name: "Ana",
        split: bill.split,
      },
    }),
  );

  await page.goto("/s/dinner-slug");

  await expect(
    page.getByRole("heading", { name: "Team Dinner, BGC" }),
  ).toBeVisible();
  await expect(page.getByText("GCash 0917-555-0142")).toBeVisible();
  await expect(page.getByText("Paid by Ana")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mark paid" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete bill" })).toHaveCount(0);
  await expect(page.getByText("ana@example.com")).toHaveCount(0);
});
