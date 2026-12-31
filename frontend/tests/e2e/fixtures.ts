import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import type { BillDetailResponse } from "../../src/lib/api/client";

function getSupabaseStorageKey(): string {
  const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  let url = envUrl && envUrl.trim() ? envUrl.trim() : "";

  if (!url) {
    const envPath = path.resolve(process.cwd(), ".env");
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf8");
      const match = /^NEXT_PUBLIC_SUPABASE_URL=(.+)$/m.exec(content);
      if (match) {
        url = match[1].trim().replace(/^["']|["']$/g, "");
      }
    }
  }

  try {
    const host = new URL(url || "https://mock.supabase.co").hostname;
    const projectRef = host.split(".")[0] || "mock";
    return `sb-${projectRef}-auth-token`;
  } catch {
    return "sb-mock-auth-token";
  }
}

export const MOCK_PROFILE = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "ana@example.com",
  display_name: "Ana",
  default_payment_note: "GCash 0917-000-0000",
  status: "active",
} as const;

export function makeMockBillDetail(): BillDetailResponse {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    title: "Team Dinner",
    bill_date: "2026-02-14",
    currency: "PHP",
    included_tax_minor: 12000,
    printed_total_minor: 110000,
    payment_note: "GCash 0917-000-0000",
    paid_by_participant_id: "p-ana",
    share_slug: "dinner-slug",
    is_public: false,
    created_at: "2026-02-14T12:00:00Z",
    updated_at: "2026-02-14T12:00:00Z",
    participants: [
      {
        id: "p-ana",
        name: "Ana",
        sort_order: 0,
        is_paid: false,
        paid_at: null,
        paid_amount_minor: null,
      },
      {
        id: "p-ben",
        name: "Ben",
        sort_order: 1,
        is_paid: false,
        paid_at: null,
        paid_amount_minor: null,
      },
      {
        id: "p-carla",
        name: "Carla",
        sort_order: 2,
        is_paid: false,
        paid_at: null,
        paid_amount_minor: null,
      },
    ],
    items: [
      {
        id: "i-1",
        name: "Shared Platter",
        quantity: 1,
        line_total_minor: 100000,
        sort_order: 0,
        allocations: [
          { participant_id: "p-ana", weight: 1 },
          { participant_id: "p-ben", weight: 1 },
          { participant_id: "p-carla", weight: 1 },
        ],
      },
    ],
    adjustments: [
      {
        id: "a-1",
        label: "Service Charge",
        amount_minor: 10000,
        distribution: "proportional",
        sort_order: 0,
      },
    ],
    split: {
      items_subtotal_minor: 100000,
      adjustments_total_minor: 10000,
      computed_total_minor: 110000,
      printed_total_minor: 110000,
      reconciliation_delta_minor: 0,
      included_tax_minor: 12000,
      participants: [
        {
          participant_id: "p-ana",
          name: "Ana",
          sort_order: 0,
          is_payer: true,
          item_subtotal_minor: 33334,
          adjustments_minor: 3334,
          total_minor: 36668,
          owes_minor: 0,
          is_paid: false,
          paid_at: null,
          paid_amount_minor: null,
          paid_drift_minor: null,
          items: [
            {
              item_id: "i-1",
              name: "Shared Platter",
              weight: 1,
              share_minor: 33334,
            },
          ],
        },
        {
          participant_id: "p-ben",
          name: "Ben",
          sort_order: 1,
          is_payer: false,
          item_subtotal_minor: 33333,
          adjustments_minor: 3333,
          total_minor: 36666,
          owes_minor: 36666,
          is_paid: false,
          paid_at: null,
          paid_amount_minor: null,
          paid_drift_minor: null,
          items: [
            {
              item_id: "i-1",
              name: "Shared Platter",
              weight: 1,
              share_minor: 33333,
            },
          ],
        },
        {
          participant_id: "p-carla",
          name: "Carla",
          sort_order: 2,
          is_payer: false,
          item_subtotal_minor: 33333,
          adjustments_minor: 3333,
          total_minor: 36666,
          owes_minor: 36666,
          is_paid: false,
          paid_at: null,
          paid_amount_minor: null,
          paid_drift_minor: null,
          items: [
            {
              item_id: "i-1",
              name: "Shared Platter",
              weight: 1,
              share_minor: 33333,
            },
          ],
        },
      ],
      unassigned: {
        item_subtotal_minor: 0,
        adjustments_minor: 0,
        total_minor: 0,
        items: [],
      },
    },
  };
}

export async function seedSupabaseSession(page: Page) {
  const storageKey = getSupabaseStorageKey();
  await page.addInitScript(
    ({ user, key }) => {
      const expiresAt = Math.floor(Date.now() / 1000) + 3600;
      const session = {
        access_token: "mock-access-token",
        refresh_token: "mock-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: expiresAt,
        user: {
          id: user.id,
          aud: "authenticated",
          role: "authenticated",
          email: user.email,
          app_metadata: { provider: "email" },
          user_metadata: { display_name: user.display_name },
          created_at: "2026-01-01T00:00:00Z",
        },
      };
      window.localStorage.setItem(key, JSON.stringify(session));
    },
    { user: MOCK_PROFILE, key: storageKey },
  );
}
