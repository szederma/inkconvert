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
export const TYPE_MS = 28;
/** Ink-bloom pace when typed text converts into handwriting. */
export const BLOOM_MS = 34;

export function lineDuration(text: string, msPerChar = WRITE_MS) {
  return Math.max(420, [...text].length * msPerChar);
}

/** Deterministic 0–1 drift so SSR and client match. */
function charDrift(i: number) {
  const n = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return n - Math.floor(n);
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

/**
 * Handwriting that materialises letter by letter with a soft ink bloom —
 * feels generated, not traced by a pen.
 */
export function InkBloomLine({
  text,
  delay = 0,
  msPerChar = BLOOM_MS,
  className = "",
}: {
  text: string;
  delay?: number;
  msPerChar?: number;
  className?: string;
}) {
  const chars = [...text];
  return (
    <span className={`ink-bloom ${className}`}>
      {chars.map((ch, i) => {
        const r = charDrift(i + text.length);
        const style: Timed = {
          "--d": `${delay + i * msPerChar}ms`,
          "--rx": `${((r - 0.5) * 4.2).toFixed(2)}deg`,
          "--dy": `${((r - 0.5) * 0.1).toFixed(3)}em`,
        };
        return (
          <span key={`${i}-${ch}`} className="ink-bloom-ch" style={style}>
            {ch === " " ? "\u00A0" : ch}
          </span>
        );
      })}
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

/**
 * Typed line that types in, then soft-dissolves so handwriting can bloom through it.
 */
export function TypedMorphLine({
  text,
  typeDelay = 0,
  dissolveDelay,
  className = "",
}: {
  text: string;
  typeDelay?: number;
  dissolveDelay: number;
  className?: string;
}) {
  const n = Math.max(1, [...text].length);
  const style: Timed = {
    "--d": `${typeDelay}ms`,
    "--t": `${lineDuration(text, TYPE_MS)}ms`,
    "--n": String(n),
    "--dissolve-d": `${dissolveDelay}ms`,
  };
  return (
    <span className={`type-morph inline-block whitespace-nowrap ${className}`} style={style}>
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
