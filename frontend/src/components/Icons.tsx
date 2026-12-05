// Pictograms drawn to match the Figma screens. All take a size and colour.
type P = { size?: number; color?: string; accent?: string };

export const Pill = ({ size = 32, color = "#111", accent = "#E8920C" }: P) => (
  <svg width={size} height={size} viewBox="-20 -20 40 40" aria-hidden>
    <g transform="rotate(-40)">
      <rect x="-18" y="-9" width="36" height="18" rx="9" fill="#fff" />
      <path d="M0 -9 H9 A9 9 0 0 1 9 9 H0 Z" fill={accent} />
      <rect x="-18" y="-9" width="36" height="18" rx="9" fill="none" stroke={color} strokeWidth="2.4" />
      <line x1="0" y1="-9" x2="0" y2="9" stroke={color} strokeWidth="2" />
    </g>
  </svg>
);

export const Moon = ({ size = 28, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden>
    <path d="M12 3 a11 11 0 1 0 13 13 a9 9 0 0 1 -13 -13 Z" fill={color} />
  </svg>
);

const rays = (cx: number, cy: number, r1: number, r2: number, angles: number[], color: string) =>
  angles.map((a) => {
    const t = (a * Math.PI) / 180;
    return (
      <line key={a} x1={cx + Math.cos(t) * r1} y1={cy + Math.sin(t) * r1} x2={cx + Math.cos(t) * r2}
        y2={cy + Math.sin(t) * r2} stroke={color} strokeWidth="2.6" strokeLinecap="round" />
    );
  });

export const Sun = ({ size = 28, color = "#E8920C" }: P) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
    <circle cx="16" cy="16" r="6.5" fill={color} />
    {rays(16, 16, 10.5, 14.5, [0, 45, 90, 135, 180, 225, 270, 315], color)}
  </svg>
);

export const Sunrise = ({ size = 28, color = "#E8920C" }: P) => (
  <svg width={size} height={size} viewBox="0 0 36 32" aria-hidden>
    <path d="M9 22 a9 9 0 0 1 18 0 Z" fill={color} />
    <line x1="3" y1="22" x2="33" y2="22" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
    {rays(18, 22, 13, 18, [-90, -45, -135], color)}
  </svg>
);

export const Sunset = ({ size = 28, color = "#E8920C" }: P) => (
  <svg width={size} height={size} viewBox="0 0 36 32" aria-hidden>
    <path d="M9 18 a9 9 0 0 1 18 0 Z" fill={color} />
    <line x1="3" y1="18" x2="33" y2="18" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
    <line x1="10" y1="25" x2="26" y2="25" stroke={color} strokeWidth="2.6" strokeLinecap="round" opacity="0.6" />
  </svg>
);

export const Glass = ({ size = 28, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="-14 -16 28 32" aria-hidden>
    <path d="M-10 0 H10 L8 14 H-8 Z" fill="#BFDDF7" />
    <path d="M-11 -14 H11 L9 14 H-9 Z" fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
  </svg>
);

export const Food = ({ size = 28, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round">
    <path d="M4 18 h24 a12 9 0 0 1 -24 0 z" />
    <path d="M10 13 q2 -3 0 -6 M16 13 q2 -3 0 -6 M22 13 q2 -3 0 -6" />
  </svg>
);

export const Phone = ({ size = 22, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <path d="M5 3 q-2 0 -2 2 q0 16 16 16 q2 0 2 -2 v-3 l-4.5 -2 l-2 2.2 q-4.8 -1.8 -6.7 -6.7 l2.2 -2 L8 3 z"
      fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" />
  </svg>
);

export const Speaker = ({ size = 22, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <polygon points="3,9 8,9 14,4 14,20 8,15 3,15" fill={color} />
    <path d="M17.5 8.5 Q20.5 12 17.5 15.5" stroke={color} strokeWidth="2.2" fill="none" strokeLinecap="round" />
  </svg>
);

export const Mic = ({ size = 22, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <rect x="8" y="2" width="8" height="13" rx="4" fill={color} />
    <path d="M5 11 a7 7 0 0 0 14 0" stroke={color} strokeWidth="2.2" fill="none" strokeLinecap="round" />
    <path d="M12 18 V22" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export const Camera = ({ size = 26, color = "#fff" }: P) => (
  <svg width={size} height={size} viewBox="0 0 30 28" aria-hidden>
    <rect x="2" y="6" width="26" height="19" rx="5" fill="none" stroke={color} strokeWidth="2.4" />
    <circle cx="15" cy="15.5" r="5" fill="none" stroke={color} strokeWidth="2.4" />
    <rect x="10" y="2" width="10" height="5" rx="2" fill={color} />
  </svg>
);

export const Bolt = ({ size = 24, color = "#E8920C" }: P) => (
  <svg width={size} height={size} viewBox="-12 -13 24 26" aria-hidden>
    <path d="M3 -12 L-8 3 H-1 L-3 12 L8 -4 H1 Z" fill={color} />
  </svg>
);

export const Check = ({ size = 24, color = "#22A06B", tick = "#fff" }: P & { tick?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <circle cx="12" cy="12" r="12" fill={color} />
    <path d="M6.8 12.2 l3.4 3.4 l7 -7.6" stroke={tick} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Chevron = ({ size = 20, color = "#55555B" }: P) => (
  <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden>
    <path d="M7 3 L14 10 L7 17" stroke={color} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Back = ({ size = 22, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="0 0 22 22" aria-hidden>
    <path d="M18 11 H4 M10 4 L3 11 L10 18" stroke={color} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Bell = ({ size = 24, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round">
    <path d="M4 17 l2 -3 v-5 a6 6 0 0 1 12 0 v5 l2 3 z" />
    <path d="M10 20 a2 2 0 0 0 4 0" strokeLinecap="round" />
  </svg>
);

export const Star = ({ size = 18, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden>
    <path d="M10 1.5 l2.6 5.4 l5.9 .8 l-4.3 4.1 l1.1 5.9 L10 14.9 l-5.3 2.8 l1.1 -5.9 L1.5 7.7 l5.9 -.8 z" fill={color} />
  </svg>
);

export const Chat = ({ size = 28, color = "#fff" }: P) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
    <path d="M5 5 h22 a4 4 0 0 1 4 4 v11 a4 4 0 0 1 -4 4 h-11 l-7 6 v-6 h-4 a4 4 0 0 1 -4 -4 v-11 a4 4 0 0 1 4 -4 z"
      fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
    <circle cx="10" cy="14.5" r="1.8" fill={color} /><circle cx="16" cy="14.5" r="1.8" fill={color} /><circle cx="22" cy="14.5" r="1.8" fill={color} />
  </svg>
);

export const Keyboard = ({ size = 26, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="0 0 30 22" aria-hidden>
    <rect x="1.5" y="2" width="27" height="18" rx="4" fill="none" stroke={color} strokeWidth="2.2" />
    {[8, 15, 22].map((x) => (
      <g key={x}><circle cx={x} cy="8.5" r="1.6" fill={color} /><circle cx={x} cy="14" r="1.6" fill={color} /></g>
    ))}
  </svg>
);

export const Dots = ({ size = 26, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="0 0 26 8" aria-hidden>
    <circle cx="4" cy="4" r="3" fill={color} /><circle cx="13" cy="4" r="3" fill={color} /><circle cx="22" cy="4" r="3" fill={color} />
  </svg>
);

export const HomeIcon = ({ size = 26, color = "#111", filled = false }: P & { filled?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden>
    <path d="M2 12 l11 -10 l11 10 v12 h-7 v-8 h-8 v8 h-7 z" fill={filled ? color : "none"} stroke={color} strokeWidth="2.2" strokeLinejoin="round" />
  </svg>
);

export const Clock = ({ size = 18, color = "#8A8A8F" }: P) => (
  <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round">
    <circle cx="9" cy="9" r="7.5" /><path d="M9 5 v4 l3 2" />
  </svg>
);

export const Gift = ({ size = 24, color = "#111" }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round">
    <rect x="3" y="9" width="18" height="12" rx="2" /><path d="M2 9 h20 M12 9 v12" />
    <path d="M12 9 C 8 9 6 4 9 4 C 11 4 12 9 12 9 C 12 9 13 4 15 4 C 18 4 16 9 12 9" />
  </svg>
);

export const Mark = ({ char, size = 48, bg = "#FDE9BE", fg = "#8A4F00" }: { char: string; size?: number; bg?: string; fg?: string }) => (
  <span className="mark" style={{ width: size, height: size, background: bg, color: fg, fontSize: size * 0.55 }}>{char}</span>
);

export function OptionIcon({ name, size = 28 }: { name?: string; size?: number }) {
  switch (name) {
    case "sunrise": return <Sunrise size={size} />;
    case "sun": return <Sun size={size} />;
    case "sunset": return <Sunset size={size} />;
    case "moon": return <Moon size={size} />;
    case "bolt": return <Bolt size={size} />;
    case "pill": return <Pill size={size + 4} />;
    case "food": return <Food size={size} />;
    case "glass": return <Glass size={size} />;
    case "clock": return <Clock size={size} color="#111" />;
    case "camera": return <Camera size={size} color="#111" />;
    case "check": return <Check size={size - 4} color="#111" />;
    case "question": return <Mark char="?" size={size + 4} bg="#ECECEF" fg="#55555B" />;
    default: return <Mark char="?" size={size + 4} bg="#ECECEF" fg="#55555B" />;
  }
}

export function SlotIcon({ slot, size = 26, color }: { slot: string; size?: number; color?: string }) {
  if (slot === "morning") return <Sunrise size={size} color={color} />;
  if (slot === "noon") return <Sun size={size} color={color} />;
  if (slot === "evening") return <Sunset size={size} color={color} />;
  return <Moon size={size} color={color ?? "#111"} />;
}

export const Cross = ({ size = 24, color = "#D92D20", tick = "#fff" }: P & { tick?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <circle cx="12" cy="12" r="12" fill={color} />
    <path d="M8 8 L16 16 M16 8 L8 16" stroke={tick} strokeWidth="2.6" strokeLinecap="round" />
  </svg>
);

export const Globe = ({ size = 24, color = "currentColor" }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
  </svg>
);
