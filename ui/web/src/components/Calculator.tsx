import { Delete, History, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import { CalcError, evaluate, formatNumber, type Angle } from "../calc";
import { remember, remembered } from "../lib";

const ANGLE_KEY = "scientia-angle";
const HISTORY_KEY = "scientia-calc-history";
const HISTORY_SIZE = 30;

type Line = { expression: string; result: string };
/** A key: what it shows, what it types, and how it is named for screen readers. */
type Key = { label: string; insert?: string; name?: string; action?: "clear" | "back" | "equals"; wide?: boolean; tone?: "op" | "fn" | "go" };

const SCIENTIFIC: Key[] = [
  { label: "sin", insert: "sin(", tone: "fn" },
  { label: "cos", insert: "cos(", tone: "fn" },
  { label: "tan", insert: "tan(", tone: "fn" },
  { label: "π", insert: "π", name: "pi", tone: "fn" },
  { label: "sin⁻¹", insert: "asin(", name: "arcsine", tone: "fn" },
  { label: "cos⁻¹", insert: "acos(", name: "arccosine", tone: "fn" },
  { label: "tan⁻¹", insert: "atan(", name: "arctangent", tone: "fn" },
  { label: "e", insert: "e", tone: "fn" },
  { label: "ln", insert: "ln(", name: "natural logarithm", tone: "fn" },
  { label: "log", insert: "log(", name: "logarithm base 10", tone: "fn" },
  { label: "√", insert: "√(", name: "square root", tone: "fn" },
  { label: "x²", insert: "^2", name: "squared", tone: "fn" },
  { label: "xʸ", insert: "^", name: "to the power of", tone: "fn" },
  { label: "x!", insert: "!", name: "factorial", tone: "fn" },
  { label: "(", insert: "(", name: "open bracket", tone: "fn" },
  { label: ")", insert: ")", name: "close bracket", tone: "fn" },
];

const BASIC: Key[] = [
  { label: "AC", action: "clear", name: "clear", tone: "op" },
  { label: "⌫", action: "back", name: "delete last", tone: "op" },
  { label: "%", insert: "%", name: "percent", tone: "op" },
  { label: "÷", insert: "÷", name: "divide", tone: "op" },
  { label: "7", insert: "7" },
  { label: "8", insert: "8" },
  { label: "9", insert: "9" },
  { label: "×", insert: "×", name: "times", tone: "op" },
  { label: "4", insert: "4" },
  { label: "5", insert: "5" },
  { label: "6", insert: "6" },
  { label: "−", insert: "−", name: "minus", tone: "op" },
  { label: "1", insert: "1" },
  { label: "2", insert: "2" },
  { label: "3", insert: "3" },
  { label: "+", insert: "+", name: "plus", tone: "op" },
  { label: "Ans", insert: "Ans", name: "last answer" },
  { label: "0", insert: "0" },
  { label: ".", insert: ".", name: "point" },
  { label: "=", action: "equals", name: "equals", tone: "go" },
];

function loadHistory(): Line[] {
  try {
    const lines = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
    return Array.isArray(lines) ? lines.filter((line) => typeof line?.expression === "string" && typeof line?.result === "string").slice(0, HISTORY_SIZE) : [];
  } catch {
    return [];
  }
}

function saveHistory(lines: Line[]) {
  remember(HISTORY_KEY, JSON.stringify(lines));
}

/** A scientific calculator: type or tap, Enter for the answer, and the last ones kept in this browser. */
export function Calculator() {
  const [expression, setExpression] = useState("");
  const [angle, setAngle] = useState<Angle>(() => remembered(ANGLE_KEY, ["deg", "rad"] as const, "deg"));
  const [history, setHistory] = useState<Line[]>(loadHistory);
  const [error, setError] = useState("");
  // The answer just shown: the next operator continues from it, the next digit starts afresh.
  const [justAnswered, setJustAnswered] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const answer = history.length > 0 ? Number(history[0].result) : 0;

  let preview = "";
  try {
    if (expression.trim() && !justAnswered) preview = formatNumber(evaluate(expression, angle, answer));
  } catch {
    preview = "";
  }

  const edit = (next: string, caret: number) => {
    setExpression(next);
    setError("");
    setJustAnswered(false);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(caret, caret);
    });
  };

  const type = (text: string) => {
    const field = input.current;
    if (justAnswered) {
      // After an answer, an operator carries it on and anything else starts a new calculation.
      const carries = /^[+×÷−^!%]/.test(text);
      const start = carries ? expression : "";
      edit(start + text, start.length + text.length);
      return;
    }
    const from = field?.selectionStart ?? expression.length;
    const to = field?.selectionEnd ?? expression.length;
    edit(expression.slice(0, from) + text + expression.slice(to), from + text.length);
  };

  const back = () => {
    const field = input.current;
    const from = field?.selectionStart ?? expression.length;
    const to = field?.selectionEnd ?? expression.length;
    if (from !== to) edit(expression.slice(0, from) + expression.slice(to), from);
    else if (from > 0) {
      // A function name and its bracket go together.
      const name = /(asin|acos|atan|sin|cos|tan|sqrt|ln|log|abs|exp|cbrt|√|Ans)\(?$/.exec(expression.slice(0, from));
      const cut = name ? name[0].length : 1;
      edit(expression.slice(0, from - cut) + expression.slice(from), from - cut);
    }
  };

  const equals = () => {
    if (!expression.trim()) return;
    try {
      const result = formatNumber(evaluate(expression, angle, answer));
      const lines = [{ expression, result }, ...history].slice(0, HISTORY_SIZE);
      setHistory(lines);
      saveHistory(lines);
      setError("");
      setExpression(result);
      setJustAnswered(true);
      requestAnimationFrame(() => input.current?.select());
    } catch (failure) {
      setError(failure instanceof CalcError ? failure.message : "That could not be worked out");
    }
  };

  const press = (key: Key) => {
    if (key.action === "clear") edit("", 0);
    else if (key.action === "back") back();
    else if (key.action === "equals") equals();
    else if (key.insert) type(key.insert);
  };

  const chooseAngle = (next: Angle) => {
    remember(ANGLE_KEY, next);
    setAngle(next);
  };

  return (
    <div className="ls-calc">
      <section className="ls-panel ls-calc-main" aria-label="Calculator">
        <div className="ls-calc-display">
          <div className="ls-calc-modes" role="radiogroup" aria-label="Angles in">
            {(["deg", "rad"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={angle === mode}
                className={angle === mode ? "ls-calc-mode ls-calc-mode-on" : "ls-calc-mode"}
                onClick={() => chooseAngle(mode)}
              >
                {mode === "deg" ? "Degrees" : "Radians"}
              </button>
            ))}
          </div>
          <input
            ref={input}
            className="ls-calc-input"
            aria-label="Calculation"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            placeholder="0"
            value={expression}
            onChange={(event) => {
              setExpression(event.target.value);
              setError("");
              setJustAnswered(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || (event.key === "=" && !event.shiftKey)) {
                event.preventDefault();
                equals();
              } else if (event.key === "Escape") {
                event.preventDefault();
                edit("", 0);
              } else if (justAnswered && event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                type({ "*": "×", "/": "÷", "-": "−" }[event.key] ?? event.key);
              }
            }}
          />
          <p className={error ? "ls-calc-result ls-calc-error" : "ls-calc-result"} role="status" aria-live="polite">
            {error || (preview && `= ${preview}`) || " "}
          </p>
        </div>
        <div className="ls-calc-keys">
          <div className="ls-calc-pad ls-calc-scientific">
            {SCIENTIFIC.map((key) => <CalcKey key={key.label} item={key} onPress={press} />)}
          </div>
          <div className="ls-calc-pad ls-calc-basic">
            {BASIC.map((key) => <CalcKey key={key.label} item={key} onPress={press} />)}
          </div>
        </div>
      </section>
      <aside className="ls-panel ls-calc-history" aria-label="History">
        <div className="ls-calc-history-head">
          <h2><History size={16} aria-hidden="true" /> History</h2>
          {history.length > 0 && (
            <button
              className="lv-icon-button"
              type="button"
              aria-label="Clear history"
              title="Clear history"
              onClick={() => {
                setHistory([]);
                saveHistory([]);
              }}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="lv-caption">Answers appear here. Tap one to use it again.</p>
        ) : (
          <ul className="ls-calc-lines">
            {history.map((line, index) => (
              <li key={index}>
                <button type="button" className="ls-calc-line" onClick={() => edit(line.expression, line.expression.length)} title="Use this calculation again">
                  <span className="ls-calc-line-expression">{line.expression}</span>
                </button>
                <button type="button" className="ls-calc-line ls-calc-line-result" onClick={() => type(line.result)} title="Type this answer">
                  = {line.result}
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

function CalcKey({ item, onPress }: { item: Key; onPress: (key: Key) => void }) {
  return (
    <button
      type="button"
      className={`ls-calc-key${item.tone ? ` ls-calc-${item.tone}` : ""}`}
      aria-label={item.name ?? item.label}
      // The calculation keeps the focus, so its caret stays where the next key goes.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onPress(item)}
    >
      {item.action === "back" ? <Delete size={18} aria-hidden="true" /> : item.label}
    </button>
  );
}
