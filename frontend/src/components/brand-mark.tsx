import { cn } from "cn";

interface BrandMarkProps {
  inverted?: boolean;
  className?: string;
}

export function BrandMark({ inverted = false, className }: BrandMarkProps) {
  const bg = inverted ? "#ffffff" : "#0b4f44";
  const fg = inverted ? "#0b4f44" : "#ffffff";

  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <rect width="28" height="28" rx="8" fill={bg} />
      <path
        d="M7.8 5.8H20.2V21L18.1 19.5L16.1 21L14 19.5L11.9 21L9.9 19.5L7.8 21V5.8Z"
        fill={fg}
      />
      <rect x="10" y="9" width="8" height="1.7" rx="0.85" fill={bg} />
      <rect x="10" y="12.3" width="4.7" height="1.7" rx="0.85" fill={bg} />
      <rect
        x="15.3"
        y="12.3"
        width="2.7"
        height="1.7"
        rx="0.85"
        fill={bg}
        opacity="0.45"
      />
      <rect x="10" y="15.6" width="3.7" height="1.7" rx="0.85" fill={bg} />
      <rect
        x="14.3"
        y="15.6"
        width="3.7"
        height="1.7"
        rx="0.85"
        fill={bg}
        opacity="0.45"
      />
    </svg>
  );
}
