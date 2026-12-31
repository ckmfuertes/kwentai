export type Currency = "PHP" | "USD" | "CAD" | "SGD" | "EUR";

export const CURRENCY_SYMBOLS: Record<Currency, string> = {
  PHP: "₱",
  USD: "$",
  CAD: "CA$",
  SGD: "S$",
  EUR: "€",
};

export interface FormattedMoneyParts {
  sign: "" | "+" | "-";
  symbol: string;
  major: string;
  minor: string;
  full: string;
}

const integerFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

/**
 * Display-only formatter for integer minor units (2 decimal places).
 * Never performs split, allocation, or rounding math.
 */
export function splitMinorParts(
  amountMinor: number,
  currency: Currency,
  options?: { signed?: boolean },
): FormattedMoneyParts {
  if (!Number.isInteger(amountMinor)) {
    throw new RangeError(`Expected integer minor units, received ${amountMinor}`);
  }

  const symbol = CURRENCY_SYMBOLS[currency];
  const sign: "" | "+" | "-" =
    amountMinor < 0 ? "-" : options?.signed && amountMinor > 0 ? "+" : "";

  const abs = Math.abs(amountMinor);
  const whole = Math.floor(abs / 100);
  const cents = abs % 100;

  const major = integerFormatter.format(whole);
  const minor = String(cents).padStart(2, "0");

  return {
    sign,
    symbol,
    major,
    minor,
    full: `${sign}${symbol}${major}.${minor}`,
  };
}

export function formatMinor(
  amountMinor: number,
  currency: Currency,
  options?: { signed?: boolean },
): string {
  return splitMinorParts(amountMinor, currency, options).full;
}

/**
 * Formats integer minor units as a plain decimal string for text inputs
 * (e.g. 152500 -> "1525.00", -5000 -> "-50.00"). Zero float math.
 */
export function formatMinorInput(amountMinor: number): string {
  const sign = amountMinor < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(amountMinor));
  const whole = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  return `${sign}${whole}.${cents}`;
}

/**
 * Parses a decimal money string into integer minor units using string ops
 * (never float multiplication). Returns null if invalid or empty.
 */
export function parseMinorInput(
  raw: string,
  options?: { allowNegative?: boolean },
): number | null {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!cleaned) return null;
  const match = /^([+-]?)(?:(\d+)(?:\.(\d{0,2}))?|\.(\d{1,2}))$/.exec(cleaned);
  if (!match) return null;

  const sign = match[1] === "-" ? -1 : 1;
  if (sign < 0 && !options?.allowNegative) return null;

  const whole = match[2] ? Number.parseInt(match[2], 10) : 0;
  const fracRaw = match[3] ?? match[4] ?? "";
  const cents = Number.parseInt(fracRaw.padEnd(2, "0"), 10);
  const result = sign * (whole * 100 + cents);
  return Number.isSafeInteger(result) ? result : null;
}

export const SUPPORTED_CURRENCIES: readonly Currency[] = [
  "PHP",
  "USD",
  "CAD",
  "SGD",
  "EUR",
];
