"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Marks its subtree `data-play` the first time it scrolls into view, which starts the CSS
 * animations inside (`.rise`, `.hw-ink`, `.cue`…). Reduced motion shows everything at rest.
 */
export function Reveal({
  className = "",
  threshold = 0.25,
  id,
  children,
}: {
  className?: string;
  threshold?: number;
  id?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [play, setPlay] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setPlay(true);
          io.disconnect();
        }
      },
      { threshold, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);

  return (
    <div ref={ref} id={id} data-reveal="" data-play={play ? "" : undefined} className={className}>
      {children}
    </div>
  );
}
