import Link from "next/link";
import type { CSSProperties } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { Alert } from "@/components/ui/Alert";
import {
  LassoIllustration,
  SheetIllustration,
  VariationIllustration,
} from "@/components/onboarding/illustrations";
import { HeroDemo } from "@/components/landing/HeroDemo";
import { Reveal } from "@/components/landing/Reveal";
import { WriteMock } from "@/components/landing/WriteMock";
import { HandLine, InkBloomLine, WRITE_MS, sequence } from "@/components/landing/Hand";
import { handFont } from "@/components/landing/fonts";
import { INK_COLORS } from "@/lib/ink/papers";
import { LegalLinks } from "@/components/legal/LegalLinks";
import { getHeaderState } from "@/lib/headerState";
import { SIGNUPS_ENABLED } from "@/lib/auth/registration";

const CLOSING_MS = 55;

const rise = (ms: number) => ({ "--rise-delay": `${ms}ms` }) as CSSProperties;

const STEPS = [
  {
    title: "Teach it your hand, once",
    body: "Pick the languages you write and download your sheet. In GoodNotes, write each letter three times and copy two short sentences. It takes about ten minutes, and you can upload a half-finished sheet and come back later.",
    visual: <SheetIllustration className="mx-auto w-full max-w-[17rem]" />,
  },
  {
    title: "Type anything",
    body: "Notes, letters, lists, a whole essay. Choose the paper, pen, tip and ink, and the preview shows exactly the page you will download, line by line.",
    visual: <WriteMock />,
  },
  {
    title: "Open it in GoodNotes",
    body: "Every letter arrives as real pen strokes, not a picture. Erase a word, lasso a line to move it, change its colour or keep writing next to it with your Pencil.",
    visual: <LassoIllustration className="w-full" />,
  },
];

const GREETINGS = ["Thank you", "Köszönöm", "Danke schön", "Merci beaucoup", "¡Muchas gracias!", "Dziękuję", "Grazie mille"];

const MORE = [
  { title: "Your rhythm", body: "Spacing, slant and drift, learned from the sentences you copy." },
  { title: "GoodNotes or PDF", body: "Editable ink for GoodNotes, or a PDF to print and share." },
  { title: "Every page kept", body: "Download again, or reopen the text and write a new version." },
  { title: "Fix any letter", body: "Rewrite just the letters you don’t like on a small sheet." },
];

const FAQ = [
  {
    q: "What do I need?",
    a: "An iPad with GoodNotes, ideally with Apple Pencil, to fill in your sheet once. After that you can type on any device.",
  },
  {
    q: "Is this just a handwriting font?",
    a: "No. A font repeats one shape per letter. InkConvert mixes your three samples of every letter and keeps your spacing and slant, so no two words look stamped.",
  },
  {
    q: "Can I edit the result in GoodNotes?",
    a: "Yes. Erase it, lasso it, move it, resize it or change its colour, like ink you wrote yourself.",
  },
  {
    q: "Which languages are supported?",
    a: "English, Hungarian, German, French, Spanish, Polish and Italian, in any combination. Accents like ő, ß, ñ and ł are written in your own hand.",
  },
  {
    q: "How long does setup take?",
    a: "About ten minutes. Progress is saved after every upload, so you can do it in parts.",
  },
  {
    q: "What happens to my handwriting?",
    a: "It is stored with your account in the EU and only used to write your pages. Never sold or shared. Download or delete it any time from your account.",
  },
];

const H2 = "font-display text-[clamp(2rem,3.6vw,3rem)] leading-[1.06] tracking-[-0.02em] text-ink text-balance";

function Paper({ kind, label, yellow = false }: { kind: "ruled" | "wide" | "grid"; label: string; yellow?: boolean }) {
  const cls = `${kind === "grid" ? "paper-grid" : "paper-lines"} ${yellow ? "paper-yellow" : ""}`;
  const rule = kind === "wide" ? "0.85rem" : "0.6rem";
  return (
    <figure className="paper-chip flex flex-col items-center gap-2">
      <div
        className={`${cls} aspect-[3/4] w-14 rounded-[6px] border border-line shadow-[0_10px_24px_-18px_rgba(28,26,23,0.6)] sm:w-16`}
        style={{ "--rule": rule } as CSSProperties}
      />
      <figcaption className="text-xs text-ink-muted">{label}</figcaption>
    </figure>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = (await searchParams) ?? {};
  const deleted = params.deleted === "1" || params.deleted === "true";
  const { signedIn, ready, isAdmin } = await getHeaderState();
  const appHref = ready ? "/create" : "/onboarding";
  const primaryCta = signedIn
    ? { href: appHref, label: ready ? "Continue writing" : "Continue setup" }
    : SIGNUPS_ENABLED
      ? { href: "/signup", label: "Create your handwriting" }
      : { href: "/login", label: "Log in" };
  const greet = sequence(GREETINGS, 300, WRITE_MS, 160);
  const closing = sequence(["Write once.", "Type forever."], 350, CLOSING_MS, 180);

  return (
    <div className={`${handFont.variable} relative flex min-h-full flex-col overflow-x-clip`}>
      <SiteHeader signedIn={signedIn} ready={ready} isAdmin={isAdmin} />

      <main className="flex-1">
        {deleted ? (
          <div className="mx-auto w-full max-w-6xl px-5 md:px-8">
            <div className="max-w-xl">
              <Alert tone="success" title="Account deleted">
                Your login and handwriting data were permanently removed.
              </Alert>
            </div>
          </div>
        ) : null}

        {/* Hero */}
        <section className="relative isolate mx-auto grid w-full max-w-6xl items-center gap-x-14 gap-y-14 px-5 pb-20 pt-10 md:px-8 md:pt-14 lg:min-h-[calc(100dvh-6rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:content-center lg:py-16">
          <Reveal threshold={0.05} className="relative max-w-xl">
            <h1
              className="rise font-display text-[clamp(2.75rem,6.2vw,4.75rem)] leading-[1.02] tracking-[-0.025em] text-ink text-balance"
              style={rise(80)}
            >
              Type it. Get it in your own{" "}
              <span className="relative inline-block">
                handwriting.
                <svg
                  className="ul-draw absolute -bottom-2 left-0 h-3 w-full text-accent"
                  viewBox="0 0 200 12"
                  preserveAspectRatio="none"
                  aria-hidden
                >
                  <path
                    d="M2 8 C40 3 80 4 120 6 C150 7.5 175 5 198 3"
                    pathLength={1}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </h1>
            <p className="rise mt-7 max-w-md text-lg leading-relaxed text-ink-muted text-pretty" style={rise(180)}>
              Teach it your handwriting once. Then type anything and get real GoodNotes ink you can erase, move and
              recolour.
            </p>
            <div className="rise mt-9 flex flex-wrap items-center gap-x-5 gap-y-3" style={rise(260)}>
              <Link href={primaryCta.href} className="btn btn-primary landing-cta !px-6">
                {primaryCta.label}
                <svg viewBox="0 0 16 16" className="landing-cta-arrow h-4 w-4" fill="none" aria-hidden>
                  <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
              <a href="#how" className="text-sm font-semibold text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline">
                See how it works
              </a>
            </div>
            <ul className="rise mt-10 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-faint" style={rise(340)}>
              <li>10 minute setup</li>
              <li aria-hidden>·</li>
              <li>7 languages</li>
              <li aria-hidden>·</li>
              <li>GoodNotes or PDF</li>
            </ul>
          </Reveal>
          <div className="relative">
            <div className="landing-aura" aria-hidden />
            <HeroDemo />
          </div>
        </section>

        {/* Not a font */}
        <section className="border-y border-line/60 bg-[#fbf8f2]/70">
          <Reveal className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 py-24 md:px-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-20 lg:py-32">
            <div className="max-w-md">
              <h2 className={`rise ${H2}`}>Not a font. Your ink.</h2>
              <p className="rise mt-5 text-lg leading-relaxed text-ink-muted text-pretty" style={rise(100)}>
                Fonts stamp the same shape every time. InkConvert mixes three samples of each of your letters, so no
                two words come out alike.
              </p>
            </div>
            <div className="grid gap-4">
              <figure className="rise rounded-[18px] border border-line bg-white/50 px-6 pb-5 pt-4" style={rise(150)}>
                <figcaption className="text-xs font-semibold text-ink-faint">A handwriting font</figcaption>
                <p
                  className="font-hand mt-1 select-none text-[3rem] leading-[1.3] tracking-[0.55em] text-ink-muted/70"
                  aria-label="The letter a five times, all identical"
                >
                  aaaaa
                </p>
              </figure>
              <figure
                className="rise lift rounded-[18px] border border-accent/25 bg-white px-6 pb-5 pt-4 shadow-[0_24px_50px_-36px_rgba(31,75,122,0.55)]"
                style={rise(260)}
              >
                <figcaption className="text-xs font-semibold text-accent">InkConvert, from your samples</figcaption>
                <VariationIllustration className="mt-1 block h-auto w-full max-w-[22rem]" />
                <p className="text-sm text-ink-faint">Tap to write it again.</p>
              </figure>
            </div>
          </Reveal>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto w-full max-w-6xl scroll-mt-6 px-5 py-20 md:px-8 lg:py-28">
          <Reveal className="max-w-2xl">
            <h2 className="rise font-display text-[clamp(2rem,3.6vw,3rem)] leading-[1.08] tracking-[-0.015em] text-ink">
              How it works
            </h2>
            <p className="rise mt-4 text-lg leading-relaxed text-ink-muted" style={rise(100)}>
              One sheet teaches InkConvert how you write. After that, every page takes seconds.
            </p>
          </Reveal>

          <ol className="mt-16 space-y-20 lg:space-y-28">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <Reveal className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
                  <div className={`max-w-md ${i % 2 ? "lg:order-2 lg:justify-self-start" : ""}`}>
                    <span
                      className="rise font-display text-[4.5rem] leading-none text-accent/25"
                      aria-hidden
                    >
                      {i + 1}
                    </span>
                    <h3
                      className="rise mt-3 font-display text-[clamp(1.6rem,2.6vw,2.15rem)] leading-tight text-ink"
                      style={rise(80)}
                    >
                      <span className="sr-only">Step {i + 1}: </span>
                      {step.title}
                    </h3>
                    <p className="rise mt-4 text-[1.05rem] leading-relaxed text-ink-muted" style={rise(160)}>
                      {step.body}
                    </p>
                  </div>
                  <div
                    className={`rise w-full max-w-lg ${i % 2 ? "lg:order-1 lg:justify-self-end" : "lg:justify-self-end"}`}
                    style={rise(120)}
                  >
                    {step.visual}
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </section>

        {/* Features */}
        <section id="features" className="border-t border-line/60 bg-[#fbf8f2]/70">
          <div className="mx-auto w-full max-w-6xl px-5 py-24 md:px-8 lg:py-32">
            <Reveal className="max-w-2xl">
              <h2 className={`rise ${H2}`}>Made for real notes</h2>
              <p className="rise mt-4 text-lg leading-relaxed text-ink-muted" style={rise(100)}>
                In the languages you actually write, on the paper you like.
              </p>
            </Reveal>

            <div className="mt-14 grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              <Reveal className="lift rounded-[22px] border border-line bg-white/70 p-6 sm:p-8">
                <h3 className="rise font-display text-2xl text-ink">Every language you write</h3>
                <p className="rise mt-2 max-w-md text-ink-muted" style={rise(80)}>
                  Accents are written the way you write them, not borrowed from a font.
                </p>
                <div
                  className="paper-lines font-hand mt-6 grid grid-cols-1 gap-x-8 rounded-[12px] border border-line/70 px-5 pb-3 pt-3 text-[1.45rem] text-[#1f3f7a] sm:grid-cols-2"
                  style={{ "--rule": "2.6rem" } as CSSProperties}
                  role="img"
                  aria-label={GREETINGS.join(", ")}
                >
                  {GREETINGS.map((g, i) => (
                    <div key={g} className="flex h-[2.6rem] items-end">
                      <HandLine text={g} delay={greet.delays[i]} className="translate-y-[0.42em]" />
                    </div>
                  ))}
                </div>
              </Reveal>

              <Reveal className="lift flex flex-col rounded-[22px] border border-line bg-white/70 p-6 sm:p-8">
                <h3 className="rise font-display text-2xl text-ink">Your pen, paper and ink</h3>
                <p className="rise mt-2 text-ink-muted" style={rise(80)}>
                  Fountain pen to fineliner, tips from 0.2 to 1.0 mm.
                </p>
                <div className="rise mt-7 flex items-end gap-4 sm:gap-6" style={rise(140)}>
                  <Paper kind="ruled" label="Ruled" />
                  <Paper kind="wide" label="Yellow" yellow />
                  <Paper kind="grid" label="Grid" />
                </div>
                <ul className="rise mt-auto flex flex-wrap gap-2.5 pt-8" style={rise(200)} aria-label="Ink colours">
                  {INK_COLORS.map((ink) => (
                    <li key={ink.id} title={ink.label}>
                      <span
                        className="ink-swatch block h-6 w-6 rounded-full shadow-[0_0_0_2px_#fff,0_0_0_3px_var(--line)]"
                        style={{ background: ink.hex }}
                      />
                      <span className="sr-only">{ink.label}</span>
                    </li>
                  ))}
                </ul>
              </Reveal>
            </div>

            <Reveal className="mt-16 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {MORE.map((item, i) => (
                <div key={item.title} className="rise border-t border-ink/15 pt-5" style={rise(i * 90)}>
                  <h3 className="font-display text-lg text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-[0.95rem] leading-relaxed text-ink-muted">{item.body}</p>
                </div>
              ))}
            </Reveal>
          </div>
        </section>

        {/* FAQ */}
        <section
          id="faq"
          className="mx-auto grid w-full max-w-6xl scroll-mt-6 gap-10 px-5 py-24 md:px-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:py-32"
        >
          <Reveal>
            <h2 className={`rise ${H2}`}>Questions</h2>
            <p className="rise mt-4 max-w-sm text-lg leading-relaxed text-ink-muted" style={rise(100)}>
              The short answers.
            </p>
          </Reveal>
          <Reveal>
            <div className="rise divide-y divide-line border-y border-line">
              {FAQ.map((item) => (
                <details key={item.q} className="faq-item group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-left font-display text-lg text-ink transition-colors hover:text-accent">
                    {item.q}
                    <svg
                      viewBox="0 0 16 16"
                      className="faq-plus h-4 w-4 shrink-0 text-ink-faint"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      aria-hidden
                    >
                      <path d="M8 2.5 V13.5 M2.5 8 H13.5" />
                    </svg>
                  </summary>
                  <p className="faq-body max-w-xl pb-6 leading-relaxed text-ink-muted">{item.a}</p>
                </details>
              ))}
            </div>
          </Reveal>
        </section>

        {/* Closing */}
        <section className="mx-auto w-full max-w-6xl px-3 pb-6 sm:px-5 md:px-8">
          <Reveal className="overflow-hidden rounded-[28px] bg-[#1d1b18] text-[#f3efe6]">
            <div className="grid items-center gap-10 px-7 py-16 sm:px-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:py-20">
              <div>
                <h2 className="rise font-display text-[clamp(2.2rem,4.4vw,3.6rem)] leading-[1.05] tracking-[-0.02em] text-balance">
                  Your words, in your hand.
                </h2>
                <p className="rise mt-5 max-w-md text-lg leading-relaxed text-[#cfc8ba]" style={rise(100)}>
                  Fill in one sheet tonight. Tomorrow, open your typed notes in GoodNotes as if you wrote them.
                </p>
                <div className="rise mt-9 flex flex-wrap gap-3" style={rise(180)}>
                  <Link
                    href={primaryCta.href}
                    className="btn landing-cta !bg-[#f3efe6] !px-6 !text-[#1d1b18] hover:!bg-white"
                  >
                    {primaryCta.label}
                    <svg viewBox="0 0 16 16" className="landing-cta-arrow h-4 w-4" fill="none" aria-hidden>
                      <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </Link>
                  {signedIn ? (
                    <Link
                      href="/account"
                      className="btn border-[#f3efe6]/25 text-[#f3efe6] hover:border-[#f3efe6]/60"
                    >
                      Account
                    </Link>
                  ) : SIGNUPS_ENABLED ? (
                    <Link
                      href="/login"
                      className="btn border-[#f3efe6]/25 text-[#f3efe6] hover:border-[#f3efe6]/60"
                    >
                      Log in
                    </Link>
                  ) : null}
                </div>
              </div>
              <div
                className="font-hand text-[clamp(2.4rem,5vw,3.6rem)] leading-[1.25] text-[#b9cdf0]"
                role="img"
                aria-label="Write once. Type forever."
              >
                <div>
                  <InkBloomLine
                    text="Write once."
                    delay={closing.delays[0]}
                    msPerChar={CLOSING_MS}
                    className="ink-bloom--light"
                  />
                </div>
                <div className="pl-[12%]">
                  <InkBloomLine
                    text="Type forever."
                    delay={closing.delays[1]}
                    msPerChar={CLOSING_MS}
                    className="ink-bloom--light"
                  />
                </div>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-ink-faint md:px-8">
        <p>
          <span className="font-display text-base text-ink">InkConvert</span>
          <span className="ml-3">Your handwriting, for GoodNotes.</span>
        </p>
        <nav className="flex flex-wrap gap-5" aria-label="Footer">
          <a href="#how" className="hover:text-ink">
            How it works
          </a>
          <a href="#faq" className="hover:text-ink">
            Questions
          </a>
          {signedIn ? (
            <>
              <Link href={appHref} className="hover:text-ink">
                {ready ? "Write" : "Setup"}
              </Link>
              <Link href="/account" className="hover:text-ink">
                Account
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className="hover:text-ink">
                Log in
              </Link>
              {SIGNUPS_ENABLED ? (
                <Link href="/signup" className="hover:text-ink">
                  Create account
                </Link>
              ) : null}
            </>
          )}
        </nav>
        <div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line/70 pt-4 text-xs">
          <p>GoodNotes is a trademark of its respective owner. InkConvert is not affiliated with it.</p>
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}
