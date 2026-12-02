"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { SignOutButton } from "./SignOutButton";
import { SIGNUPS_ENABLED } from "@/lib/auth/registration";

const NAV = [
  { href: "/create", label: "Write" },
  { href: "/library", label: "Library" },
  { href: "/letters", label: "Handwriting" },
  { href: "/preferences", label: "Style" },
] as const;

const READY_PREFETCH = ["/create", "/library", "/letters", "/preferences", "/account"] as const;

export function SiteHeader({
  signedIn = false,
  ready = true,
  isAdmin = false,
}: {
  signedIn?: boolean;
  /** False until the handwriting is learned: the app collapses to setup + account. */
  ready?: boolean;
  /** Sole admin email — invite management. */
  isAdmin?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const appHome = signedIn ? (ready ? "/create" : "/onboarding") : "/";
  /** On the marketing home, keep the brand link here so signed-in users can stay on the landing page. */
  const home = pathname === "/" ? "/" : appHome;
  const onLanding = pathname === "/";

  useEffect(() => {
    if (!signedIn) return;
    if (ready) {
      for (const href of READY_PREFETCH) router.prefetch(href);
      if (isAdmin) router.prefetch("/admin/invites");
    } else {
      router.prefetch("/onboarding");
      router.prefetch("/account");
      if (isAdmin) router.prefetch("/admin/invites");
    }
  }, [signedIn, ready, isAdmin, router]);

  function navLink(href: string, label: string) {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return (
      <Link
        key={href}
        href={href}
        prefetch
        className={`nav-pill rounded-full px-3 py-1.5 transition-colors hover:bg-white/60 ${
          active ? "bg-white/80 font-semibold text-ink shadow-[0_1px_0_rgba(28,26,23,0.06)]" : ""
        }`}
        aria-current={active ? "page" : undefined}
      >
        {label}
      </Link>
    );
  }

  return (
    <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-4 sm:px-6 sm:py-5 md:px-8">
      <Link href={home} className="shrink-0 font-display text-xl tracking-tight text-ink" prefetch>
        InkConvert
      </Link>
      {signedIn ? (
        ready ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-1 text-sm text-ink-muted md:w-auto md:justify-end md:gap-4">
            {onLanding ? (
              <div className="mr-1 hidden items-center gap-1 lg:flex">
                <a href="#how" className="nav-pill rounded-full px-3 py-1.5 transition-colors hover:bg-white/60">
                  How it works
                </a>
                <a href="#faq" className="nav-pill rounded-full px-3 py-1.5 transition-colors hover:bg-white/60">
                  Questions
                </a>
                <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden />
              </div>
            ) : null}
            <nav className="flex flex-wrap items-center gap-0.5 sm:gap-1" aria-label="Main">
              {NAV.map((item) => navLink(item.href, item.label))}
              {isAdmin ? navLink("/admin/invites", "Invites") : null}
            </nav>
            <span className="hidden h-5 w-px bg-line md:block" aria-hidden />
            {navLink("/account", "Account")}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1 text-sm text-ink-muted">
            <span className="mr-2 hidden text-ink-faint sm:inline">Setting up your handwriting</span>
            {onLanding ? (
              <Link className="btn btn-primary" href="/onboarding" prefetch>
                Continue setup
              </Link>
            ) : null}
            {pathname.startsWith("/account") && navLink("/onboarding", "Back to setup")}
            {isAdmin ? navLink("/admin/invites", "Invites") : null}
            {navLink("/account", "Account")}
            <SignOutButton className="nav-pill" />
          </div>
        )
      ) : (
        <nav className="flex items-center gap-2 text-sm" aria-label="Main">
          {onLanding ? (
            <div className="mr-3 hidden items-center gap-1 text-ink-muted lg:flex">
              <a href="#how" className="nav-pill rounded-full px-3 py-1.5 transition-colors hover:bg-white/60">
                How it works
              </a>
              <a href="#features" className="nav-pill rounded-full px-3 py-1.5 transition-colors hover:bg-white/60">
                Features
              </a>
              <a href="#faq" className="nav-pill rounded-full px-3 py-1.5 transition-colors hover:bg-white/60">
                Questions
              </a>
            </div>
          ) : null}
          <Link className={SIGNUPS_ENABLED ? "btn btn-secondary" : "btn btn-primary"} href="/login" prefetch>
            Log in
          </Link>
          {SIGNUPS_ENABLED ? (
            <Link className="btn btn-primary" href="/signup" prefetch>
              Create account
            </Link>
          ) : null}
        </nav>
      )}
    </header>
  );
}
