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
