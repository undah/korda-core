// src/features/budget/components/pc/VerloopGrafiek.tsx — this month's spending added up day by
// day, against the usual month, the budget, and where it's heading. Hover for a day's numbers.
import { useId, useState, type PointerEvent } from "react";
import { korteDatum } from "../../lib/budget";
import type { BudgetMonth } from "../../types";
import { useBedragen } from "../Bedrag";

const B = 720;
const H = 250;
const M = { l: 52, r: 18, t: 18, b: 30 };

/** A round top for the axis: 1, 2, 2.5 or 5 times a power of ten. */
function mooiMax(v: number) {
  if (v <= 0) return 100;
  const macht = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].map((f) => f * macht).find((x) => x >= v) ?? 10 * macht);
}

export function VerloopGrafiek({
  maand,
  dezeMaand,
  totDag,
  gemiddeld,
  limiet,
  prognose,
}: {
  maand: BudgetMonth;
  /** Running total per day for the whole month. */
  dezeMaand: number[];
  /** Today, in a month that's still running; null shows the whole month. */
  totDag: number | null;
  /** The usual running total per day (31 long), or empty. */
  gemiddeld: number[];
  limiet: number;
  /** Expected total at month end, in a running month. */
  prognose: number | null;
}) {
  const { euroRond, verborgen } = useBedragen();
  const [hover, setHover] = useState<number | null>(null);
  const verloopId = useId();
  const dagen = dezeMaand.length;
  const laatste = totDag ?? dagen;
  const gem = gemiddeld.slice(0, dagen);
  const top = mooiMax(Math.max(limiet, prognose ?? 0, ...dezeMaand.slice(0, laatste), ...gem) * 1.05);

  const x = (dag: number) => M.l + ((dag - 1) / Math.max(1, dagen - 1)) * (B - M.l - M.r);
  const y = (v: number) => M.t + (1 - Math.max(0, v) / top) * (H - M.t - M.b);
  const lijn = (waarden: number[]) => waarden.map((v, i) => `${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  const nu = dezeMaand.slice(0, laatste);
  const nuWaarde = nu[nu.length - 1] ?? 0;
  const stappen = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  const assen = [1, 8, 15, 22, dagen];

  const beweeg = (e: PointerEvent<SVGSVGElement>) => {
    const vak = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - vak.left) / vak.width) * B;
    const dag = Math.round(((px - M.l) / (B - M.l - M.r)) * (dagen - 1)) + 1;
    setHover(Math.min(dagen, Math.max(1, dag)));
  };

  const gemOpLaatste = gem.length ? gem[laatste - 1] : null;
  const samenvatting =
    `Uitgaven opgeteld: ${euroRond(nuWaarde)} ${totDag ? "tot vandaag" : "deze maand"}` +
    (gemOpLaatste !== null ? `, normaal ${euroRond(gemOpLaatste)} op die dag` : "") +
    (prognose !== null ? `, verwacht ${euroRond(prognose)} aan het eind van de maand` : "") +
    `, budget ${euroRond(limiet)}.`;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${B} ${H}`}
        className="h-auto w-full touch-none select-none"
        role="img"
        aria-label={samenvatting}
        onPointerMove={beweeg}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={verloopId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#3d3bd4" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#3d3bd4" stopOpacity="0" />
          </linearGradient>
        </defs>
        {stappen.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={B - M.r} y1={y(v)} y2={y(v)} stroke="#ecebe5" />
            {!verborgen && (
              <text x={M.l - 8} y={y(v) + 3.5} fontSize="10.5" fill="#7c7e85" textAnchor="end">
                {v >= 1000 ? `${(v / 1000).toLocaleString("nl-NL", { maximumFractionDigits: 1 })}k` : Math.round(v)}
              </text>
            )}
          </g>
        ))}
        {assen.map((d) => (
          <text key={d} x={x(d)} y={H - 8} fontSize="10.5" fill="#7c7e85" textAnchor="middle">
            {d}
          </text>
        ))}

        {limiet > 0 && (
          <g>
            <line x1={M.l} x2={B - M.r} y1={y(limiet)} y2={y(limiet)} stroke="#55575e" strokeWidth="1.25" strokeDasharray="2 4" />
            <text x={M.l + 6} y={y(limiet) - 6} fontSize="10.5" fill="#55575e">
              budget {euroRond(limiet)}
            </text>
          </g>
        )}

        {gem.length > 0 && <polyline points={lijn(gem)} fill="none" stroke="#a9aab0" strokeWidth="2" strokeLinejoin="round" />}

        {nu.length > 0 && (
          <>
            <polygon
              points={`${x(1)},${y(0)} ${lijn(nu)} ${x(laatste)},${y(0)}`}
              fill={`url(#${verloopId})`}
            />
            <polyline points={lijn(nu)} fill="none" stroke="#3d3bd4" strokeWidth="2.5" strokeLinejoin="round" />
          </>
        )}

        {totDag && prognose !== null && totDag < dagen && (
          <g>
            <line
              x1={x(totDag)}
              y1={y(nuWaarde)}
              x2={x(dagen)}
              y2={y(prognose)}
              stroke="#3d3bd4"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
            <circle cx={x(dagen)} cy={y(prognose)} r="3.5" fill="#fdfdfb" stroke="#3d3bd4" strokeWidth="2" />
          </g>
        )}

        {totDag && (
          <g>
            <line x1={x(totDag)} x2={x(totDag)} y1={M.t} y2={H - M.b} stroke="#17181c" strokeOpacity="0.18" />
            <circle cx={x(totDag)} cy={y(nuWaarde)} r="4.5" fill="#3d3bd4" stroke="#fdfdfb" strokeWidth="2" />
          </g>
        )}

        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={M.t} y2={H - M.b} stroke="#17181c" strokeOpacity="0.35" strokeDasharray="3 3" />
        )}
      </svg>

      {hover !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-48 rounded-xl border border-kb-line bg-kb-surface px-3 py-2 text-xs shadow-[0_8px_24px_-12px_rgba(23,24,28,0.35)]"
          style={{
            left: `${(x(hover) / B) * 100}%`,
            transform: hover > dagen / 2 ? "translateX(calc(-100% - 10px))" : "translateX(10px)",
          }}
        >
          <p className="font-semibold">{korteDatum(maand, hover)}</p>
          {hover <= laatste ? (
            <p className="mt-1 flex justify-between gap-2">
              <span className="text-kb-ink2">Deze maand</span>
              <span className="font-medium tabular-nums">{euroRond(dezeMaand[hover - 1])}</span>
            </p>
          ) : (
            <p className="mt-1 text-kb-ink2">Nog niet zo ver</p>
          )}
          {gem.length > 0 && (
            <p className="flex justify-between gap-2">
              <span className="text-kb-ink2">Normaal</span>
              <span className="tabular-nums">{euroRond(gem[hover - 1])}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** The key under the chart, in the chart's own marks. */
export function VerloopLegenda({ metGemiddeld, metPrognose }: { metGemiddeld: boolean; metPrognose: boolean }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-kb-ink2">
      <span className="flex items-center gap-1.5">
        <span className="h-[3px] w-4 rounded bg-kb-accent" aria-hidden="true" /> Deze maand
      </span>
      {metPrognose && (
        <span className="flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-kb-accent" aria-hidden="true" /> Verwacht
        </span>
      )}
      {metGemiddeld && (
        <span className="flex items-center gap-1.5">
          <span className="h-[3px] w-4 rounded bg-[#a9aab0]" aria-hidden="true" /> Normaal
        </span>
      )}
      <span className="flex items-center gap-1.5">
        <span className="w-4 border-t-2 border-dotted border-kb-ink2" aria-hidden="true" /> Budget
      </span>
    </p>
  );
}
