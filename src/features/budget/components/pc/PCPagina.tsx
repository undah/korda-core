// src/features/budget/components/pc/PCPagina.tsx — the frame of a PC page under "Plannen" and
// "Inzicht": the overview's eyebrow + heading, its width, and the figure tiles under it.
import type { ReactNode } from "react";

export function PCPagina({
  boven,
  titel,
  sub,
  actie,
  children,
}: {
  /** The small uppercase line above the heading. */
  boven: string;
  titel: ReactNode;
  sub?: ReactNode;
  actie?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[90rem] px-8 pb-14 pt-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">{boven}</p>
          <h1 className="mt-0.5 text-[1.75rem] font-semibold leading-tight tracking-tight">{titel}</h1>
          {sub && <p className="mt-1 text-sm text-kb-ink2">{sub}</p>}
        </div>
        {actie && <div className="flex items-center gap-3">{actie}</div>}
      </header>
      {children}
    </div>
  );
}

/** A figure tile, as on the PC overview. `toon` is for status: always pass an icon in `onder` with it. */
export function PCTegel({
  label,
  waarde,
  onder,
  donker = false,
  toon,
}: {
  label: string;
  waarde: ReactNode;
  onder?: ReactNode;
  donker?: boolean;
  toon?: "warn" | "crit" | "goed";
}) {
  const vlak = donker
    ? "border-kb-ink bg-kb-ink text-white"
    : toon === "warn"
      ? "border-kb-warn/40 bg-kb-warn-soft text-kb-warn-ink"
      : toon === "crit"
        ? "border-kb-crit/30 bg-kb-crit-soft text-kb-crit-ink"
        : "border-kb-line bg-kb-surface";
  const zacht = donker ? "text-white/70" : toon === "warn" ? "text-kb-warn-ink/85" : toon === "crit" ? "text-kb-crit-ink/85" : "text-kb-ink2";
  return (
    <div className={`min-w-0 rounded-2xl border px-4 py-4 ${vlak}`}>
      <p className={`text-[0.7rem] font-semibold uppercase tracking-[0.08em] ${zacht}`}>{label}</p>
      <p className={`mt-2 truncate text-[1.5rem] font-semibold leading-none tracking-tight tabular-nums ${toon === "goed" ? "text-kb-good-ink" : ""}`}>
        {waarde}
      </p>
      {onder && <div className={`mt-2 text-xs ${zacht}`}>{onder}</div>}
    </div>
  );
}

/** Small heading inside a card. */
export function KaartKop({ titel, aside }: { titel: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="text-[0.95rem] font-semibold">{titel}</h2>
      {aside && <div className="text-xs text-kb-ink2">{aside}</div>}
    </div>
  );
}

/** Table cell styles shared by the PC tables. */
export const TH = "px-2.5 py-2.5 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-kb-ink2 whitespace-nowrap";
export const TD = "px-2.5 py-3 tabular-nums whitespace-nowrap";
