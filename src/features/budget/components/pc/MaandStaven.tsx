// src/features/budget/components/pc/MaandStaven.tsx — months side by side: one or two bars per
// month, optionally a line through them and a dashed level to hold them against. Hover (or
// focus) a month for its numbers. Used by Analyse and by the overview's quarter and year.
import { useState, type PointerEvent } from "react";
import { korteMaand, maandNaam } from "../../lib/budget";
import type { BudgetMonth } from "../../types";
import { useBedragen } from "../Bedrag";

const B = 900;
const H = 260;
const M = { l: 52, r: 14, t: 16, b: 30 };

export type Staaf = {
  naam: string;
  kleur: string;
  waarden: number[];
  /** Still expected on top of the bar (a running month), drawn hollow. */
  verwacht?: number[];
};

function mooiStap(v: number) {
  if (v <= 0) return 25;
  const macht = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((f) => f * macht).find((x) => x >= v) ?? 10 * macht;
}

const kort = (v: number) =>
  Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("nl-NL", { maximumFractionDigits: 1 })}k` : String(Math.round(v));

export function MaandStaven({
  maanden,
  staven,
  lijn,
  ervoor,
  grens,
  label,
}: {
  maanden: BudgetMonth[];
  staven: Staaf[];
  lijn?: { naam: string; kleur: string; waarden: number[] };
  /** The same position in the period before, as a grey tick over the last bar. */
  ervoor?: { naam: string; waarden: number[] } | null;
  grens?: { naam: string; waarde: number } | null;
  /** What the chart says, for screen readers. */
  label: string;
}) {
  const { euroRond, verborgen } = useBedragen();
  const [hover, setHover] = useState<number | null>(null);
  const n = maanden.length;
  if (n === 0) return null;

  const alle = [
    ...staven.flatMap((s) => s.waarden.map((v, i) => v + (s.verwacht?.[i] ?? 0))),
    ...(lijn?.waarden ?? []),
    ...(ervoor?.waarden ?? []),
    grens?.waarde ?? 0,
    0,
  ];
  const stap = mooiStap((Math.max(...alle) * 1.05) / 4);
  const top = Math.max(stap, Math.ceil((Math.max(...alle) * 1.02) / stap) * stap);
  const bodem = -Math.ceil(-Math.min(...alle) / stap) * stap;
  const ticks: number[] = [];
  for (let v = bodem; v <= top + 1e-6; v += stap) ticks.push(v);

  const vak = (B - M.l - M.r) / n;
  const sw = Math.min(26, (vak * 0.72) / staven.length);
  const midden = (i: number) => M.l + vak * (i + 0.5);
  const y = (v: number) => M.t + ((top - v) / (top - bodem)) * (H - M.t - M.b);
  const staafX = (i: number, j: number) => midden(i) - (sw * staven.length + 3 * (staven.length - 1)) / 2 + j * (sw + 3);

  const beweeg = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * B;
    setHover(Math.min(n - 1, Math.max(0, Math.floor((px - M.l) / vak))));
  };

  const h = hover;
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${B} ${H}`}
        className="h-auto w-full touch-none select-none"
        role="img"
        aria-label={label}
        onPointerMove={beweeg}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={B - M.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#d3d2cb" : "#ecebe5"} />
            {!verborgen && (
              <text x={M.l - 8} y={y(v) + 3.5} fontSize="10.5" fill="#7c7e85" textAnchor="end">
                {kort(v)}
              </text>
            )}
          </g>
        ))}

        {h !== null && <rect x={M.l + vak * h} y={M.t} width={vak} height={H - M.t - M.b} fill="#ecebe5" opacity="0.6" />}

        {maanden.map((m, i) => (
          <g key={`${m.year}-${m.month}`}>
            {staven.map((s, j) => {
              const v = Math.max(0, s.waarden[i] ?? 0);
              const extra = Math.max(0, s.verwacht?.[i] ?? 0);
              return (
                <g key={s.naam}>
                  <rect x={staafX(i, j)} y={y(v)} width={sw} height={Math.max(0, y(0) - y(v))} rx="3" fill={s.kleur} />
                  {extra > 0 && (
                    <rect
                      x={staafX(i, j) + 0.75}
                      y={y(v + extra)}
                      width={sw - 1.5}
                      height={Math.max(0, y(v) - y(v + extra))}
                      rx="3"
                      fill="#fdfdfb"
                      stroke={s.kleur}
                      strokeWidth="1.5"
                      strokeDasharray="3 2"
                    />
                  )}
                </g>
              );
            })}
            {ervoor && ervoor.waarden[i] > 0 && (
              <line
                x1={staafX(i, staven.length - 1) - 3}
                x2={staafX(i, staven.length - 1) + sw + 3}
                y1={y(ervoor.waarden[i])}
                y2={y(ervoor.waarden[i])}
                stroke="#7c7e85"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            )}
            <text x={midden(i)} y={H - 9} fontSize="10.5" fill={h === i ? "#17181c" : "#7c7e85"} textAnchor="middle">
              {korteMaand(m)}
              {(i === 0 || m.month === 1) && n > 4 ? ` '${String(m.year).slice(2)}` : ""}
            </text>
          </g>
        ))}

        {grens && grens.waarde > 0 && (
          <g>
            <line x1={M.l} x2={B - M.r} y1={y(grens.waarde)} y2={y(grens.waarde)} stroke="#55575e" strokeWidth="1.25" strokeDasharray="2 4" />
            <text x={B - M.r - 4} y={y(grens.waarde) - 6} fontSize="10.5" fill="#55575e" textAnchor="end">
              {grens.naam} {euroRond(grens.waarde)}
            </text>
          </g>
        )}

        {lijn && (
          <g>
            <polyline
              points={lijn.waarden.map((v, i) => `${midden(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}
              fill="none"
              stroke={lijn.kleur}
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {lijn.waarden.map((v, i) => (
              <circle key={i} cx={midden(i)} cy={y(v)} r={h === i ? 4.5 : 3.5} fill={lijn.kleur} stroke="#fdfdfb" strokeWidth="1.5" />
            ))}
          </g>
        )}
      </svg>

      {h !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-52 rounded-xl border border-kb-line bg-kb-surface px-3 py-2 text-xs shadow-[0_8px_24px_-12px_rgba(23,24,28,0.35)]"
          style={{
            left: `${((h >= n / 2 ? M.l + vak * h - 6 : M.l + vak * (h + 1) + 6) / B) * 100}%`,
            transform: h >= n / 2 ? "translateX(-100%)" : undefined,
          }}
        >
          <p className="font-semibold capitalize">{maandNaam(maanden[h])}</p>
          {staven.map((s) => (
            <div key={s.naam}>
              <p className="mt-1 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-kb-ink2">
                  <span className="h-2 w-2 rounded-sm" style={{ background: s.kleur }} aria-hidden="true" />
                  {s.naam}
                </span>
                <span className="font-medium tabular-nums">{euroRond(s.waarden[h] ?? 0)}</span>
              </p>
              {(s.verwacht?.[h] ?? 0) > 0 && (
                <p className="flex justify-between gap-2 pl-3.5">
                  <span className="text-kb-ink2">verwacht totaal</span>
                  <span className="tabular-nums">{euroRond((s.waarden[h] ?? 0) + (s.verwacht?.[h] ?? 0))}</span>
                </p>
              )}
            </div>
          ))}
          {lijn && (
            <p className="mt-1 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-kb-ink2">
                <span className="h-[3px] w-2.5 rounded" style={{ background: lijn.kleur }} aria-hidden="true" />
                {lijn.naam}
              </span>
              <span className={`font-medium tabular-nums ${lijn.waarden[h] < 0 ? "text-kb-crit-ink" : ""}`}>
                {lijn.waarden[h] < 0 && !verborgen ? "−" : ""}
                {euroRond(Math.abs(lijn.waarden[h]))}
              </span>
            </p>
          )}
          {ervoor && (
            <p className="mt-1 flex justify-between gap-2 border-t border-kb-sunk pt-1">
              <span className="text-kb-ink2">{ervoor.naam}</span>
              <span className="tabular-nums">{ervoor.waarden[h] > 0 ? euroRond(ervoor.waarden[h]) : "—"}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** The key: a square per bar, a stroke for the line, a dash for the level. */
export function StavenLegenda({
  staven,
  lijn,
  ervoor,
  grens,
}: {
  staven: Array<{ naam: string; kleur: string; verwacht?: boolean }>;
  lijn?: { naam: string; kleur: string };
  ervoor?: string | null;
  grens?: string | null;
}) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-kb-ink2">
      {staven.map((s) => (
        <span key={s.naam} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.kleur }} aria-hidden="true" /> {s.naam}
        </span>
      ))}
      {staven.some((s) => s.verwacht) && (
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border-[1.5px] border-dashed border-kb-accent" aria-hidden="true" /> Nog verwacht
        </span>
      )}
      {lijn && (
        <span className="flex items-center gap-1.5">
          <span className="h-[3px] w-4 rounded" style={{ background: lijn.kleur }} aria-hidden="true" /> {lijn.naam}
        </span>
      )}
      {ervoor && (
        <span className="flex items-center gap-1.5">
          <span className="h-[3px] w-3 rounded bg-kb-ink3" aria-hidden="true" /> {ervoor}
        </span>
      )}
      {grens && (
        <span className="flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dotted border-kb-ink2" aria-hidden="true" /> {grens}
        </span>
      )}
    </p>
  );
}
