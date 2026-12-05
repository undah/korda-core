// src/pages/budget/pc/BudgetDoelenPC.tsx — savings goals on a PC: every goal with how it grew,
// whether it's on schedule, and the buffer and wish list beside each other.
import { useMemo, useState, type PointerEvent } from "react";
import { useOutletContext } from "react-router-dom";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Minus,
  PauseCircle,
  Pencil,
  PiggyBank,
  Plus,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useBedragen } from "@/features/budget/components/Bedrag";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { PCPagina, PCTegel } from "@/features/budget/components/pc/PCPagina";
import { asLabel, mooiMax } from "@/features/budget/lib/grafiek";
import { Kaart, Knop, Sectie } from "@/features/budget/components/ui";
import { usePotjes } from "@/features/budget/hooks/useBudget";
import { useDoelen, useVasteLasten, type DoelMetSaldo } from "@/features/budget/hooks/useBudgetData";
import { doelProjectie, doelVerloop, type DoelProjectie } from "@/features/budget/lib/analysePlannen";
import { huidigeMaand, korteMaand, verschuifMaand } from "@/features/budget/lib/budget";
import { bufferMaanden } from "@/features/budget/lib/inzicht";
import type { BudgetMonth } from "@/features/budget/types";
import { BoekSheet, BufferKaart, DoelSheet, Wensenlijst } from "../BudgetDoelen";

const maandJaar = (m: BudgetMonth) =>
  new Intl.DateTimeFormat("nl-NL", { month: "long", year: "numeric" }).format(new Date(m.year, m.month - 1, 1));
const deadlineTekst = (iso: string) =>
  new Intl.DateTimeFormat("nl-NL", { month: "long", year: "numeric" }).format(new Date(iso));

export default function BudgetDoelenPC() {
  const { huishouden } = useOutletContext<BudgetOutletContext>();
  const hhId = huishouden.household.id;
  const { euroRond } = useBedragen();
  const { data: doelen = [], isLoading } = useDoelen(hhId);
  const { data: potjes = [] } = usePotjes(hhId);
  const { data: lasten = [] } = useVasteLasten(hhId);
  const [bewerk, setBewerk] = useState<{ open: boolean; doel?: DoelMetSaldo }>({ open: false });
  const [boek, setBoek] = useState<{ doel: DoelMetSaldo; soort: "storting" | "opname" } | null>(null);

  const projecties = useMemo(() => new Map(doelen.map((d) => [d.id, doelProjectie(d)])), [doelen]);
  const gespaard = doelen.reduce((s, d) => s + Math.max(0, d.saldo), 0);
  const doelTotaal = doelen.reduce((s, d) => s + d.target, 0);
  const open = doelen.filter((d) => projecties.get(d.id)!.status !== "gehaald");
  const nodig = open.reduce((s, d) => s + (projecties.get(d.id)!.nodigPerMaand ?? 0), 0);
  const tempo = doelen.reduce((s, d) => s + projecties.get(d.id)!.tempo, 0);
  const achter = open.filter((d) => ["achter", "deze_maand", "voorbij"].includes(projecties.get(d.id)!.status)).length;
  const saldo = huishouden.household.savings_balance === null ? null : Number(huishouden.household.savings_balance);
  const buffer = bufferMaanden(saldo, potjes, lasten);

  return (
    <PCPagina
      boven="Plannen"
      titel="Doelen"
      sub="Waar je voor spaart, of je op schema ligt, en wat je nog wilt kopen."
      actie={
        <Knop onClick={() => setBewerk({ open: true })}>
          <Plus className="h-4 w-4" /> Nieuw doel
        </Knop>
      }
    >
      {!isLoading && doelen.length === 0 ? (
        <Kaart className="mt-8 px-6 py-14 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-kb-accent-soft text-kb-accent-ink">
            <PiggyBank className="h-6 w-6" />
          </div>
          <p className="mt-4 text-lg font-semibold tracking-tight">Nog geen doelen</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-kb-ink2">
            Bijvoorbeeld een buffer of een vakantie. Met een einddatum reken ik uit wat er per maand bij moet, en of je op
            schema ligt.
          </p>
          <Knop className="mt-6" onClick={() => setBewerk({ open: true })}>
            Eerste doel maken
          </Knop>
        </Kaart>
      ) : (
        <>
          <section aria-label="Kerncijfers" className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <PCTegel
              donker
              label="Gespaard"
              waarde={euroRond(gespaard)}
              onder={doelTotaal > 0 ? `${Math.round((gespaard / doelTotaal) * 100)}% van ${euroRond(doelTotaal)} in ${doelen.length} ${doelen.length === 1 ? "doel" : "doelen"}` : undefined}
            />
            <PCTegel
              label="Nodig per maand"
              waarde={nodig > 0 ? euroRond(nodig) : "—"}
              onder={nodig > 0 ? "om alle einddata te halen" : "geen doelen met een einddatum"}
            />
            <PCTegel
              label="Gespaard per maand"
              waarde={euroRond(tempo)}
              toon={achter > 0 ? "warn" : undefined}
              onder={
                achter > 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" /> {achter} {achter === 1 ? "doel loopt" : "doelen lopen"} achter
                  </span>
                ) : (
                  "gemiddeld, de drie maanden hiervoor"
                )
              }
            />
            <PCTegel
              label="Buffer"
              waarde={
                buffer.maanden === null
                  ? "—"
                  : `${buffer.maanden >= 10 ? Math.round(buffer.maanden) : buffer.maanden.toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mnd`
              }
              onder={buffer.maanden === null ? "vul je spaarsaldo in" : `vaste lasten van ${euroRond(buffer.perMaand)} per maand`}
            />
          </section>

          <div className="mt-5 grid gap-4 xl:grid-cols-2 min-[1700px]:grid-cols-3">
            {doelen.map((d) => (
              <DoelKaartPC
                key={d.id}
                doel={d}
                projectie={projecties.get(d.id)!}
                onBewerk={() => setBewerk({ open: true, doel: d })}
                onBoek={(soort) => setBoek({ doel: d, soort })}
              />
            ))}
            {/* An odd number of goals leaves a gap in two columns: offer the next one there. */}
            <button
              type="button"
              onClick={() => setBewerk({ open: true })}
              className={`${doelen.length % 2 === 1 ? "hidden xl:flex" : "hidden"} min-h-[12rem] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-kb-line-strong text-sm font-medium text-kb-ink2 transition-colors hover:bg-kb-surface hover:text-kb-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent min-[1700px]:hidden`}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-kb-accent-soft text-kb-accent-ink">
                <Plus className="h-5 w-5" />
              </span>
              Nog een doel
            </button>
          </div>
        </>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-2 lg:items-start">
        <Sectie titel="Buffer">
          <BufferKaart householdId={hhId} saldo={huishouden.household.savings_balance} />
        </Sectie>
        <Wensenlijst householdId={hhId} />
      </div>

      <DoelSheet open={bewerk.open} doel={bewerk.doel} householdId={hhId} onOpenChange={(o) => setBewerk((b) => ({ ...b, open: o }))} />
      <BoekSheet boek={boek} householdId={hhId} onSluit={() => setBoek(null)} />
    </PCPagina>
  );
}

function StatusRegel({ p }: { p: DoelProjectie }) {
  const { euro } = useBedragen();
  const [Icoon, kleur, label, uitleg] =
    p.status === "gehaald"
      ? [Trophy, "text-kb-good-ink", "Gehaald", null]
      : p.status === "op_schema"
        ? [CheckCircle2, "text-kb-good-ink", "Op schema", `Nodig ${euro(p.nodigPerMaand!)} per maand, je spaart ${euro(p.tempo)}`]
        : p.status === "achter"
          ? [AlertTriangle, "text-kb-warn-ink", "Loopt achter", `Nodig ${euro(p.nodigPerMaand!)} per maand, je spaart ${euro(p.tempo)}`]
          : p.status === "deze_maand"
            ? [AlertTriangle, "text-kb-warn-ink", "Einddatum is deze maand", `Nog ${euro(p.nog)} te gaan`]
            : p.status === "voorbij"
              ? [AlertOctagon, "text-kb-crit-ink", "Einddatum voorbij", `Nog ${euro(p.nog)} te gaan`]
              : p.status === "zonder_datum"
                ? [Clock, "text-kb-ink2", "Zonder einddatum", `Je spaart ${euro(p.tempo)} per maand`]
                : [PauseCircle, "text-kb-ink2", "Stilgevallen", "De laatste maanden ging er niets bij"];
  return (
    <p className="mt-2 text-xs">
      <span className={`inline-flex items-center gap-1 font-semibold ${kleur}`}>
        <Icoon className="h-3.5 w-3.5" /> {label}
      </span>
      {uitleg && <span className="text-kb-ink2"> · {uitleg}</span>}
    </p>
  );
}

function DoelKaartPC({
  doel,
  projectie: p,
  onBewerk,
  onBoek,
}: {
  doel: DoelMetSaldo;
  projectie: DoelProjectie;
  onBewerk: () => void;
  onBoek: (soort: "storting" | "opname") => void;
}) {
  const { euro, euroRond } = useBedragen();
  const deel = doel.target > 0 ? Math.min(1, Math.max(0, doel.saldo / doel.target)) : 0;
  const verloop = useMemo(() => doelVerloop(doel.entries, doel.created_at), [doel.entries, doel.created_at]);

  return (
    <Kaart className="flex min-w-0 flex-col p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-kb-sunk text-xl">
          {doel.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{doel.name}</p>
          <p className="flex items-center gap-1 text-xs text-kb-ink2">
            {doel.scope === "personal" && <Lock className="h-3 w-3" aria-label="Alleen jij" />}
            {doel.deadline ? `Voor ${deadlineTekst(doel.deadline)}` : "Zonder einddatum"}
            {doel.receives_leftover && (
              <span className="ml-1 inline-flex items-center gap-1 text-kb-accent-ink">
                <Sparkles className="h-3 w-3" /> krijgt het maandrestant
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onBewerk}
          aria-label={`${doel.name} bewerken`}
          className="rounded-lg p-1.5 text-kb-ink3 hover:bg-kb-sunk hover:text-kb-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
        >
          <Pencil className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 flex items-end justify-between gap-3">
        <p className="text-2xl font-semibold tracking-tight tabular-nums">
          {euro(doel.saldo)}
          <span className="ml-1.5 text-sm font-normal text-kb-ink3">van {euroRond(doel.target)}</span>
        </p>
        <p className="pb-1 text-sm font-medium tabular-nums text-kb-ink2">{Math.round(deel * 100)}%</p>
      </div>
      <div
        role="meter"
        aria-label={`${doel.name}: ${Math.round(deel * 100)}% gespaard`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(deel * 100)}
        className="mt-2 h-2 overflow-hidden rounded-full bg-kb-accent-soft"
      >
        <div className="h-full rounded-full bg-kb-accent" style={{ width: `${deel * 100}%` }} />
      </div>
      <StatusRegel p={p} />

      <div className="mt-4">
        <DoelGrafiek naam={doel.name} verloop={verloop} target={doel.target} deadline={doel.deadline} projectie={p} />
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-kb-line pt-3 text-xs">
        <div>
          <dt className="text-kb-ink2">Nog te gaan</dt>
          <dd className="mt-0.5 font-semibold tabular-nums">{euroRond(p.nog)}</dd>
        </div>
        <div>
          <dt className="text-kb-ink2">Nodig per maand</dt>
          <dd className="mt-0.5 font-semibold tabular-nums">{p.nodigPerMaand !== null ? euroRond(p.nodigPerMaand) : "—"}</dd>
        </div>
        <div>
          <dt className="text-kb-ink2">Bij dit tempo klaar</dt>
          <dd className="mt-0.5 font-semibold capitalize">
            {p.status === "gehaald" ? "Nu" : p.verwachtKlaar ? maandJaar(p.verwachtKlaar) : "Niet in zicht"}
          </dd>
        </div>
      </dl>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Knop variant="zacht" onClick={() => onBoek("storting")} className="min-h-[2.5rem]">
          <Plus className="h-4 w-4" /> Erbij
        </Knop>
        <Knop variant="rustig" onClick={() => onBoek("opname")} disabled={doel.saldo <= 0} className="min-h-[2.5rem]">
          <Minus className="h-4 w-4" /> Eraf
        </Knop>
      </div>
    </Kaart>
  );
}

const B = 440;
const H = 130;
const M = { l: 38, r: 12, t: 12, b: 22 };

/** Balance at the end of each month, the target, and the straight road to it by the deadline. */
function DoelGrafiek({
  naam,
  verloop,
  target,
  deadline,
  projectie,
}: {
  naam: string;
  verloop: Array<{ maand: BudgetMonth; saldo: number }>;
  target: number;
  deadline: string | null;
  projectie: DoelProjectie;
}) {
  const { euroRond, verborgen } = useBedragen();
  const [hover, setHover] = useState<number | null>(null);
  const nu = huidigeMaand();
  // Look ahead to the deadline when it's within a year; that's where the road ends.
  const vooruit = projectie.maanden !== null && projectie.maanden > 0 && projectie.maanden <= 12 && projectie.status !== "gehaald" ? projectie.maanden : 0;
  const n = verloop.length + vooruit;
  const top = mooiMax(Math.max(target, ...verloop.map((v) => v.saldo)) * 1.08);
  const x = (i: number) => M.l + (n <= 1 ? 0.5 : i / (n - 1)) * (B - M.l - M.r);
  const y = (v: number) => M.t + (1 - Math.max(0, v) / top) * (H - M.t - M.b);
  const laatste = verloop[verloop.length - 1];
  const maandOp = (i: number) => verschuifMaand(verloop[0].maand, i);
  const labelElke = Math.max(1, Math.ceil(n / 6));

  const samenvatting =
    `${naam}: ${euroRond(laatste.saldo)} gespaard eind ${korteMaand(laatste.maand)}` +
    (verloop.length > 1 ? `, ${euroRond(verloop[0].saldo)} eind ${korteMaand(verloop[0].maand)} ${verloop[0].maand.year}` : "") +
    `; doel ${euroRond(target)}` +
    (deadline ? ` voor ${deadlineTekst(deadline)}` : "") +
    ".";

  const beweeg = (e: PointerEvent<SVGSVGElement>) => {
    const vak = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - vak.left) / vak.width) * B;
    const i = Math.round(((px - M.l) / (B - M.l - M.r)) * Math.max(1, n - 1));
    setHover(Math.min(verloop.length - 1, Math.max(0, i)));
  };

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
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={M.l} x2={B - M.r} y1={y(f * top)} y2={y(f * top)} stroke="#ecebe5" />
            {!verborgen && (
              <text x={M.l - 6} y={y(f * top) + 3.5} fontSize="10" fill="#7c7e85" textAnchor="end">
                {asLabel(f * top)}
              </text>
            )}
          </g>
        ))}
        {Array.from({ length: n }, (_, i) => i)
          .filter((i) => i % labelElke === 0 || i === n - 1)
          .map((i) => {
            const m = maandOp(i);
            return (
              <text
                key={i}
                x={x(i)}
                y={H - 6}
                fontSize="10"
                fill={m.year === nu.year && m.month === nu.month ? "#17181c" : "#7c7e85"}
                textAnchor={n === 1 ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
              >
                {korteMaand(m)}
                {m.month === 1 || i === 0 ? ` ’${String(m.year).slice(2)}` : ""}
              </text>
            );
          })}

        <line x1={M.l} x2={B - M.r} y1={y(target)} y2={y(target)} stroke="#55575e" strokeWidth="1.25" strokeDasharray="2 4" />

        {verloop.length > 1 && (
          <polygon
            points={`${x(0)},${y(0)} ${verloop.map((v, i) => `${x(i).toFixed(1)},${y(v.saldo).toFixed(1)}`).join(" ")} ${x(verloop.length - 1)},${y(0)}`}
            fill="#3d3bd4"
            fillOpacity="0.1"
          />
        )}
        {verloop.length > 1 && (
          <polyline
            points={verloop.map((v, i) => `${x(i).toFixed(1)},${y(v.saldo).toFixed(1)}`).join(" ")}
            fill="none"
            stroke="#3d3bd4"
            strokeWidth="2.25"
            strokeLinejoin="round"
          />
        )}
        {vooruit > 0 && (
          <line
            x1={x(verloop.length - 1)}
            y1={y(laatste.saldo)}
            x2={x(n - 1)}
            y2={y(target)}
            stroke="#a9aab0"
            strokeWidth="2"
            strokeDasharray="5 4"
          />
        )}
        <circle cx={x(verloop.length - 1)} cy={y(laatste.saldo)} r="4" fill="#3d3bd4" stroke="#fdfdfb" strokeWidth="2" />
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={M.t} y2={H - M.b} stroke="#17181c" strokeOpacity="0.35" strokeDasharray="3 3" />
        )}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-0 z-10 w-40 rounded-xl border border-kb-line bg-kb-surface px-3 py-2 text-xs shadow-[0_8px_24px_-12px_rgba(23,24,28,0.35)]"
          style={{
            left: `${(x(hover) / B) * 100}%`,
            transform: hover > n / 2 ? "translateX(calc(-100% - 10px))" : "translateX(10px)",
          }}
        >
          <p className="font-semibold capitalize">{maandJaar(verloop[hover].maand)}</p>
          <p className="mt-0.5 flex justify-between gap-2">
            <span className="text-kb-ink2">Stand</span>
            <span className="font-medium tabular-nums">{euroRond(verloop[hover].saldo)}</span>
          </p>
        </div>
      )}
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[0.7rem] text-kb-ink2">
        <span className="flex items-center gap-1.5">
          <span className="h-[3px] w-4 rounded bg-kb-accent" aria-hidden="true" /> Stand
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dotted border-kb-ink2" aria-hidden="true" /> Doel
        </span>
        {vooruit > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed border-[#a9aab0]" aria-hidden="true" /> Nodig tot de einddatum
          </span>
        )}
      </p>
    </div>
  );
}
