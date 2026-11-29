import type { CSSProperties } from "react";

type Timed = CSSProperties & Record<`--${string}`, string>;

/** Fountain pen with its nib tip at the bottom-left corner. */
function PenIcon() {
  return (
    <svg viewBox="0 0 20 30" aria-hidden>
      <g transform="translate(0 30)">
        <ellipse cx="3" cy="1.2" rx="5" ry="1.4" fill="rgba(28,26,23,0.12)" />
        <path d="M0 0 L1.6 -4.6 L4.9 -3.1 Z" fill="#b8913f" />
        <path d="M1.6 -4.6 L12.6 -27.4 Q14.4 -28.6 16.2 -26.6 L4.9 -3.1 Z" fill="#23211d" />
        <path d="M3.3 -8.1 L13.2 -27" stroke="rgba(255,255,255,0.22)" strokeWidth="0.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** Writing pace of the handwriting reveals, in ms per character. */
export const WRITE_MS = 52;
/** Typing pace of the typed-text reveals, in ms per character. */
export const TYPE_MS = 34;

export function lineDuration(text: string, msPerChar = WRITE_MS) {
  return Math.max(420, [...text].length * msPerChar);
}

/** One line of handwriting that writes itself once its `Reveal` plays. */
export function HandLine({
  text,
  delay = 0,
  msPerChar = WRITE_MS,
  pen = true,
  className = "",
}: {
  text: string;
  delay?: number;
  msPerChar?: number;
  pen?: boolean;
  className?: string;
}) {
  const style: Timed = { "--d": `${delay}ms`, "--t": `${lineDuration(text, msPerChar)}ms` };
  return (
    <span className={`hw-line ${className}`} style={style}>
      <span className="hw-ink">{text}</span>
      {pen ? (
        <span className="hw-pen" aria-hidden>
          <PenIcon />
        </span>
      ) : null}
    </span>
  );
}

/** One line of typed text that appears key by key. */
export function TypedLine({ text, delay = 0, className = "" }: { text: string; delay?: number; className?: string }) {
  const n = Math.max(1, [...text].length);
  const style: Timed = { "--d": `${delay}ms`, "--t": `${lineDuration(text, TYPE_MS)}ms`, "--n": String(n) };
  return (
    <span className={`type-line inline-block whitespace-nowrap ${className}`} style={style}>
      {text}
    </span>
  );
}

/** Start times for lines written one after another, with a short pen lift between them. */
export function sequence(lines: string[], start: number, msPerChar: number, gap: number) {
  let t = start;
  const delays = lines.map((line) => {
    const d = t;
    t += lineDuration(line, msPerChar) + gap;
    return d;
  });
  return { delays, end: t - gap };
}

export function cue(delay: number): Timed {
  return { "--d": `${delay}ms` };
}
