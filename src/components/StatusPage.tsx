import Link from "next/link";

export function StatusPage({
  code,
  title,
  lead,
  primaryHref,
  primaryLabel,
  onPrimary,
  secondaryHref = "/",
  secondaryLabel = "Home",
}: {
  code: string;
  title: string;
  lead: string;
  primaryHref?: string;
  primaryLabel: string;
  onPrimary?: () => void;
  secondaryHref?: string;
  secondaryLabel?: string;
}) {
  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col justify-center px-5 py-16">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-faint">{code}</p>
      <h1 className="mt-3 font-display text-4xl text-ink">{title}</h1>
      <p className="mt-3 text-base leading-relaxed text-ink-muted">{lead}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        {onPrimary ? (
          <button type="button" className="btn btn-primary" onClick={onPrimary}>
            {primaryLabel}
          </button>
        ) : primaryHref ? (
          <Link href={primaryHref} className="btn btn-primary">
            {primaryLabel}
          </Link>
        ) : null}
        <Link href={secondaryHref} className="btn btn-secondary">
          {secondaryLabel}
        </Link>
      </div>
    </main>
  );
}
