import { describe, expect, it } from "vitest";

import { CalcError, evaluate, formatNumber } from "./calc";

describe("evaluate", () => {
  it.each([
    ["1 + 2 × 3", 7],
    ["(1 + 2) * 3", 9],
    ["10 ÷ 4", 2.5],
    ["7 − 10", -3],
    ["-2^2", -4],
    ["2^3^2", 512],
    ["2^-1", 0.5],
    ["5!", 120],
    ["0!", 1],
    ["50%", 0.5],
    ["200 × 10%", 20],
    ["2π", 2 * Math.PI],
    ["3(4)", 12],
    ["(1)(2)", 2],
    ["(1 2", 2],
    ["√16", 4],
    ["sqrt(2", Math.SQRT2],
    ["2 sin 30", 1],
    ["cos(180)", -1],
    ["sin(180)", 0],
    ["tan 45", 1],
    ["asin(1)", 90],
    ["log 1000", 3],
    ["ln(e)", 1],
    ["abs(-3)", 3],
    ["2e3", 2000],
    ["2e", 2 * Math.E],
    [".5 + .5", 1],
    ["++3", 3],
    ["∛27", 3],
  ])("%s = %d", (text, value) => {
    expect(evaluate(text)).toBeCloseTo(value, 12);
  });

  it("works in radians", () => {
    expect(evaluate("sin(pi/2)", "rad")).toBe(1);
    expect(evaluate("acos(-1)", "rad")).toBeCloseTo(Math.PI, 12);
    expect(evaluate("cos(pi)", "rad")).toBe(-1);
  });

  it("uses the last answer", () => {
    expect(evaluate("ans × 2", "deg", 21)).toBe(42);
    expect(evaluate("Ans + 1", "deg", -1)).toBe(0);
  });

  it.each([
    ["", "Type a calculation"],
    ["1 / 0", "Cannot divide by zero"],
    ["2 +", "not complete"],
    ["1)", "not complete"],
    ["sqrt(-1)", "square root"],
    ["log(0)", "above 0"],
    ["2.5!", "whole numbers"],
    ["171!", "Too large"],
    ["tan 90", "undefined"],
    ["asin 2", "-1 to 1"],
    ["foo", "“foo”"],
    ["2 # 3", "“#”"],
    ["10^400", "Too large"],
    ["*3", "wrong place"],
  ])("%s is refused", (text, message) => {
    expect(() => evaluate(text)).toThrow(CalcError);
    expect(() => evaluate(text)).toThrow(message);
  });
});

describe("formatNumber", () => {
  it.each([
    [0.1 + 0.2, "0.3"],
    [-0, "0"],
    [1 / 3, "0.333333333333"],
    [120, "120"],
    [2.5e20, "2.5e20"],
    [1.23e-12, "1.23e-12"],
    [-42.5, "-42.5"],
    [123456789012, "123456789012"],
  ])("%d reads %s", (value, text) => {
    expect(formatNumber(value)).toBe(text);
  });
});
