import type { CSSProperties } from "react";
import { brushPath } from "./inkBrush";

/* Drawn on a 1000-unit grid, then scaled onto the sheet. */
const HAND =
  "M236 452 C234 436 234 422 236 410 C222 370 205 320 198 262 C194 236 212 222 226 232 C234 260 240 290 244 312 C238 260 228 210 232 186 C236 168 256 170 258 190 C262 222 262 260 262 290 C258 230 254 180 258 160 C262 144 286 146 290 166 C296 200 294 250 292 290 C296 240 300 200 304 180 C308 164 326 166 326 186 C326 220 322 260 324 300 C336 284 352 266 366 260 C384 254 396 270 388 286 C370 320 356 360 352 410 C351 424 351 438 352 452";
const ARM_OUTER =
  "M396 878 C374 900 338 912 298 908 C260 904 238 878 236 836 C232 760 246 700 240 640 C234 540 242 470 236 410";
const ARM_INNER_REST = "C346 470 360 540 372 600 C386 660 384 720 390 780 C394 820 396 850 396 878";
const ARM_INNER = `M352 410 ${ARM_INNER_REST}`;
const ARM_FILL = `${ARM_OUTER} L352 410 ${ARM_INNER_REST} Z`;
const CHEST = "M396 878 C400 930 396 990 402 1040";

/**
 * Curly hair like the reference: the outline runs over the crown and twice curls back
 * over itself (a small loop at the front, another on top), then puffs down behind the ear.
 */
const HAIR =
  "M492 254 C470 232 476 198 504 192 C528 188 536 212 522 222 C508 232 494 216 506 200 C514 160 556 130 594 140 C626 150 634 186 618 206 C606 222 588 212 594 198 C600 186 624 186 640 200 C672 196 698 224 690 254 C714 270 724 312 702 334 C710 364 692 394 664 398";
/** Lower edge of the hair across the forehead, running into the top of the ear. */
const HAIRLINE = "M514 246 C548 268 590 286 624 302 C638 310 646 318 648 324";
/** Face oval from under the hair round the chin to the ear. */
const FACE = "M492 254 C468 296 464 360 486 406 C506 450 556 468 598 448 C622 436 638 404 642 368";
/** Small ear: a C with a little inner curl. */
const EAR = "M648 322 C670 314 682 336 672 354 C662 370 644 368 640 354 C637 344 648 338 656 345";
const HEAD_FILL = `${HAIR} L642 368 C638 404 622 436 598 448 C556 468 506 450 486 406 C464 360 468 296 492 254 Z`;

const SHOULDER = "M378 630 C416 560 494 500 568 492 C624 486 664 522 680 576";
const BACK_REST = "C720 440 760 530 774 640 C776 760 792 860 786 1040";
const BACK = `M664 398 ${BACK_REST}`;
const BODY_FILL = `M378 630 C416 560 494 500 568 492 C600 470 640 430 664 398 ${BACK_REST} L402 1040 C396 990 400 930 396 878 C394 820 388 720 378 630 Z`;

const PAPER = "#fbf9f3";
/** Grid units → sheet units. */
const SCALE = 0.44;

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/**
 * One pen line: a filled ink outline with wobble, pressure and tapered ends. `w` is in sheet pixels;
 * `at` is when it blooms in, in ms.
 */
function Line({ d, w = 3.6, seed, at }: { d: string; w?: number; seed: number; at?: number }) {
  return (
    <path
      d={brushPath(d, { width: w / SCALE, seed })}
      fill="var(--doodle-ink)"
      className={at === undefined ? undefined : "doodle-bloom"}
      style={at === undefined ? undefined : delay(at)}
    />
  );
}

function Fill({ d, at }: { d: string; at: number }) {
  return <path d={d} fill={PAPER} className="doodle-fill" style={delay(at)} />;
}

/** Lined notebook sheet with a pen portrait that eases in and waves hello. */
export function AuthDoodle({ className = "" }: { className?: string }) {
  return (
    <figure className={`relative mx-auto w-full max-w-[26rem] ${className}`}>
      <div
        className="doodle-sheet paper-ruled relative aspect-[4/5] overflow-hidden rounded-[10px] border border-line/80 shadow-[0_40px_80px_-52px_rgba(28,26,23,0.55),0_1px_3px_rgba(28,26,23,0.06)]"
        style={{ "--rule": "1.75rem", "--doodle-ink": "#1f2330" } as CSSProperties}
      >
        <svg
          viewBox="0 0 400 500"
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label="A drawing of a smiling person waving hello"
        >
          <defs>
            <linearGradient id="doodle-melt-g" gradientUnits="userSpaceOnUse" x1="0" y1="300" x2="0" y2="462">
              <stop offset="0" stopColor="#fff" />
              <stop offset="0.55" stopColor="#fff" stopOpacity="0.72" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id="doodle-melt" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="500">
              <rect width="400" height="500" fill="url(#doodle-melt-g)" />
            </mask>
          </defs>
          <g mask="url(#doodle-melt)">
            <g transform={`translate(-2 10) scale(${SCALE})`}>
              <g>
                <Fill d={BODY_FILL} at={560} />
                <Fill d={ARM_FILL} at={300} />
                <Fill d={HEAD_FILL} at={520} />

                <Line seed={1} d={BACK} w={3.8} at={960} />
                <Line seed={2} d={SHOULDER} at={640} />
                <Line seed={3} d="M606 686 C578 732 528 792 432 846" w={3.6} at={580} />
                <Line seed={4} d={ARM_OUTER} w={3.8} at={340} />
                <Line seed={5} d={ARM_INNER} at={420} />
                <Line seed={17} d={CHEST} w={3.4} at={500} />

                <Line seed={6} d={FACE} at={600} />
                <Line seed={7} d={HAIR} w={3.8} at={780} />
                <Line seed={18} d={EAR} w={3.2} at={900} />
                <Line seed={8} d={HAIRLINE} w={3.2} at={830} />

                <g className="doodle-eyes">
                  <ellipse cx="506" cy="322" rx="7.5" ry="9" transform="rotate(-8 506 322)" fill="var(--doodle-ink)" className="doodle-bloom" style={delay(680)} />
                  <ellipse cx="566" cy="348" rx="7.5" ry="9" transform="rotate(6 566 348)" fill="var(--doodle-ink)" className="doodle-bloom" style={delay(740)} />
                </g>
                <Line seed={12} d="M546 292 C537 312 523 332 507 348 C515 353 525 355 533 352" w={3} at={710} />
                <Line seed={13} d="M496 380 C512 410 562 420 594 372" w={3.6} at={760} />

                <g className="doodle-hand">
                  <Fill d={`${HAND} Z`} at={220} />
                  <Line seed={14} d={HAND} at={240} />
                </g>
              </g>

              <g className="doodle-marks">
                <Line seed={15} d="M168 196 C148 218 146 256 160 280" w={3} />
                <Line seed={16} d="M136 172 C110 206 108 264 130 298" w={3} />
              </g>
            </g>
          </g>
        </svg>
        <div className="ink-spark" aria-hidden />
        <div className="ink-sweep" aria-hidden />
      </div>
    </figure>
  );
}
