import { InkStroke, InkWriting } from "./InkWriting";

/**
 * Setup-step illustrations: real cursive letterforms written stroke by stroke by `InkWriting`.
 * Glyphs are drawn on a local baseline at y = 0 with an x-height of 14 and ascenders to -30.
 */

const GLYPH = {
  a: ["M13 -11 C10.5 -14.6 3.5 -14.4 1.6 -8 C0 -2.6 3 0.6 6.5 0.2 C10 -0.2 12.4 -5 13.4 -13.4 L13 -4 C12.8 -0.6 14.6 0.6 17 -1"],
  b: ["M3.5 -30 C3 -20 2.4 -9 2.6 0 C3 -7.5 6.5 -13.6 11 -13.6 C15.5 -13.6 16.6 -8.5 15.6 -4.6 C14.6 -0.6 10 1 6 -0.4"],
  c: ["M13 -11.5 C11 -14.4 5 -14.4 2.8 -8.4 C0.8 -2.6 3.6 0.6 8.2 0.3 C10.6 0.1 12.6 -1 13.8 -2.6"],
  d: ["M13 -11 C10.5 -14.6 3.5 -14.4 1.6 -8 C0 -2.6 3 0.6 6.5 0.2 C10 -0.2 12.4 -5 13.6 -30 L13 -4 C12.8 -0.6 14.6 0.6 17 -1"],
  e: ["M2 -6 C6 -6.4 12 -7.5 12.6 -10.5 C13 -13.4 8.5 -14.6 5.5 -13 C1.8 -11 0.6 -5 2.8 -1.8 C5 1.2 10 0.6 13 -2"],
  // t stem joins into h; the t is crossed last, as people actually write it.
  th: [
    "M4 -26 C4 -16 3.6 -6 3.8 -2.4 C4 0.8 7 1.2 10 -1.2 C12.6 -4 15.6 -16 16.6 -24 C17.2 -29.5 14.6 -30.5 14.2 -25 C13.8 -17 13.6 -8 13.6 0 C14.6 -7.5 17.8 -13 21.8 -12.8 C25.2 -12.6 25.8 -9.5 25.6 -5.5 L25.6 -3 C25.8 0 28.4 0.6 31 -1.2",
    "M-1 -17 C2.5 -17.6 6.5 -17.8 10.5 -17.4",
  ],
} as const;

/** "hello you" in joined cursive, absolute coords on a baseline at y = 46. */
const SENTENCE = [
  "M10 44 C12 40 15 32 16 27 C16.8 23 14.5 22.5 14 27 L13.5 46 C14 41 16.5 37 19 37.5 C21 38 21 41 21 44 C21.5 46.5 24 46 25.5 43 C27.5 40 29 37 26.8 36.8 C24.5 37 23.5 42 24.5 44.5 C25.5 46.5 28.5 46.5 30.5 44 C33 40 35.5 31 35.8 27 C36 23.5 33.6 23.5 33.4 27.5 C33.2 33 33 40 33.8 44.5 C34.5 46.5 36.5 46.5 38.5 44 C41 40 43.5 31 43.8 27 C44 23.5 41.6 23.5 41.4 27.5 C41.2 33 41 40 41.8 44.5 C42.5 46.5 44.5 46.5 46 44.5 C46.5 41 48 37 50.5 37 C53 37 53.5 41.5 52 44.5 C50.8 46.8 47.8 46.8 47.5 43.5 C47.5 41 50 39 53 38.8 C54.5 38.7 55.5 38.5 56.5 38",
  "M66 38 C66 42 66.5 46 69 46 C71 46 72.5 43 73 38 L73 50 C73 56 70.5 58.5 68 57 C66 55.8 67.5 53 73 51 C75 50.2 76.5 47 78 44 C78.5 41 80 37 82.5 37 C85 37 85.5 41.5 84 44.5 C82.8 46.8 79.8 46.8 79.5 43.5 C79.5 41 82 39 85 38.8 C87 38.6 87 42 87.2 43.5 C87.5 46 89 46.5 90.5 46 C92.5 45.3 93.5 42 93.6 38 L93.6 44 C93.7 46 95 46.8 97.5 45",
];

function Glyph({ name, transform, width }: { name: keyof typeof GLYPH; transform: string; width?: number }) {
  return (
    <g transform={transform}>
      {GLYPH[name].map((d) => (
        <InkStroke key={d} d={d} width={width} />
      ))}
    </g>
  );
}

const note = { stroke: "var(--accent)", strokeWidth: 1, strokeLinecap: "round" as const, fill: "none" };
const noteText = { fontSize: 6.5, fill: "var(--accent)", fontFamily: "system-ui, sans-serif", fontWeight: 600 };

/** Mini character sheet with the first boxes and a sentence line being filled in. */
export function SheetIllustration({ className = "" }: { className?: string }) {
  const cols = 4;
  const rows = 4;
  const chars = ["a", "b", "c", "d", "e", "f", "g", "h", "A", "B", "C", "D", "1", "2", "3", "4"];
  const filled: (keyof typeof GLYPH)[] = ["a", "b", "c", "d", "e"];
  const box = (i: number) => ({ x: 18 + (i % cols) * 32, y: 44 + Math.floor(i / cols) * 30 });
  return (
    <InkWriting
      viewBox="0 0 160 210"
      className={className}
      speed={110}
      lift={120}
      penScale={1.05}
      label="A character sheet being filled in by hand"
    >
      <rect x="6" y="6" width="148" height="198" rx="8" fill="#fbf8f2" stroke="var(--line)" />
      <rect x="18" y="18" width="62" height="6" rx="3" fill="var(--paper-deep)" />
      <rect x="18" y="29" width="94" height="4" rx="2" fill="var(--paper-deep)" />
      {Array.from({ length: rows * cols }, (_, i) => {
        const { x, y } = box(i);
        return (
          <g key={i}>
            <rect x={x} y={y} width="28" height="25" rx="3" fill="none" stroke="var(--line)" />
            <line x1={x + 3} x2={x + 25} y1={y + 18} y2={y + 18} stroke="var(--line)" strokeDasharray="2 2" />
            <text x={x + 3.5} y={y + 7.5} fontSize="5.5" fill="var(--ink-faint)" fontFamily="system-ui">
              {chars[i]}
            </text>
          </g>
        );
      })}
      {filled.map((g, i) => {
        const { x, y } = box(i);
        return <Glyph key={g} name={g} transform={`translate(${x + 9.5} ${y + 18}) scale(0.5)`} width={2.6} />;
      })}
      <text x="18" y="166" fontSize="5.5" fill="var(--ink-faint)" fontFamily="system-ui">
        hello you
      </text>
      <line x1="18" x2="142" y1="186" y2="186" stroke="var(--line)" />
      <line x1="18" x2="142" y1="199" y2="199" stroke="var(--line)" />
      <g transform="translate(18 186) scale(0.78) translate(-10 -46)">
        {SENTENCE.map((d) => (
          <InkStroke key={d} d={d} width={1.9} />
        ))}
      </g>
    </InkWriting>
  );
}

/** Lets a parent play the tip illustrations one after another. */
type Seq = { active?: boolean; onDone?: () => void };

function Frame({
  label,
  children,
  active,
  onDone,
  speed = 105,
}: Seq & { label: string; children: React.ReactNode; speed?: number }) {
  return (
    <InkWriting
      viewBox="0 0 120 72"
      className="mx-auto h-[90px] w-full max-w-[150px] shrink-0 rounded-[12px] md:mx-0"
      speed={speed}
      lift={95}
      delay={120}
      penScale={0.72}
      label={label}
      active={active}
      onDone={onDone}
    >
      <rect x="0.5" y="0.5" width="119" height="71" rx="9" fill="#fbf8f2" stroke="var(--line)" />
      {children}
    </InkWriting>
  );
}

export function BaselineIllustration(seq: Seq) {
  return (
    <Frame {...seq} label="Letters a, b and c written resting on a dashed baseline">
      <line x1="12" x2="108" y1="52" y2="52" stroke="var(--accent)" strokeOpacity="0.45" strokeDasharray="3 2.5" />
      <Glyph name="a" transform="translate(28 52)" />
      <Glyph name="b" transform="translate(52 52)" />
      <Glyph name="c" transform="translate(76 52)" />
      <g className="ink-note">
        <text x="12" y="63" {...noteText}>
          baseline
        </text>
      </g>
    </Frame>
  );
}

export function VariantsIllustration(seq: Seq) {
  return (
    <Frame {...seq} label="The letter a written three times, each slightly different">
      <line x1="10" x2="110" y1="50" y2="50" stroke="var(--line)" />
      <Glyph name="a" transform="translate(18 50) rotate(-3) scale(1.04)" />
      <Glyph name="a" transform="translate(50 50) skewX(-8) scale(0.94 1.06)" />
      <Glyph name="a" transform="translate(82 50.5) rotate(-7) scale(1.1 0.95)" />
      <g className="ink-note">
        {[27, 59, 91].map((x, i) => (
          <text key={x} x={x} y="63" textAnchor="middle" {...noteText}>
            {i + 1}
          </text>
        ))}
      </g>
    </Frame>
  );
}

export function PairsIllustration(seq: Seq) {
  return (
    <Frame {...seq} label="The pair th written joined in one box">
      <line x1="10" x2="110" y1="54" y2="54" stroke="var(--line)" />
      <circle className="ink-note" cx="55.5" cy="50.5" r="5.5" fill="var(--accent)" fillOpacity="0.12" />
      <Glyph name="th" transform="translate(42 54) scale(1.2)" />
      <g className="ink-note">
        <path d="M55.5 57.5 V61" {...note} strokeOpacity="0.6" />
        <text x="55.5" y="67.5" textAnchor="middle" {...noteText}>
          joined
        </text>
      </g>
    </Frame>
  );
}

/** Landing hero: the typed words written out by hand on a ruled page. */
export function HeroIllustration({ className = "" }: { className?: string }) {
  return (
    <InkWriting
      viewBox="0 0 220 150"
      className={className}
      speed={70}
      lift={140}
      delay={500}
      penScale={1.5}
      label="The typed words hello you being written out by hand on ruled paper"
    >
      <rect x="4" y="4" width="212" height="142" rx="10" fill="#fbf8f2" stroke="var(--line)" />
      <line x1="30" x2="30" y1="4" y2="146" stroke="#e6b9b0" strokeWidth="0.6" />
      {[40, 70, 100, 130].map((y) => (
        <line key={y} x1="4" x2="216" y1={y} y2={y} stroke="var(--line)" strokeWidth="0.6" />
      ))}
      <g transform="translate(40 100) scale(1.75) translate(-10 -46)">
        {SENTENCE.map((d) => (
          <InkStroke key={d} d={d} width={1.5} />
        ))}
      </g>
    </InkWriting>
  );
}

/** Landing: the letter a five times from the same hand, never quite the same twice. */
export function VariationIllustration({ className = "" }: { className?: string }) {
  const variants = [
    "translate(8 40) rotate(-3) scale(1.04)",
    "translate(34 40.6) skewX(-8) scale(0.94 1.06)",
    "translate(60 40) rotate(-6) scale(1.1 0.95)",
    "translate(86 40.4) skewX(-3) scale(1 1.04)",
    "translate(112 39.8) rotate(-1.5) scale(0.96 1)",
  ];
  return (
    <InkWriting
      viewBox="0 0 136 50"
      className={className}
      speed={85}
      lift={120}
      penScale={0.9}
      label="The letter a written five times, each one slightly different"
    >
      <line x1="2" x2="134" y1="40" y2="40" stroke="var(--line)" strokeWidth="0.6" />
      {variants.map((t) => (
        <Glyph key={t} name="a" transform={t} width={1.9} />
      ))}
    </InkWriting>
  );
}

/**
 * Landing: "hello you" on a GoodNotes page; the lasso selects "you", recolours it and nudges it,
 * because the result is ink, not a picture. Animated by the landing `Reveal` classes.
 */
export function LassoIllustration({ className = "" }: { className?: string }) {
  const ink = { fill: "none", stroke: "#1f3f7a", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg
      viewBox="0 0 220 136"
      className={className}
      role="img"
      aria-label="In GoodNotes, the lasso selects the handwritten word you, recolours it and moves it"
    >
      <rect x="0.5" y="0.5" width="219" height="135" rx="10" fill="#fbf9f3" stroke="var(--line)" />
      <line x1="22" x2="22" y1="1" y2="135" stroke="#e6b9b0" strokeWidth="0.6" />
      {[44, 72, 100, 128].map((y) => (
        <line key={y} x1="1" x2="219" y1={y} y2={y} stroke="#dcd6ca" strokeWidth="0.6" />
      ))}
      <g transform="translate(30 100) scale(1.6) translate(-10 -46)">
        <path d={SENTENCE[0]} {...ink} strokeWidth={0.95} />
      </g>
      <g className="lasso-word">
        <g transform="translate(30 100) scale(1.6) translate(-10 -46)">
          <path d={SENTENCE[1]} {...ink} strokeWidth={0.95} />
        </g>
      </g>
      <path
        className="lasso-loop"
        d="M118 78 C132 69 164 69 176 78 C187 87 187 113 176 122 C163 131 129 131 117 122 C106 113 106 89 118 78"
        fill="rgba(31, 75, 122, 0.04)"
        stroke="var(--accent)"
        strokeWidth="0.9"
      />
      <g className="cue" style={{ "--d": "1100ms" } as React.CSSProperties}>
        <rect x="114" y="50" width="66" height="15" rx="7.5" fill="#23211d" />
        <circle cx="124" cy="57.5" r="3" fill="#1f3f7a" stroke="#fbf9f3" strokeWidth="0.6" />
        <circle cx="133" cy="57.5" r="3" fill="#731f2e" stroke="#fbf9f3" strokeWidth="0.6" />
        <circle cx="142" cy="57.5" r="3" fill="#1a6b66" stroke="#fbf9f3" strokeWidth="0.6" />
        <text x="150" y="60" fontSize="6.5" fill="#fbf9f3" fontFamily="system-ui, sans-serif" fontWeight="600">
          Move
        </text>
      </g>
    </svg>
  );
}

export function SentenceIllustration(seq: Seq) {
  return (
    <Frame {...seq} speed={150} label="The words hello you written on a line, with the space between them highlighted">
      <line x1="8" x2="112" y1="46" y2="46" stroke="var(--line)" />
      <g transform="translate(6 0)">
        {SENTENCE.map((d) => (
          <InkStroke key={d} d={d} />
        ))}
      </g>
      <g className="ink-note">
        <path d="M64 27 v3 M64 28.5 h7.5 M71.5 27 v3" {...note} />
        <text x="67.75" y="22" textAnchor="middle" {...noteText}>
          space
        </text>
      </g>
    </Frame>
  );
}
