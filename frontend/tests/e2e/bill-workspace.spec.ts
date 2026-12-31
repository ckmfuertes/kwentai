import { expect, test } from "@playwright/test";
import {
  MOCK_PROFILE,
  makeMockBillDetail,
  seedSupabaseSession,
} from "./fixtures";

test("quantity backspace works, inputs disable while saving, and mark paid locks peers", async ({
  page,
}) => {
  const bill = makeMockBillDetail();
  await seedSupabaseSession(page);

  let releaseSave: (() => void) | null = null;
  let releasePaid: (() => void) | null = null;

  await page.route("**/api/v1/me", (route) =>
    route.fulfill({ status: 200, json: MOCK_PROFILE }),
  );
  await page.route(`**/api/v1/bills/${bill.id}`, async (route) => {
    const method = route.request().method();
    if (method === "GET") {
      await route.fulfill({ status: 200, json: bill });
      return;
    }
    if (method === "PUT") {
      await new Promise<void>((resolve) => {
        releaseSave = resolve;
      });
      const body = route.request().postDataJSON() as {
        items: Array<{ quantity: number }>;
      };
      const updated = structuredClone(bill);
      updated.items[0].quantity = body.items[0].quantity;
      await route.fulfill({ status: 200, json: updated });
      return;
    }
    await route.continue();
  });
  await page.route("**/api/v1/split/preview", (route) =>
    route.fulfill({ status: 200, json: bill.split }),
  );
  await page.route(
    `**/api/v1/bills/${bill.id}/participants/*/payment`,
    async (route) => {
      await new Promise<void>((resolve) => {
        releasePaid = resolve;
      });
      const updated = structuredClone(bill);
      updated.participants[1].is_paid = true;
      updated.split.participants[1].is_paid = true;
      updated.split.participants[1].paid_amount_minor = 36666;
      updated.split.participants[1].paid_drift_minor = 0;
      await route.fulfill({ status: 200, json: updated });
    },
  );

  await page.goto(`/bills/${bill.id}`);

  // 1. Rapid "Mark paid" locks all other Mark paid buttons while in flight.
  const markPaidButtons = page.getByRole("button", { name: "Mark paid" });
  await expect(markPaidButtons).toHaveCount(2);
  await markPaidButtons.first().click();

  await expect(page.getByRole("button", { name: "Updating…" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Mark paid" })).toBeDisabled();

  releasePaid!();
  await expect(page.getByRole("button", { name: "Mark unpaid" })).toBeVisible();

  // 2. Quantity input allows clearing with Backspace and typing "3" cleanly.
  await page.getByRole("tab", { name: "Edit receipt" }).click();
  const qtyInput = page.getByLabel("Item 1 quantity");
  await expect(qtyInput).toHaveValue("1");
  await qtyInput.fill("");
  await expect(qtyInput).toHaveValue("");
  await qtyInput.type("3");
  await expect(qtyInput).toHaveValue("3");

  // 3. Editor controls disable while Save is in flight.
  const titleInput = page.getByLabel("Title");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await expect(titleInput).toBeDisabled();
  await expect(qtyInput).toBeDisabled();

  releaseSave!();
  await expect(page.getByText("Saved")).toBeVisible();
  await expect(titleInput).toBeEnabled();
});
