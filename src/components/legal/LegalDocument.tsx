import Link from "next/link";
import type { ReactNode } from "react";
import { Alert } from "@/components/ui/Alert";
import { hasLegalPlaceholders } from "@/lib/legal/config";

export type LegalSection = { id: string; title: string; body: ReactNode };

const DOCS = [
  { href: "/terms", label: "Terms of Service" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/imprint", label: "Legal notice" },
] as const;

export function LegalDocument({
  href,
  title,
  meta,
  summary,
  sections,
}: {
  href: string;
  title: string;
  /** e.g. "Effective 29 November 2026 · Version 2026-11-29" */
  meta?: string;
  /** Plain-language highlights shown above the full text. */
  summary?: ReactNode[];
  sections: LegalSection[];
}) {
  return (
    <article className="mx-auto w-full max-w-6xl px-5 pb-20 pt-6 md:px-8 md:pt-10">
      <nav className="mb-8 flex flex-wrap gap-2 text-sm print:hidden" aria-label="Legal documents">
        {DOCS.map((d) => (
          <Link
            key={d.href}
            href={d.href}
            aria-current={d.href === href ? "page" : undefined}
            className={`rounded-full border px-3.5 py-1.5 transition-colors ${
              d.href === href
                ? "border-ink/80 bg-ink text-[#f8f5ee]"
                : "border-line bg-white/50 text-ink-muted hover:border-ink/30 hover:text-ink"
            }`}
          >
            {d.label}
          </Link>
        ))}
      </nav>

      <header className="max-w-3xl">
        <h1 className="font-display text-[clamp(2.3rem,4.5vw,3.4rem)] leading-[1.05] tracking-[-0.015em] text-ink">
          {title}
        </h1>
        {meta ? <p className="mt-3 text-sm text-ink-faint">{meta}</p> : null}
      </header>

      {hasLegalPlaceholders() ? (
        <div className="mt-6 max-w-3xl">
          <Alert tone="warning" title="Operator details missing">
            Some details in brackets, like the operator name, address and contact email, still need to be filled in
            in <code className="font-mono text-[0.85em]">src/lib/legal/config.ts</code> before launch.
          </Alert>
        </div>
      ) : null}

      <div className="mt-10 grid gap-12 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-16">
        <aside className="hidden lg:block print:hidden">
          <nav className="sticky top-8 text-sm" aria-label="On this page">
            <p className="mb-3 text-xs font-semibold text-ink-faint">On this page</p>
            <ol className="space-y-2 border-l border-line">
              {sections.map((s, i) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="-ml-px block border-l border-transparent pl-4 leading-snug text-ink-muted transition-colors hover:border-ink/40 hover:text-ink"
                  >
                    <span className="mr-1.5 tabular-nums text-ink-faint">{i + 1}.</span>
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <div className="min-w-0 max-w-3xl">
          {summary?.length ? (
            <section className="mb-12 rounded-[16px] border border-line bg-white/60 px-5 py-5 sm:px-6" aria-label="Summary">
              <h2 className="font-display text-xl text-ink">The short version</h2>
              <ul className="mt-3 space-y-2 text-[0.97rem] leading-relaxed text-ink-muted">
                {summary.map((item, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-accent/60" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-xs text-ink-faint">
                This summary is for convenience. The full text below is what applies.
              </p>
            </section>
          ) : null}

          <div className="legal-prose">
            {sections.map((s, i) => (
              <section key={s.id} id={s.id} className="scroll-mt-8">
                <h2>
                  <span className="mr-2 tabular-nums text-ink-faint">{i + 1}.</span>
                  {s.title}
                </h2>
                {s.body}
              </section>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}
