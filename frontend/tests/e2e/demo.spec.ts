import { expect, test } from "@playwright/test";
import demoBills from "../../src/lib/demo-bills.json";

test("live demo updates totals without remounting participant cards", async ({
  page,
}) => {
  await page.route("**/healthz", (route) =>
    route.fulfill({ status: 200, json: { status: "ok" } }),
  );
  await page.route("**/api/v1/split/preview", async (route) => {
    const updatedSplit = structuredClone(demoBills[0].split);
    updatedSplit.participants[1].total_minor += 100;
    updatedSplit.participants[1].owes_minor += 100;
    await route.fulfill({ status: 200, json: updatedSplit });
  });

  await page.goto("/");

  // Trigger a live split preview update by toggling an item chip (not the Paid by button).
  const firstItem = page.locator("#live-demo ul li").first();
  await firstItem.getByRole("button", { name: "Ana" }).click();
  await page.waitForResponse("**/api/v1/split/preview");

  // Confirm the participant card DOM node isn't remounted on subsequent live updates.
  const updatedBtn = page.getByRole("button", { name: /See \d+ items/i }).first();
  const handleBefore = await updatedBtn.elementHandle();
  await firstItem.getByRole("button", { name: "Ben" }).click();
  await page.waitForResponse("**/api/v1/split/preview");

  const isSameNode = await updatedBtn.evaluate(
    (el, prev) => el === prev,
    handleBefore,
  );
  expect(isSameNode).toBe(true);
});
