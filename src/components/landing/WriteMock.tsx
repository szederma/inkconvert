const TEXT = ["Saturday:", "eggs, flour, lemons", "call Grandma at 5", "flowers for Anna"];
const INKS = [
  { label: "Blue", hex: "#1f478e" },
  { label: "Black", hex: "#1e1b1b" },
  { label: "Burgundy", hex: "#731f2e" },
];

/** Write page in miniature: typed list on the left, the same list in ink on the right. */
export function WriteMock() {
  return (
    <div className="rounded-[20px] border border-line bg-[#fffdf9] p-3.5 shadow-[0_30px_60px_-40px_rgba(28,26,23,0.5)] sm:p-5">
      <div className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] gap-3 sm:gap-4">
        <div className="rounded-[12px] border border-line bg-white px-3 py-3 sm:px-4">
          <p className="mb-2 text-[0.7rem] font-semibold text-ink-faint">Your text</p>
          <div className="text-[0.82rem] leading-[1.85] text-ink sm:text-[0.95rem]">
            {TEXT.map((line) => (
              <p key={line} className="truncate">
                {line}
              </p>
            ))}
          </div>
        </div>
        <div
          className="paper-ruled paper-yellow ink-cycle font-hand overflow-hidden rounded-[10px] border border-line/70 pb-3 pl-[2.6rem] pr-2 pt-[var(--rule)] text-[0.92rem] text-[#1f478e] [--rule:1.6rem] sm:pl-[2.75rem] sm:text-[1.32rem] sm:[--rule:2.1rem]"
          role="img"
          aria-label={`The same list written by hand: ${TEXT.join(", ")}`}
        >
          {TEXT.map((line, i) => (
            <div key={line} className={`flex h-[var(--rule)] items-end whitespace-nowrap ${i === 0 ? "" : "pl-1"}`}>
              <span className="translate-y-[0.38em]">{line}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-medium text-ink-muted">
        <span className="rounded-full border border-line bg-white px-2.5 py-1">Ruled · yellow</span>
        <span className="rounded-full border border-line bg-white px-2.5 py-1">Fountain pen · 0.5 mm</span>
        <span className="relative ml-auto flex gap-2" aria-label="Ink colours">
          {INKS.map((ink) => (
            <span
              key={ink.hex}
              className="h-6 w-6 rounded-full border-2 border-white shadow-[0_0_0_1px_var(--line)]"
              style={{ background: ink.hex }}
              title={ink.label}
            />
          ))}
          <span
            className="ink-ring pointer-events-none absolute left-0 top-0 h-6 w-6 rounded-full shadow-[0_0_0_2px_var(--accent)]"
            aria-hidden
          />
        </span>
      </div>
    </div>
  );
}
