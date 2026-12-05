// src/features/budget/components/pc/Tegel.tsx — one key number on a PC page, and the small
// "up 3% on before" line that often goes under it.
import type { ReactNode } from "react";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { procent } from "../../lib/analyse";

export function Tegel({ label, waarde, onder, donker = false }: { label: string; waarde: string; onder: ReactNode; donker?: boolean }) {
  return (
    <div
      className={`rounded-2xl border px-4 py-4 ${donker ? "border-kb-ink bg-kb-ink text-white" : "border-kb-line bg-kb-surface"}`}
    >
      <p className={`text-[0.7rem] font-semibold uppercase tracking-[0.08em] ${donker ? "text-white/70" : "text-kb-ink2"}`}>{label}</p>
      <p className="mt-2 text-[1.65rem] font-semibold leading-none tracking-tight tabular-nums">{waarde}</p>
      <p className={`mt-2 text-xs ${donker ? "text-white/75" : "text-kb-ink2"}`}>{onder}</p>
    </div>
  );
}

/**
 * A change with its direction in an icon and in words, never in colour alone.
 * `meerIsGoed` for income and saving; spending going up is the warning.
 */
export function Trend({ f, meerIsGoed = false, achter }: { f: number | null; meerIsGoed?: boolean; achter?: string }) {
  if (f === null) return <span className="text-kb-ink3">nog niets om mee te vergelijken</span>;
  const gelijk = Math.abs(f) < 0.02;
  const goed = gelijk ? null : f > 0 === meerIsGoed;
  const Icoon = gelijk ? Minus : f > 0 ? TrendingUp : TrendingDown;
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`inline-flex items-center gap-0.5 font-medium ${goed === null ? "text-kb-ink2" : goed ? "text-kb-good-ink" : "text-kb-warn-ink"}`}>
        <Icoon className="h-3.5 w-3.5" aria-hidden="true" />
        {gelijk ? "gelijk" : procent(f)}
      </span>
      {achter && <span>{achter}</span>}
    </span>
  );
}
