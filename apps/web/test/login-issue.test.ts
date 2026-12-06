import { describe, expect, it } from "vitest";
import { issueLine } from "~/routes/login";

describe("issueLine", () => {
  it("counts volumes from 2026-06-27 in JST", () => {
    expect(issueLine(new Date("2026-12-06T03:00:00Z"))).toEqual({ vol: 163, dateLabel: "2026년 12월 6일" });
  });
  it("uses the JST date across the UTC midnight boundary", () => {
    expect(issueLine(new Date("2026-06-26T16:00:00Z")).vol).toBe(1);
  });
});
