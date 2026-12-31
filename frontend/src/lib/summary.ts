import type { SplitResult } from "@/lib/api/client";
import { formatMinor, type Currency } from "@/lib/money";
import { cleanDisplayTitle } from "@/lib/participant-colors";

export interface ChatSummaryInput {
  title: string;
  billDate?: string | null;
  currency: Currency;
  paymentNote?: string | null;
  split: SplitResult;
}

/**
 * Formats a server-computed SplitResult into Messenger/Viber-ready text.
 * Uses display formatting only (zero split or rounding math).
 */
export function formatChatSummary({
  title,
  billDate,
  currency,
  paymentNote,
  split,
}: ChatSummaryInput): string {
  const cleanTitle = cleanDisplayTitle(title);
  const heading = billDate ? `${cleanTitle} (${billDate})` : cleanTitle;

  const lines: string[] = [
    heading,
    `Total: ${formatMinor(split.computed_total_minor, currency)}`,
    "",
  ];

  for (const person of split.participants) {
    if (person.is_payer) {
      lines.push(
        `• ${person.name} (paid the bill): own share ${formatMinor(person.total_minor, currency)}`,
      );
    } else {
      lines.push(`• ${person.name}: ${formatMinor(person.owes_minor, currency)}`);
    }
  }

  if (split.unassigned.items.length > 0 || split.unassigned.total_minor !== 0) {
    lines.push(
      `• Still needs a name: ${formatMinor(split.unassigned.total_minor, currency)}`,
    );
  }

  if (paymentNote && paymentNote.trim()) {
    const trimmedNote = paymentNote.trim();
    lines.push(
      "",
      trimmedNote.includes("\n")
        ? `Send to:\n${trimmedNote}`
        : `Send to: ${trimmedNote}`,
    );
  }

  return lines.join("\n");
}
