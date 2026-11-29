"use client";

import { INK_COLORS, inkColorHex } from "@/lib/ink/papers";
import { PEN_TOOLS } from "@/lib/ink/pens";
import type { LearnedPenStyle } from "@/lib/ink/preferences";
import type { HandMetrics } from "@/lib/enrollment/handMetrics";

type Attr = { label: string; value: React.ReactNode; hint?: string };

function inkHexOf(pen: LearnedPenStyle): string {
  if (pen.customColor) return pen.customColor;
  return pen.colorId === "custom" ? "#1e1b1b" : inkColorHex(pen.colorId);
}

function inkName(pen: LearnedPenStyle): string {
  const hex = inkHexOf(pen).toLowerCase();
  const exact = INK_COLORS.find((c) => c.hex.toLowerCase() === hex);
  if (exact) return exact.label;
  if (pen.colorId !== "custom") {
    return INK_COLORS.find((c) => c.id === pen.colorId)?.label ?? "Ink";
  }
  return "Exact ink";
}

/** Thin → thick → thin ribbon drawn at the learned contrast (or flat for even-width pens). */
function WidthSwatch({ color, range }: { color: string; range: [number, number] | null }) {
  const [thin, thick] = range ?? [1, 1];
  const scale = 4 / Math.max(1, thick);
  const t = Math.max(0.6, thin * scale);
  const k = thick * scale;
  const d =
    `M4 ${12 - t / 2} C 22 ${12 - t / 2}, 26 ${12 - k / 2}, 36 ${12 - k / 2} S 52 ${12 - t / 2}, 68 ${12 - t / 2}` +
    ` L68 ${12 + t / 2} C 52 ${12 + t / 2}, 46 ${12 + k / 2}, 36 ${12 + k / 2} S 22 ${12 + t / 2}, 4 ${12 + t / 2} Z`;
  return (
    <svg viewBox="0 0 72 24" className="h-5 w-16 shrink-0" aria-hidden>
      <path d={d} fill={color} />
    </svg>
  );
}

function slantText(slant: number): string {
  const deg = Math.round((Math.atan(slant) * 180) / Math.PI);
  if (Math.abs(deg) < 2) return "Upright";
  return `${Math.abs(deg)}° ${deg > 0 ? "right" : "left"}`;
}

function spacingWord(v: number, edges: [number, number], words: [string, string, string]): string {
  return v < edges[0] ? words[0] : v < edges[1] ? words[1] : words[2];
}

function AttrTile({ label, value, hint }: Attr) {
  return (
    <div className="min-w-0 bg-paper/70 px-3.5 py-3">
      <dt className="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-ink-faint">{label}</dt>
      <dd className="mt-1 flex min-h-6 items-center gap-2 text-sm font-semibold text-ink">{value}</dd>
      {hint ? <p className="mt-0.5 text-xs leading-snug text-ink-muted">{hint}</p> : null}
    </div>
  );
}

function AttrGrid({ items }: { items: Attr[] }) {
  return (
    <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-[10px] border border-line bg-line min-[30rem]:grid-cols-2 lg:grid-cols-4">
      {items.map((a) => (
        <AttrTile key={a.label} {...a} />
      ))}
    </dl>
  );
}

/**
 * What the sheet upload taught us: pen / ink from the stroke data and rhythm / style
 * from the sentence lines. Pen values are applied unless the user overrides them.
 */
export function LearnedHandCard({
  pen,
  style,
  styleActive,
  penSource,
  onRestore,
}: {
  pen?: LearnedPenStyle;
  style: HandMetrics;
  styleActive: boolean;
  penSource?: "upload" | "manual";
  onRestore: () => void;
}) {
  const hasStyle =
    style.letterSpacing != null || style.wordSpacing != null || style.slant != null || style.baselineWobble != null;
  if (!pen && !hasStyle) return null;

  const penItems: Attr[] = [];
  if (pen) {
    const hex = inkHexOf(pen);
    const tool = PEN_TOOLS.find((t) => t.id === pen.penTool);
    const expressive = tool?.widthMode === "expressive";
    penItems.push(
      {
        label: "Ink colour",
        value: (
          <>
            <span
              className="h-4 w-4 shrink-0 rounded-full border border-black/10 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.35)]"
              style={{ background: hex }}
            />
            <span className="truncate">{inkName(pen)}</span>
          </>
        ),
        hint: hex.toUpperCase(),
      },
      {
        label: "Pen",
        value: <span className="truncate">{tool?.label ?? pen.penTool}</span>,
        hint: `${pen.penSizeMm.toFixed(2)} mm tip`,
      },
      {
        label: "Line width",
        value: (
          <>
            <WidthSwatch color={hex} range={expressive ? (pen.widthRange ?? [0.7, 1.3]) : null} />
            <span className="truncate">
              {!expressive
                ? "Even"
                : pen.widthRange
                  ? `${pen.widthRange[0].toFixed(2)}× – ${pen.widthRange[1].toFixed(2)}×`
                  : "Varies"}
            </span>
          </>
        ),
        hint: !expressive
          ? "Same width on every stroke"
          : pen.widthRange
            ? "Thin to thick, from your pen pressure"
            : "Thicker downstrokes, like a nib",
      },
      {
        label: "Read from",
        value: `${pen.strokeCount.toLocaleString()} strokes`,
        hint: `${pen.confidence[0]!.toUpperCase()}${pen.confidence.slice(1)} confidence`,
      },
    );
  }

  const styleItems: Attr[] = [];
  if (style.letterSpacing != null) {
    styleItems.push({
      label: "Letter spacing",
      value: spacingWord(style.letterSpacing, [0.025, 0.07], ["Close", "Natural", "Airy"]),
      hint: "Gap between letters in a word",
    });
  }
  if (style.wordSpacing != null) {
    styleItems.push({
      label: "Word spacing",
      value: spacingWord(style.wordSpacing, [0.45, 0.75], ["Compact", "Natural", "Wide"]),
      hint: "Space you leave between words",
    });
  }
  if (style.slant != null) {
    styleItems.push({ label: "Slant", value: slantText(style.slant), hint: "Lean of your downstrokes" });
  }
  if (style.baselineWobble != null) {
    styleItems.push({
      label: "Baseline",
      value: spacingWord(style.baselineWobble, [0.01, 0.02], ["Steady", "Natural", "Lively"]),
      hint: "How your line drifts on the rule",
    });
  }

  return (
    <section className="panel space-y-4 p-5" aria-labelledby="learned-hand-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-xl flex-1 basis-[16rem]">
          <h2 id="learned-hand-title" className="font-medium text-ink">
            Learned from your handwriting
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-faint">
            Read from your uploaded sheet. Pen and ink come from your strokes; spacing and style come from the
            sentence lines. Letter shapes come only from the character boxes.
          </p>
        </div>
        {pen && (
          <div className="ml-auto flex items-center gap-2">
            {penSource === "upload" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/30 bg-[#eef5f0] px-2.5 py-1 text-xs font-semibold text-ok">
                <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden />
                Pen applied
              </span>
            ) : (
              <button type="button" className="btn btn-secondary" onClick={onRestore}>
                Use uploaded pen
              </button>
            )}
          </div>
        )}
      </div>

      {penItems.length > 0 && <AttrGrid items={penItems} />}
      {styleItems.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-ink-muted">
            Writing style{" "}
            <span className="font-normal text-ink-faint">
              {styleActive
                ? "· applied to your notes"
                : "· off. Turn on “Use spacing from my character sheet” under Fine-tune spacing"}
            </span>
          </p>
          <AttrGrid items={styleItems} />
        </div>
      )}
      {pen && penSource !== "upload" && (
        <p className="text-xs text-ink-faint">You changed the pen below, so your choice is used instead.</p>
      )}
    </section>
  );
}
