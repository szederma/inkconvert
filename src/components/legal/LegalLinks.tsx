import Link from "next/link";

const LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/imprint", label: "Legal notice" },
] as const;

export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav className={`flex flex-wrap gap-x-5 gap-y-1 ${className}`} aria-label="Legal">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className="transition-colors hover:text-ink">
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

/** Slim footer for app, auth and legal pages. */
export function SiteFooter({ className = "" }: { className?: string }) {
  return (
    <footer
      className={`mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-xs text-ink-faint sm:px-6 md:px-8 ${className}`}
    >
      <p>© {new Date().getFullYear()} InkConvert</p>
      <LegalLinks />
    </footer>
  );
}
