import { SITE } from "@/config/site";

/** The Burnboard mark: a flame (orange) with a hot core (yellow). Drawn on a 64 grid. */
export const FLAME = "M32 4c3 9 15 15 15 31a15 15 0 0 1-30 0c0-8 4-13 7-18 1 5 3 8 6 9-1-8 0-15 2-22z";
export const CORE = "M32 33c3 4 7 7 7 12a7 7 0 0 1-14 0c0-5 4-8 7-12z";

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(249,115,22,0.45))" } : undefined}>
      <path d={FLAME} fill="#F97316" />
      <path d={CORE} fill="#FDE047" />
    </svg>
  );
}

/** The brand name as a logo, in orange. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
