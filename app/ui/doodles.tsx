import type { ReactNode } from "react";

/*
 * Offset ink doodles: one forest-ink line plus a citron or lilac fill printed
 * slightly off the line. The offset lives in CSS (`--rn-doodle-offset`) and is
 * mirrored for right-to-left pages. Doodles are decorative and always hidden
 * from assistive technology; never use them for operational controls or QR codes.
 */

export type DoodleName = "bell" | "car" | "cup" | "bag" | "ticket" | "pin" | "sparkle";

type Props = { name: DoodleName; size?: number; className?: string; label?: string };

const line = { className: "rn-line", fill: "none" } as const;

const art: Record<DoodleName, { box: string; body: ReactNode }> = {
  bell: { box: "0 0 100 100", body: <>
    <path className="rn-fill citron" d="M16 64 C16 41 31 27 50 27 C69 27 84 41 84 64 Z" />
    <path {...line} d="M16 64 C16 41 31 27 50 27 C69 27 84 41 84 64" />
    <path className="rn-shine" d="M30 53 C31 46 35 41 41 38" />
    <path {...line} d="M44 27 C44 23 46 21 50 21 C54 21 56 23 56 27" />
    <circle {...line} cx="50" cy="16.5" r="4" />
    <path className="rn-line rn-base" d="M12 65 C30 62 70 62 88 65 C94 66 94 76 88 77 C70 79 30 79 12 77 C6 76 6 66 12 65 Z" />
    <path {...line} d="M72 13 L77 5" />
    <path {...line} d="M80 22 L90 17" />
  </> },
  car: { box: "0 0 120 100", body: <>
    <path className="rn-fill lilac" d="M18 35 C11 34 11 25 18 24 C19 16 29 14 33 20 C37 12 50 13 51 22 C58 22 60 32 54 35 Z" />
    <path {...line} className="rn-line thin" d="M18 35 C11 34 11 25 18 24 C19 16 29 14 33 20 C37 12 50 13 51 22" />
    <path className="rn-fill citron" d="M20 76 L20 61 C20 55 24 51 30 50 L39 38 C41 35 44 34 48 34 L76 34 C80 34 83 36 85 39 L94 50 C100 51 104 55 104 61 L104 76 Z" />
    <path {...line} d="M20 76 L20 61 C20 55 24 51 30 50 L39 38 C41 35 44 34 48 34 L76 34 C80 34 83 36 85 39 L94 50 C100 51 104 55 104 61 L104 76 Z" />
    <path className="rn-line rn-base thin" d="M45 40 L76 40 L84 50 L38 50 Z" />
    <path {...line} className="rn-line thin" d="M61 40 L61 50" />
    <circle className="rn-line rn-paper" cx="38" cy="78" r="10" />
    <circle className="rn-line rn-paper" cx="86" cy="78" r="10" />
    <circle className="rn-dot" cx="38" cy="78" r="3" />
    <circle className="rn-dot" cx="86" cy="78" r="3" />
    <circle {...line} className="rn-line thin" cx="104" cy="26" r="5" />
    <circle {...line} className="rn-line thin" cx="113" cy="40" r="3" />
  </> },
  cup: { box: "0 0 100 100", body: <>
    <path {...line} className="rn-line thin" d="M42 15 C38 11 46 8 42 3" />
    <path {...line} className="rn-line thin" d="M56 15 C52 11 60 8 56 3" />
    <path className="rn-line rn-base" d="M30 31 L36 89 C36 92 38 94 41 94 L59 94 C62 94 64 92 64 89 L70 31" />
    <path className="rn-fill citron" d="M33 46 L67 46 L65 72 L35 72 Z" />
    <path {...line} className="rn-line thin" d="M33 46 L67 46" />
    <path {...line} className="rn-line thin" d="M35 72 L65 72" />
    <ellipse {...line} className="rn-line thin" cx="50" cy="59" rx="5.5" ry="7.5" transform="rotate(25 50 59)" />
    <path className="rn-line rn-base" d="M27 28 C27 22 30 20 34 20 L66 20 C70 20 73 22 73 28 Z" />
    <path {...line} d="M23 30 L77 30" />
  </> },
  bag: { box: "0 0 100 100", body: <>
    <path className="rn-fill lilac" d="M22 40 L78 40 L82 90 L18 90 Z" />
    <path {...line} d="M22 40 L78 40 L82 90 L18 90 Z" />
    <path {...line} d="M36 40 C36 22 64 22 64 40" />
    <path {...line} className="rn-line thin" d="M45 58 C45 51 55 51 55 58" />
    <rect className="rn-line rn-citron thin" x="40" y="58" width="20" height="16" rx="3" />
    <path {...line} className="rn-line thin" d="M84 28 L89 22" />
    <path {...line} className="rn-line thin" d="M88 38 L96 36" />
  </> },
  ticket: { box: "0 0 100 100", body: <g transform="rotate(-7 50 50)">
    <path className="rn-fill lilac" d="M17 30 L87 30 L87 74 L80 70 L73 74 L66 70 L59 74 L52 70 L45 74 L38 70 L31 74 L24 70 L17 74 Z" />
    <path {...line} d="M17 30 L87 30 L87 74 L80 70 L73 74 L66 70 L59 74 L52 70 L45 74 L38 70 L31 74 L24 70 L17 74 Z" />
    <text className="rn-text" x="52" y="61" textAnchor="middle">A23</text>
  </g> },
  pin: { box: "0 0 100 100", body: <>
    <path className="rn-fill citron" d="M50 86 C50 86 23 58 23 39 C23 24 35 13 50 13 C65 13 77 24 77 39 C77 58 50 86 50 86 Z" />
    <path {...line} d="M50 86 C50 86 23 58 23 39 C23 24 35 13 50 13 C65 13 77 24 77 39 C77 58 50 86 50 86 Z" />
    <circle className="rn-line rn-base" cx="50" cy="39" r="10" />
    <path {...line} d="M34 94 C44 92 56 92 66 94" />
  </> },
  sparkle: { box: "0 0 100 100", body: <>
    <path className="rn-fill lilac" d="M50 14 C54 38 62 46 86 50 C62 54 54 62 50 86 C46 62 38 54 14 50 C38 46 46 38 50 14 Z" />
    <path {...line} d="M50 14 C54 38 62 46 86 50 C62 54 54 62 50 86 C46 62 38 54 14 50 C38 46 46 38 50 14 Z" />
    <path {...line} className="rn-line thin" d="M78 16 L82 10" />
    <path {...line} className="rn-line thin" d="M84 26 L92 24" />
  </> },
};

export default function Doodle({ name, size = 96, className = "", label }: Props) {
  const { box, body } = art[name];
  const [, , w, h] = box.split(" ").map(Number);
  return <svg className={`rn-doodle rn-doodle-${name} ${className}`.trim()} width={size * (w / h)} height={size} viewBox={box} fill="none" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>{body}</svg>;
}

/** The compact logo bell: heavier line, no knob ring or shine, readable at 24px. */
export function BellMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  return <svg className={`rn-bell-mark ${className}`.trim()} width={size} height={size} viewBox="0 0 100 100" fill="none" aria-hidden="true">
    <path className="rn-fill citron" d="M16 64 C16 41 31 27 50 27 C69 27 84 41 84 64 Z" />
    <path className="rn-line" d="M16 64 C16 41 31 27 50 27 C69 27 84 41 84 64" />
    <path className="rn-line" d="M44 27 C44 22 46 19 50 19 C54 19 56 22 56 27" />
    <path className="rn-line rn-base" d="M11 66 C30 63 70 63 89 66 C95 67 95 77 89 78 C70 80 30 80 11 78 C5 77 5 67 11 66 Z" />
    <path className="rn-line" d="M74 12 L79 4" />
  </svg>;
}

/** Hand-drawn citron swash behind one headline phrase. */
export function Swash({ children }: { children: ReactNode }) {
  return <em className="rn-swash">{children}<svg viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden="true"><path d="M4 22 C70 10 240 6 394 14 C399 22 396 32 388 34 C250 38 80 40 10 36 C2 34 0 26 4 22 Z" /></svg></em>;
}
