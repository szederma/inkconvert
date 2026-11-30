/**
 * Turns an SVG centre-line (absolute M / L / C / Z only) into a filled pen-stroke outline:
 * a gentle deterministic wobble, pressure that swells and thins, and tapered round ends.
 */

type Pt = { x: number; y: number };

function parse(d: string): Pt[][] {
  const tokens = d.match(/[MLCZ]|-?\d*\.?\d+/g) ?? [];
  const runs: Pt[][] = [];
  let run: Pt[] = [];
  let cur: Pt = { x: 0, y: 0 };
  let start: Pt = cur;
  let i = 0;
  const num = () => Number(tokens[i++]);
  const sampleCubic = (p0: Pt, p1: Pt, p2: Pt, p3: Pt) => {
    let len = 0;
    let prev = p0;
    for (let k = 1; k <= 16; k++) {
      const q = cubic(p0, p1, p2, p3, k / 16);
      len += Math.hypot(q.x - prev.x, q.y - prev.y);
      prev = q;
    }
    const n = Math.max(4, Math.ceil(len / 2.5));
    for (let k = 1; k <= n; k++) run.push(cubic(p0, p1, p2, p3, k / n));
  };
  const sampleLine = (a: Pt, b: Pt) => {
    const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2.5));
    for (let k = 1; k <= n; k++) run.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  };
  let cmd = "";
  while (i < tokens.length) {
    const t = tokens[i]!;
    if (/[MLCZ]/.test(t)) {
      cmd = t;
      i++;
      if (cmd === "Z") {
        sampleLine(cur, start);
        cur = start;
        continue;
      }
    }
    if (cmd === "M") {
      if (run.length > 1) runs.push(run);
      cur = { x: num(), y: num() };
      start = cur;
      run = [cur];
      cmd = "L";
    } else if (cmd === "L") {
      const p = { x: num(), y: num() };
      sampleLine(cur, p);
      cur = p;
    } else if (cmd === "C") {
      const p1 = { x: num(), y: num() };
      const p2 = { x: num(), y: num() };
      const p3 = { x: num(), y: num() };
      sampleCubic(cur, p1, p2, p3);
      cur = p3;
    } else {
      i++;
    }
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const e = t * t * t;
  return { x: a * p0.x + b * p1.x + c * p2.x + e * p3.x, y: a * p0.y + b * p1.y + c * p2.y + e * p3.y };
}

function rand(seed: number) {
  const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
}

const f = (n: number) => n.toFixed(1);

export function brushPath(
  d: string,
  { width = 7, seed = 1, wobble = 1.6, pressure = 0.38, taper = 0.14, nib = 0.74, nibAngle = 0.7 }: {
    width?: number;
    seed?: number;
    wobble?: number;
    /** Slow swelling and thinning along the stroke, as a fraction of width. */
    pressure?: number;
    taper?: number;
    /** Thick-thin contrast from stroke direction, like a slanted nib (0 = none). */
    nib?: number;
    /** Nib angle in radians; strokes across it come out thickest. */
    nibAngle?: number;
  } = {},
): string {
  const nx = Math.cos(nibAngle);
  const ny = Math.sin(nibAngle);
  const p = [0, 1, 2, 3, 4, 5].map((k) => rand(seed * 13 + k) * Math.PI * 2);
  const wob = (s: number) => Math.sin(s * 0.019 + p[0]!) * 0.65 + Math.sin(s * 0.053 + p[1]!) * 0.35;
  const press = (s: number) => Math.sin(s * 0.013 + p[2]!) * 0.6 + Math.sin(s * 0.041 + p[3]!) * 0.4;

  return parse(d)
    .map((pts) => {
      const s: number[] = [0];
      for (let k = 1; k < pts.length; k++) s.push(s[k - 1]! + Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.y - pts[k - 1]!.y));
      const L = s[s.length - 1]! || 1;
      const left: Pt[] = [];
      const right: Pt[] = [];
      const norms: Pt[] = [];
      const widths: number[] = [];
      const centres: Pt[] = [];
      for (let k = 0; k < pts.length; k++) {
        const a = pts[Math.max(0, k - 3)]!;
        const b = pts[Math.min(pts.length - 1, k + 3)]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const t = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
        const n = { x: -t.y, y: t.x };
        const u = s[k]! / L;
        const end = Math.min(u, 1 - u);
        const tip = Math.min(1, end / taper);
        const across = Math.abs(t.x * ny - t.y * nx);
        const direction = 1 - nib + nib * 1.45 * across;
        const w = width * direction * (1 + pressure * press(s[k]!)) * (0.32 + 0.68 * Math.sqrt(tip));
        const o = wobble * wob(s[k]!);
        const c = { x: pts[k]!.x + n.x * o, y: pts[k]!.y + n.y * o };
        centres.push(c);
        norms.push(n);
        widths.push(w);
        left.push({ x: c.x + (n.x * w) / 2, y: c.y + (n.y * w) / 2 });
        right.push({ x: c.x - (n.x * w) / 2, y: c.y - (n.y * w) / 2 });
      }
      const cap = (k: number, forward: boolean) => {
        const n = norms[k]!;
        const t = { x: n.y, y: -n.x };
        const r = widths[k]! / 2;
        const out: Pt[] = [];
        for (let j = 1; j < 6; j++) {
          const th = (j / 6) * Math.PI;
          const sx = forward ? 1 : -1;
          out.push({
            x: centres[k]!.x + sx * (n.x * Math.cos(th) + t.x * Math.sin(th)) * r,
            y: centres[k]!.y + sx * (n.y * Math.cos(th) + t.y * Math.sin(th)) * r,
          });
        }
        return out;
      };
      const last = pts.length - 1;
      const ring = [...left, ...cap(last, true), ...right.reverse(), ...cap(0, false)];
      return `M${ring.map((q) => `${f(q.x)} ${f(q.y)}`).join(" L")} Z`;
    })
    .join(" ");
}
