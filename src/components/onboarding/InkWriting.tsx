"use client";

import { useCallback, useEffect, useRef } from "react";

/** One pen stroke; drawn in document order like real writing. */
export function InkStroke({ d, width = 1.7 }: { d: string; width?: number }) {
  return (
    <path
      d={d}
      data-ink=""
      fill="none"
      stroke="var(--ink-pen, #1d3461)"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/** Small fountain pen whose nib tip sits at (0, 0). */
function Pen({ scale }: { scale: number }) {
  return (
    <g data-pen="" style={{ opacity: 0 }} pointerEvents="none">
      <g transform={`scale(${scale})`}>
        <ellipse cx="3" cy="1.2" rx="5" ry="1.4" fill="rgba(28,26,23,0.12)" />
        <path d="M0 0 L1.6 -4.6 L4.9 -3.1 Z" fill="#b8913f" />
        <path d="M0 0 L3.1 -3.8" stroke="#7a5d22" strokeWidth="0.35" />
        <path d="M1.6 -4.6 L12.6 -27.4 Q14.4 -28.6 16.2 -26.6 L4.9 -3.1 Z" fill="#23211d" />
        <path d="M3.3 -8.1 L13.2 -27" stroke="rgba(255,255,255,0.22)" strokeWidth="0.6" strokeLinecap="round" />
      </g>
    </g>
  );
}

type Seg = { el: SVGPathElement; len: number; start: number; dur: number; m: DOMMatrix };

/**
 * Path-local → svg user-space matrix from SVG `transform` attributes only, so CSS slides,
 * scrolling or zoom on the page can't shift the pen away from the ink.
 */
function svgMatrix(el: SVGGraphicsElement, root: SVGSVGElement): DOMMatrix {
  let m = new DOMMatrix();
  for (let n: Element | null = el; n && n !== root; n = n.parentElement) {
    const t = (n as SVGGraphicsElement).transform?.baseVal.consolidate();
    if (t) m = DOMMatrix.fromMatrix(t.matrix).multiply(m);
  }
  return m;
}

/** Hide a stroke fully; the gap is longer than the dash so no round cap dot shows. */
function hideInk(el: SVGPathElement): number {
  const len = el.getTotalLength();
  el.style.strokeDasharray = `${len} ${len + 2}`;
  el.style.strokeDashoffset = `${len + 1}`;
  return len;
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * SVG that "writes" its `InkStroke` children one after another at pen speed, with a pen
 * gliding along the line and lifting between strokes. Starts when scrolled into view, or
 * when `active` turns true if a parent sequences several; tap to replay. Reduced motion
 * shows the finished ink.
 */
export function InkWriting({
  viewBox,
  className = "",
  speed = 60,
  lift = 150,
  delay = 250,
  penScale = 1,
  label,
  active,
  onDone,
  children,
}: {
  /** Parent-controlled start; omit to start on scroll into view. */
  active?: boolean;
  /** Fires once the last stroke is written (immediately with reduced motion). */
  onDone?: () => void;
  viewBox: string;
  className?: string;
  /** viewBox units per second while the pen is down. */
  speed?: number;
  /** Pause (ms) between strokes while the pen travels to the next one. */
  lift?: number;
  delay?: number;
  penScale?: number;
  label?: string;
  children: React.ReactNode;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const rafRef = useRef(0);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  const play = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return;
    cancelAnimationFrame(rafRef.current);
    const paths = [...svg.querySelectorAll<SVGPathElement>("path[data-ink]")];
    const pen = svg.querySelector<SVGGElement>("g[data-pen]");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const segs: Seg[] = [];
    let t = delay;
    for (const el of paths) {
      const len = hideInk(el);
      if (reduce) el.style.strokeDashoffset = "0";
      const dur = Math.max(140, (len / speed) * 1000);
      segs.push({ el, len, start: t, dur, m: svgMatrix(el, svg) });
      t += dur + lift;
    }
    svg.dataset.ready = "";
    delete svg.dataset.done;
    if (reduce || !segs.length) {
      if (pen) pen.style.opacity = "0";
      svg.dataset.done = "";
      onDoneRef.current?.();
      return;
    }
    const total = t;

    const toRoot = (s: Seg, at: number) => {
      const p = s.el.getPointAtLength(at);
      const pt = new DOMPoint(p.x, p.y).matrixTransform(s.m);
      return { x: pt.x, y: pt.y };
    };

    const t0 = performance.now();
    const frame = (now: number) => {
      const el = now - t0;
      let penAt: { x: number; y: number } | null = null;
      let lifted = 0;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i]!;
        const k = Math.min(1, Math.max(0, (el - s.start) / s.dur));
        const drawn = s.len * easeInOut(k);
        // Pen tip and ink end share the same length along the path, so they never part.
        s.el.style.strokeDashoffset = k === 0 ? `${s.len + 1}` : `${s.len - drawn}`;
        if (el >= s.start && el < s.start + s.dur) penAt = toRoot(s, drawn);
        const next = segs[i + 1];
        const gapStart = s.start + s.dur;
        if (!penAt && next && el >= gapStart && el < next.start) {
          const g = easeInOut((el - gapStart) / lift);
          const a = toRoot(s, s.len);
          const b = toRoot(next, 0);
          penAt = { x: a.x + (b.x - a.x) * g, y: a.y + (b.y - a.y) * g };
          lifted = Math.sin(g * Math.PI);
        }
      }
      if (pen) {
        if (penAt && el < total) {
          pen.style.opacity = "1";
          pen.setAttribute("transform", `translate(${penAt.x} ${penAt.y - lifted * 2.2 * penScale})`);
        } else {
          pen.style.opacity = el < segs[0]!.start ? "0" : String(Math.max(0, 1 - (el - total + lift) / 300));
          if (el >= segs[0]!.start && !penAt) {
            const last = segs[segs.length - 1]!;
            const p = toRoot(last, last.len);
            pen.setAttribute("transform", `translate(${p.x + (el - total + lift) * 0.01} ${p.y - 3})`);
          }
        }
      }
      if (el >= total - lift && svg.dataset.done === undefined) {
        svg.dataset.done = "";
        onDoneRef.current?.();
      }
      if (el < total + 400) rafRef.current = requestAnimationFrame(frame);
      else if (pen) pen.style.opacity = "0";
    };
    rafRef.current = requestAnimationFrame(frame);
  }, [delay, lift, speed, penScale]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    // Hide ink until the pen reaches it.
    for (const el of svg.querySelectorAll<SVGPathElement>("path[data-ink]")) hideInk(el);
    svg.dataset.ready = "";
    if (active !== undefined) {
      if (active) play();
      return () => cancelAnimationFrame(rafRef.current);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          play();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(svg);
    return () => {
      io.disconnect();
      cancelAnimationFrame(rafRef.current);
    };
  }, [play, active]);

  return (
    <svg
      ref={svgRef}
      data-ink-writing=""
      viewBox={viewBox}
      className={`cursor-pointer select-none ${className}`}
      role="img"
      aria-label={label ? `${label} (tap to replay)` : undefined}
      aria-hidden={label ? undefined : true}
      onClick={play}
    >
      {children}
      <Pen scale={penScale} />
    </svg>
  );
}
