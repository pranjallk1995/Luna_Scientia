/**
 * The calculator's arithmetic: a small parser over what can be typed or tapped, never eval.
 *
 * Precedence, lowest first: + and -, then × ÷ and implied multiplication (2π, 3(4), 2 sin 30),
 * then a leading minus, then ^ (right to left, so -2^2 is -4 and 2^3^2 is 512), then ! and % after a number.
 * Brackets left open at the end are closed, so "sqrt(2" works while typing.
 */

export type Angle = "deg" | "rad";

export class CalcError extends Error {}

type Token = { kind: "number"; value: number } | { kind: "name"; value: string } | { kind: "symbol"; value: string };

const FUNCTIONS: Record<string, (x: number, angle: Angle) => number> = {
  sin: (x, angle) => roundTrig(Math.sin(toRadians(x, angle))),
  cos: (x, angle) => roundTrig(Math.cos(toRadians(x, angle))),
  tan: (x, angle) => {
    if (roundTrig(Math.cos(toRadians(x, angle))) === 0) throw new CalcError("tan is undefined there");
    return roundTrig(Math.tan(toRadians(x, angle)));
  },
  asin: (x, angle) => fromRadians(inDomain(Math.asin(x), "asin takes -1 to 1"), angle),
  acos: (x, angle) => fromRadians(inDomain(Math.acos(x), "acos takes -1 to 1"), angle),
  atan: (x, angle) => fromRadians(Math.atan(x), angle),
  sqrt: (x) => inDomain(Math.sqrt(x), "No square root of a negative number"),
  cbrt: (x) => Math.cbrt(x),
  ln: (x) => logarithm(Math.log, x),
  log: (x) => logarithm(Math.log10, x),
  abs: (x) => Math.abs(x),
  exp: (x) => Math.exp(x),
};

const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };
const ALIASES: Record<string, string> = { "×": "*", "÷": "/", "−": "-", "√": "sqrt", "π": "pi", "∛": "cbrt" };
const MAX_FACTORIAL = 170;

const toRadians = (x: number, angle: Angle) => (angle === "deg" ? (x * Math.PI) / 180 : x);
const fromRadians = (x: number, angle: Angle) => (angle === "deg" ? (x * 180) / Math.PI : x);
/** sin 180° is 0, not 1.2e-16. */
const roundTrig = (x: number) => (Math.abs(x) < 1e-12 ? 0 : x);

function inDomain(value: number, message: string): number {
  if (Number.isNaN(value)) throw new CalcError(message);
  return value;
}

function logarithm(log: (x: number) => number, x: number): number {
  if (x <= 0) throw new CalcError("Logarithms take numbers above 0");
  return log(x);
}

function factorial(x: number): number {
  if (!Number.isInteger(x) || x < 0) throw new CalcError("Factorials take whole numbers from 0");
  if (x > MAX_FACTORIAL) throw new CalcError("Too large to show");
  let product = 1;
  for (let n = 2; n <= x; n++) product *= n;
  return product;
}

export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  while (at < text.length) {
    const character = ALIASES[text[at]] ?? text[at];
    if (/\s/.test(character)) {
      at++;
    } else if (/[\d.]/.test(character)) {
      const match = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(text.slice(at));
      if (!match) throw new CalcError("A number is not written right");
      tokens.push({ kind: "number", value: Number(match[0]) });
      at += match[0].length;
    } else if (/[a-z]/i.test(character) || character.length > 1) {
      const match = character.length > 1 ? [text[at]] : /^[a-z]+/i.exec(text.slice(at))!;
      tokens.push(...splitName((ALIASES[match[0]] ?? match[0]).toLowerCase()));
      at += match[0].length;
    } else if ("+-*/^!%()".includes(character)) {
      tokens.push({ kind: "symbol", value: character });
      at++;
    } else {
      throw new CalcError(`“${text[at]}” is not something the calculator knows`);
    }
  }
  return tokens;
}

/** Letters typed together may be several names: "2pie" is 2 × π × e. */
function splitName(letters: string): Token[] {
  const names = [...Object.keys(FUNCTIONS), ...Object.keys(CONSTANTS), "ans"].sort((a, b) => b.length - a.length);
  const tokens: Token[] = [];
  let rest = letters;
  while (rest) {
    const name = names.find((candidate) => rest.startsWith(candidate));
    if (!name) throw new CalcError(`“${rest}” is not something the calculator knows`);
    tokens.push({ kind: "name", value: name });
    rest = rest.slice(name.length);
  }
  return tokens;
}

class Parser {
  private at = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly angle: Angle,
    private readonly answer: number,
  ) {}

  run(): number {
    if (this.tokens.length === 0) throw new CalcError("Type a calculation");
    const value = this.sum();
    if (this.at < this.tokens.length) throw new CalcError("That calculation is not complete");
    return value;
  }

  private peek(): Token | undefined {
    return this.tokens[this.at];
  }

  private isSymbol(value: string): boolean {
    const token = this.peek();
    return token?.kind === "symbol" && token.value === value;
  }

  private sum(): number {
    let value = this.product();
    while (this.isSymbol("+") || this.isSymbol("-")) {
      const plus = this.isSymbol("+");
      this.at++;
      value = plus ? value + this.product() : value - this.product();
    }
    return value;
  }

  /** Starts a value: a number, a name or a bracket, which also means an implied ×. */
  private startsValue(): boolean {
    const token = this.peek();
    return token !== undefined && (token.kind !== "symbol" || token.value === "(");
  }

  private product(): number {
    let value = this.unary();
    for (;;) {
      if (this.isSymbol("*")) {
        this.at++;
        value *= this.unary();
      } else if (this.isSymbol("/")) {
        this.at++;
        const divisor = this.unary();
        if (divisor === 0) throw new CalcError("Cannot divide by zero");
        value /= divisor;
      } else if (this.startsValue()) {
        value *= this.unary();
      } else {
        return value;
      }
    }
  }

  private unary(): number {
    if (this.isSymbol("-")) {
      this.at++;
      return -this.unary();
    }
    if (this.isSymbol("+")) {
      this.at++;
      return this.unary();
    }
    return this.power();
  }

  private power(): number {
    const base = this.postfix();
    if (!this.isSymbol("^")) return base;
    this.at++;
    return base ** this.unary();
  }

  private postfix(): number {
    let value = this.primary();
    while (this.isSymbol("!") || this.isSymbol("%")) {
      value = this.isSymbol("!") ? factorial(value) : value / 100;
      this.at++;
    }
    return value;
  }

  private bracketed(): number {
    this.at++;
    const value = this.sum();
    // Only a closing bracket or the end can stop a sum here; the end closes it.
    if (this.isSymbol(")")) this.at++;
    return value;
  }

  private primary(): number {
    const token = this.peek();
    if (!token) throw new CalcError("That calculation is not complete");
    if (token.kind === "number") {
      this.at++;
      return token.value;
    }
    if (token.kind === "symbol") {
      if (token.value === "(") return this.bracketed();
      throw new CalcError(`“${token.value}” is in the wrong place`);
    }
    this.at++;
    if (token.value === "ans") return this.answer;
    if (token.value in CONSTANTS) return CONSTANTS[token.value];
    // A function takes a bracket, or the value right after it: "sin 30", "√2".
    const argument = this.isSymbol("(") ? this.bracketed() : this.postfix();
    return FUNCTIONS[token.value](argument, this.angle);
  }
}

/** The value of a calculation, or a CalcError saying what is wrong with it. */
export function evaluate(text: string, angle: Angle = "deg", answer = 0): number {
  const value = new Parser(tokenize(text), angle, answer).run();
  if (!Number.isFinite(value)) throw new CalcError(Number.isNaN(value) ? "Not a number" : "Too large to show");
  return value;
}

/** "1.2300000000" as "1.23", and "1.0000000000" as "1": trailing zeros after the point, and the point if nothing is
 * left after it. */
function withoutTrailingZeros(digits: string): string {
  if (!digits.includes(".")) return digits;
  let end = digits.length;
  while (digits[end - 1] === "0") end--;
  if (digits[end - 1] === ".") end--;
  return digits.slice(0, end);
}

/** A result as people write it: up to 12 significant digits, no trailing zeros, and powers of ten only when needed. */
export function formatNumber(value: number): string {
  if (Object.is(value, -0) || value === 0) return "0";
  const magnitude = Math.abs(value);
  if (magnitude >= 1e15 || magnitude < 1e-9) {
    const [digits, exponent] = value.toExponential(10).split("e");
    return `${withoutTrailingZeros(digits)}e${exponent.replace("+", "")}`;
  }
  return String(Number(value.toPrecision(12)));
}
