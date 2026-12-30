import { cn } from "cn";
import { splitMinorParts, type Currency } from "@/lib/money";

export type MoneyVariant = "default" | "hero" | "compact" | "signed";

interface MoneyProps {
  amountMinor: number;
  currency: Currency;
  variant?: MoneyVariant;
  signed?: boolean;
  className?: string;
}

/**
 * Renders server-computed integer minor units with tabular-nums and crisp
 * major/minor hierarchy (no math performed here).
 */
export function Money({
  amountMinor,
  currency,
  variant = "default",
  signed = false,
  className,
}: MoneyProps) {
  const parts = splitMinorParts(amountMinor, currency, {
    signed: signed || variant === "signed",
  });

  if (variant === "hero") {
    return (
      <span
        className={cn(
          "tabular-money inline-flex items-baseline whitespace-nowrap tracking-tight",
          className,
        )}
      >
        <span className="text-[1.75rem] font-bold leading-none sm:text-[2.125rem]">
          {parts.sign}
          {parts.symbol}
          {parts.major}
        </span>
        <span className="text-[1.125rem] font-medium leading-none opacity-75 sm:text-[1.375rem]">
          .{parts.minor}
        </span>
      </span>
    );
  }

  if (variant === "compact") {
    return (
      <span
        className={cn(
          "tabular-money inline-flex items-baseline whitespace-nowrap font-medium",
          className,
        )}
      >
        <span>
          {parts.sign}
          {parts.symbol}
          {parts.major}
        </span>
        <span className="opacity-70">.{parts.minor}</span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "tabular-money inline-flex items-baseline whitespace-nowrap font-semibold",
        className,
      )}
    >
      <span>
        {parts.sign}
        {parts.symbol}
        {parts.major}
      </span>
      <span className="text-[0.875em] font-medium text-muted-foreground">
        .{parts.minor}
      </span>
    </span>
  );
}
