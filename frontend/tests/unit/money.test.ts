import { describe, expect, it } from "vitest";
import {
  formatMinor,
  formatMinorInput,
  parseMinorInput,
  splitMinorParts,
} from "@/lib/money";

describe("money helpers", () => {
  it("formats integer minor units with commas and currency symbols", () => {
    expect(formatMinor(152500, "PHP")).toBe("₱1,525.00");
    expect(formatMinor(-5000, "USD")).toBe("-$50.00");
    expect(formatMinor(1234, "PHP", { signed: true })).toBe("+₱12.34");
    expect(formatMinor(0, "EUR", { signed: true })).toBe("€0.00");
  });

  it("splits major and minor parts and rejects non-integers", () => {
    expect(splitMinorParts(105, "CAD")).toEqual({
      sign: "",
      symbol: "CA$",
      major: "1",
      minor: "05",
      full: "CA$1.05",
    });
    expect(() => splitMinorParts(10.5, "PHP")).toThrow(RangeError);
  });

  it("formats plain decimal input strings without floats", () => {
    expect(formatMinorInput(152500)).toBe("1525.00");
    expect(formatMinorInput(-505)).toBe("-5.05");
    expect(formatMinorInput(0)).toBe("0.00");
  });

  it("parses decimal strings including leading-dot decimals", () => {
    expect(parseMinorInput("1525")).toBe(152500);
    expect(parseMinorInput("1,525.5")).toBe(152550);
    expect(parseMinorInput("12.")).toBe(1200);
    expect(parseMinorInput(".50")).toBe(50);
    expect(parseMinorInput(".5")).toBe(50);
    expect(parseMinorInput("-.50", { allowNegative: true })).toBe(-50);
    expect(parseMinorInput("-10.00")).toBeNull();
    expect(parseMinorInput("-10.00", { allowNegative: true })).toBe(-1000);
    expect(parseMinorInput(".")).toBeNull();
    expect(parseMinorInput("12.345")).toBeNull();
    expect(parseMinorInput("   ")).toBeNull();
    expect(parseMinorInput("abc")).toBeNull();
  });
});
