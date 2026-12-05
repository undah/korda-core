// src/pages/budget/pc/BudgetSchuldenPC.tsx — debts on a PC: this month and the way out beside each
// other, what extra per month would do, and every debt in one table.
import { useMemo, useState, type PointerEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, CircleCheck, HandCoins, Plus, Sparkles } from "lucide-react";
import { useBedragen } from "@/features/budget/components/Bedrag";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { KaartKop, PCPagina, PCTegel, TD, TH } from "@/features/budget/components/pc/PCPagina";
import { asLabel, mooiMax } from "@/features/budget/lib/grafiek";
import { Kaart, Knop, foutTekst } from "@/features/budget/components/ui";
import { useMeldSchuldBetaald, useSchuldOverzicht, useTransacties } from "@/features/budget/hooks/useBudgetData";
import { sneeuwbalOpties } from "@/features/budget/lib/analysePlannen";
import { huidigeMaand, korteDatum, korteMaand } from "@/features/budget/lib/budget";
import { inkomenPerMaand } from "@/features/budget/lib/inzicht";
import { groeitDoor, maandenTot, soortTitel, totalen, type AflosPlan, type SchuldStand } from "@/features/budget/lib/schulden";
import type { BudgetDebt, BudgetMonth } from "@/features/budget/types";
import { SchuldSheet, StatusPil } from "../BudgetSchulden";

/** Shades of the accent: debts are categories here, never status colours (as on the phone). */
const KLEUREN = ["#3d3bd4", "#8b8ae6", "#c9c8f4", "#2c2aa8", "#6563dc", "#aeadee"];
const EXTRA = [0, 50, 100, 200] as const;

const maandKort = (m: BudgetMonth) => `${korteMaand(m)} ${m.year}`;
const maandLang = (m: BudgetMonth) =>
  new Intl.DateTimeFormat("nl-NL", { month: "long", year: "numeric" }).format(new Date(m.year, m.month - 1, 1));
const maanden = (n: number) => `${n} ${n === 1 ? "maand" : "maanden"}`;
/** "1 jan." from YYYY-MM-DD. */
const datumKort = (iso: string) => korteDatum(huidigeMaand(new Date(`${iso}T12:00:00`)), Number(iso.slice(8, 10)));
const procentRente = (r: number) => `${r.toLocaleString("nl-NL", { maximumFractionDigits: 2 })}%`;

export default function BudgetSchuldenPC() {
  const { huishouden } = useOutletContext<BudgetOutletContext>();
  const hhId = huishouden.household.id;
  const { euro, euroRond } = useBedragen();
  const { isLoading, actief, afgelost, standen, plan } = useSchuldOverzicht(hhId);
  const { data: tx3 = [] } = useTransacties(hhId, huidigeMaand(), 3);
  const inkomen = useMemo(() => inkomenPerMaand(tx3).perMaand, [tx3]);
  const meld = useMeldSchuldBetaald();
  const [sheet, setSheet] = useState<{ open: boolean; schuld?: BudgetDebt }>({ open: false });

  const tot = totalen(standen);
  const nu = huidigeMaand();
  const teLaat = standen.filter((s) => s.status === "te_laat");
  // A debt whose first payment is in a later month has nothing due yet, so it isn't counted here.
  const dezeMaand = standen.filter((s) => s.status !== "later");
  const eersteStart = standen.map((s) => s.start).filter(Boolean).sort()[0] ?? null;
  const betaaldAantal = dezeMaand.filter((s) => s.status === "betaald" || s.status === "afgelost").length;
  const standVan = (id: string) => standen.find((s) => s.schuld.id === id);
  const open = (schuld?: BudgetDebt) => setSheet({ open: true, schuld });

  const meldBetaald = async (s: SchuldStand) => {
    try {
      await meld.mutateAsync({ schuld: s.schuld, bedrag: s.nogTeBetalen });
      toast.success(`${s.schuld.name}: termijn op betaald gezet`);
    } catch (err) {
      toast.error(foutTekst(err));
    }
  };

  return (
    <PCPagina
      boven="Plannen"
      titel="Schulden"
      sub="Wat je nog afbetaalt, wat er deze maand af moet, en wanneer je er vanaf bent."
      actie={
        <Knop onClick={() => open()}>
          <Plus className="h-4 w-4" /> Schuld toevoegen
        </Knop>
      }
    >
      {!isLoading && actief.length === 0 && afgelost.length === 0 ? (
        <Kaart className="mt-8 px-6 py-14 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-kb-accent-soft text-kb-accent-ink">
            <HandCoins className="h-6 w-6" />
          </div>
          <p className="mt-4 text-lg font-semibold tracking-tight">Zet je schulden op een rij</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-kb-ink2">
            Voeg elke lening of betalingsregeling één keer toe. Ik herken de betalingen in je transacties, laat zien wat er
            deze maand nog af moet, en reken uit wanneer je schuldenvrij bent.
          </p>
          <Knop className="mt-6" onClick={() => open()}>
            <Plus className="h-4 w-4" /> Eerste schuld toevoegen
          </Knop>
        </Kaart>
      ) : (
        <>
          <div className="mt-6 grid gap-5 xl:grid-cols-2 xl:items-start">
            {/* Deze maand */}
            <div className="min-w-0 space-y-5">
              <section aria-label="Kerncijfers" className="grid grid-cols-2 gap-3">
                <PCTegel
                  donker
                  label="Nog open"
                  waarde={euroRond(tot.rest)}
                  onder={tot.origineel > 0 ? `${Math.round((1 - tot.rest / tot.origineel) * 100)}% van ${euroRond(tot.origineel)} afgelost` : undefined}
                />
                <PCTegel
                  label="Deze maand"
                  waarde={euroRond(tot.termijnen)}
                  onder={inkomen > 0 ? `${Math.round((tot.termijnen / inkomen) * 100)}% van je inkomen` : `${euroRond(tot.betaald)} betaald`}
                />
                {tot.nogTeBetalen > 0.005 ? (
                  <PCTegel
                    label="Nog te betalen"
                    waarde={euroRond(tot.nogTeBetalen)}
                    toon="warn"
                    onder={
                      <span className="inline-flex items-center gap-1">
                        <AlertTriangle className="h-3.5 w-3.5" /> {betaaldAantal} van {dezeMaand.length} betaald
                      </span>
                    }
                  />
                ) : dezeMaand.some((s) => s.status !== "afgelost") ? (
                  <PCTegel
                    label="Nog te betalen"
                    waarde="Alles betaald"
                    toon="goed"
                    onder={
                      <span className="inline-flex items-center gap-1 text-kb-good-ink">
                        <CircleCheck className="h-3.5 w-3.5" /> deze maand klaar
                      </span>
                    }
                  />
                ) : (
                  <PCTegel
                    label="Nog te betalen"
                    waarde="Niets"
                    onder={eersteStart ? `Eerste betaling ${datumKort(eersteStart)}` : undefined}
                  />
                )}
                <PCTegel
                  label="Schuldenvrij"
                  waarde={plan.eind ? maandKort(plan.eind) : standen.length ? "Niet in zicht" : "Nu"}
                  onder={plan.eind ? `over ${maanden(maandenTot(nu, plan.eind) + 1)}` : undefined}
                />
              </section>

              {teLaat.map((s) => (
                <div key={s.schuld.id} role="alert" className="flex items-start gap-3 rounded-2xl bg-kb-crit-soft p-4">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-kb-crit-ink" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-kb-crit-ink">
                      {s.schuld.name} is {s.dagen === 1 ? "1 dag" : `${s.dagen} dagen`} te laat
                    </p>
                    <p className="mt-0.5 text-sm text-kb-crit-ink/85">
                      {euro(s.nogTeBetalen)} stond op de {s.vervaldag}e. Ik heb nog geen betaling gezien.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Knop className="min-h-[2.5rem] bg-kb-crit-ink px-3.5 hover:bg-kb-crit-ink/90" disabled={meld.isPending} onClick={() => meldBetaald(s)}>
                        Al betaald
                      </Knop>
                      <Knop variant="gevaar" className="min-h-[2.5rem] px-3.5" onClick={() => open(s.schuld)}>
                        Afspraak aanpassen
                      </Knop>
                    </div>
                  </div>
                </div>
              ))}

              {standen.length > 0 && (
                <Kaart className="overflow-hidden">
                  <div className="px-5 pb-2 pt-4">
                    <KaartKop titel="Deze maand, op vervaldatum" aside={dezeMaand.length > 0 ? `${betaaldAantal} van ${dezeMaand.length} betaald` : undefined} />
                  </div>
                  <ul>
                    {standen.map((s) => (
                      <li key={s.schuld.id} className="border-t border-kb-sunk">
                        <button
                          type="button"
                          onClick={() => open(s.schuld)}
                          className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-kb-sunk/50 focus-visible:bg-kb-sunk/50 focus-visible:outline-none"
                        >
                          <span className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl bg-kb-sunk leading-none">
                            <span className="text-sm font-semibold">{s.start ? Number(s.start.slice(8, 10)) : s.vervaldag}</span>
                            <span className="mt-0.5 text-[0.6rem] text-kb-ink2">
                              {korteMaand(s.start ? huidigeMaand(new Date(`${s.start}T12:00:00`)) : nu)}
                            </span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{s.schuld.name}</span>
                            <span className="mt-1 block">
                              <StatusPil stand={s} />
                            </span>
                          </span>
                          <span className="text-right">
                            <span className="block text-sm font-semibold tabular-nums">{euro(s.start ? s.schuld.monthly_payment : s.termijn)}</span>
                            {s.betaaldDezeMaand > 0.005 && s.status !== "betaald" && (
                              <span className="block text-xs tabular-nums text-kb-ink2">{euro(s.betaaldDezeMaand)} betaald</span>
                            )}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </Kaart>
              )}
            </div>

            {/* De weg eruit */}
            {standen.length > 0 && <AflospadPC standen={standen} basis={plan} />}
          </div>

          {standen.length > 0 && <SchuldenTabel standen={standen} plan={plan} onOpen={open} />}

          <div className="mt-5 grid gap-5 lg:grid-cols-2 lg:items-start">
            {afgelost.length > 0 && (
              <Kaart className="overflow-hidden">
                <div className="px-5 pb-2 pt-4">
                  <KaartKop titel="Afgelost" aside={`${afgelost.length} ${afgelost.length === 1 ? "schuld" : "schulden"}`} />
                </div>
                <ul>
                  {afgelost.map((d) => (
                    <li key={d.id} className="border-t border-kb-sunk">
                      <button
                        type="button"
                        onClick={() => open(d)}
                        className="flex w-full items-center gap-3 px-5 py-2.5 text-left text-sm transition-colors hover:bg-kb-sunk/50"
                      >
                        <CircleCheck className="h-4 w-4 shrink-0 text-kb-good-ink" aria-label="Afgelost" />
                        <span className="min-w-0 flex-1 truncate font-medium">{d.name}</span>
                        <span className="tabular-nums text-kb-ink2">{euroRond(d.original_amount)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Kaart>
            )}
            <div className="flex items-start gap-3 rounded-2xl bg-kb-accent-soft p-4 text-sm text-kb-accent-ink">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Betalingen aan deze schuldeisers herken ik in je transacties en zet ik zelf op betaald. Betaal je vanaf een
                rekening die ik niet zie, klik dan op <b>Al betaald</b>.
              </p>
            </div>
          </div>
        </>
      )}

      <SchuldSheet
        open={sheet.open}
        schuld={sheet.schuld}
        stand={sheet.schuld ? standVan(sheet.schuld.id) : undefined}
        householdId={hhId}
        onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))}
      />
    </PCPagina>
  );
}

// ─── aflospad ────────────────────────────────────────────────────────────────

const B = 480;
const H = 200;
const M = { l: 40, r: 6, t: 10, b: 24 };

function AflospadPC({ standen, basis }: { standen: SchuldStand[]; basis: AflosPlan }) {
  const { euro, euroRond, verborgen } = useBedragen();
  const [extra, setExtra] = useState<number>(0);
  const [hover, setHover] = useState<number | null>(null);
  const opties = useMemo(() => sneeuwbalOpties(standen, EXTRA), [standen]);
  const gekozen = opties.find((o) => o.extra === extra) ?? opties[0];
  const plan = extra === 0 ? basis : gekozen.plan;
  const nu = huidigeMaand();
  const naam = (id: string) => standen.find((s) => s.schuld.id === id)?.schuld.name ?? "";
  const kleur = (i: number) => KLEUREN[i % KLEUREN.length];
  const metRente = standen.some((s) => s.schuld.interest_rate > 0);
  const perMaand = standen.reduce((s, x) => s + x.schuld.monthly_payment, 0) + extra;

  // At most ~48 columns; a long plan shows every 2nd, 3rd… month.
  const stap = Math.max(1, Math.ceil(plan.maanden.length / 48));
  const kolommen = plan.maanden.filter((_, i) => i % stap === 0);
  const top = mooiMax(Math.max(1, ...plan.maanden.map((m) => m.stand.reduce((a, b) => a + b, 0))));
  const breedte = (B - M.l - M.r) / Math.max(1, kolommen.length);
  // Up to a year and a half every month gets its name; longer, only the turn of the year.
  const kort = kolommen.length <= 18;
  const y = (v: number) => M.t + (1 - v / top) * (H - M.t - M.b);
  const mijlpalen = plan.ids
    .map((id, i) => ({ id, i, klaar: plan.klaar[id] }))
    .sort((a, b) => (a.klaar ? a.klaar.year * 12 + a.klaar.month : 1e9) - (b.klaar ? b.klaar.year * 12 + b.klaar.month : 1e9));

  const eerste = kolommen[0];
  const samenvatting =
    `Wat er per maand nog openstaat: ${euroRond(eerste ? eerste.stand.reduce((a, b) => a + b, 0) : 0)} nu` +
    (plan.eind ? `, schuldenvrij in ${maandLang(plan.eind)}` : ", niet af te lossen bij deze termijnen") +
    (extra > 0 ? `, met ${euroRond(extra)} extra per maand.` : ".");

  const beweeg = (e: PointerEvent<SVGSVGElement>) => {
    const vak = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - vak.left) / vak.width) * B;
    const i = Math.floor((px - M.l) / breedte);
    setHover(i >= 0 && i < kolommen.length ? i : null);
  };
  const h = hover !== null ? kolommen[hover] : null;

  return (
    <Kaart className="min-w-0 p-5">
      <p className="text-sm text-kb-ink2">Schuldenvrij in</p>
      <p className="mt-0.5 text-[1.9rem] font-semibold capitalize leading-tight tracking-tight">
        {plan.eind ? maandLang(plan.eind) : "niet in zicht"}
      </p>
      <p className="mt-1 text-sm text-kb-ink2">
        {plan.eind
          ? `Nog ${maanden(maandenTot(nu, plan.eind) + 1)} · ${euro(perMaand)} per maand${metRente ? ` · ${euroRond(gekozen.rente)} rente onderweg` : ""}`
          : "Een termijn is lager dan de rente die erbij komt."}
      </p>

      {kolommen.length > 0 && (
        <div className="relative mt-4">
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
                  <text x={M.l - 6} y={y(f * top) + 3.5} fontSize="10.5" fill="#7c7e85" textAnchor="end">
                    {asLabel(f * top)}
                  </text>
                )}
              </g>
            ))}
            {kolommen.map((m, k) => {
              let basisY = 0;
              const x0 = M.l + k * breedte + Math.min(1.5, breedte * 0.15);
              const w = Math.max(1, breedte - Math.min(3, breedte * 0.3));
              return (
                <g key={`${m.maand.year}-${m.maand.month}`} opacity={hover === null || hover === k ? 1 : 0.55}>
                  {m.stand.map((b, i) => {
                    const y1 = y(basisY + b);
                    const y0 = y(basisY);
                    basisY += b;
                    return b > 0 ? <rect key={plan.ids[i]} x={x0} y={y1} width={w} height={Math.max(0, y0 - y1)} fill={kleur(i)} /> : null;
                  })}
                  {(kort || m.maand.month === 1 || k === 0) && (
                    <text x={x0 + w / 2} y={H - 7} fontSize="10.5" fill={k === 0 ? "#17181c" : "#7c7e85"} textAnchor={!kort && k === 0 ? "start" : "middle"}>
                      {kort || k === 0 ? korteMaand(m.maand) : `’${String(m.maand.year).slice(2)}`}
                    </text>
                  )}
                </g>
              );
            })}
            <line x1={M.l} x2={B - M.r} y1={y(0)} y2={y(0)} stroke="#d3d2cb" />
          </svg>
          {h && hover !== null && (
            <div
              className="pointer-events-none absolute top-0 z-10 w-52 rounded-xl border border-kb-line bg-kb-surface px-3 py-2 text-xs shadow-[0_8px_24px_-12px_rgba(23,24,28,0.35)]"
              style={{
                left: `${((M.l + (hover + 0.5) * breedte) / B) * 100}%`,
                transform: hover > kolommen.length / 2 ? "translateX(calc(-100% - 10px))" : "translateX(10px)",
              }}
            >
              <p className="font-semibold capitalize">{maandLang(h.maand)}</p>
              {h.stand.map((b, i) =>
                b > 0.005 ? (
                  <p key={plan.ids[i]} className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 text-kb-ink2">
                      <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: kleur(i) }} aria-hidden="true" />
                      <span className="truncate">{naam(plan.ids[i])}</span>
                    </span>
                    <span className="tabular-nums">{euroRond(b)}</span>
                  </p>
                ) : null,
              )}
              <p className="mt-1 flex justify-between gap-2 border-t border-kb-line pt-1 font-medium">
                <span>Samen</span>
                <span className="tabular-nums">{euroRond(h.stand.reduce((a, b) => a + b, 0))}</span>
              </p>
            </div>
          )}
        </div>
      )}

      <ul className="mt-3 grid gap-x-5 gap-y-1.5 border-t border-kb-line pt-3 sm:grid-cols-2">
        {mijlpalen.map((m) => (
          <li key={m.id} className="flex min-w-0 items-center gap-2 text-sm">
            <span className="h-3 w-3 shrink-0 rounded-[4px]" style={{ background: kleur(m.i) }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{naam(m.id)}</span>
            <span className="whitespace-nowrap text-xs text-kb-ink2">{m.klaar ? `klaar ${maandKort(m.klaar)}` : "niet in zicht"}</span>
          </li>
        ))}
      </ul>

      <div className="mt-5 border-t border-kb-line pt-4">
        <p className="text-sm font-semibold">Wat als je elke maand iets extra aflost?</p>
        <table className="mt-3 w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-kb-line">
              <th className={`${TH} pl-0 text-left`}>Per maand</th>
              <th className={`${TH} text-left`}>Schuldenvrij</th>
              <th className={`${TH} text-right`}>Eerder</th>
              {standen.some((s) => s.schuld.interest_rate > 0) && <th className={`${TH} pr-0 text-right`}>Rente bespaard</th>}
            </tr>
          </thead>
          <tbody>
            {opties.map((o) => (
              <tr
                key={o.extra}
                className={`border-b border-kb-sunk last:border-0 ${extra === o.extra ? "bg-kb-accent-soft/60" : ""}`}
              >
                <td className="py-1.5 pr-2">
                  <button
                    type="button"
                    aria-pressed={extra === o.extra}
                    onClick={() => setExtra(o.extra)}
                    className={`rounded-lg px-2.5 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent ${
                      extra === o.extra ? "bg-kb-accent text-white" : "bg-kb-sunk text-kb-ink hover:bg-kb-line"
                    }`}
                  >
                    {o.extra === 0 ? "Zoals nu" : `+ ${euroRond(o.extra)}`}
                  </button>
                </td>
                <td className={`${TD} py-1.5`}>{o.plan.eind ? maandKort(o.plan.eind) : "Niet in zicht"}</td>
                <td className={`${TD} py-1.5 text-right ${o.eerder ? "font-medium text-kb-good-ink" : "text-kb-ink2"}`}>
                  {o.extra === 0 ? "—" : o.eerder === null ? "—" : o.eerder > 0 ? maanden(o.eerder) : "< 1 maand"}
                </td>
                {standen.some((s) => s.schuld.interest_rate > 0) && (
                  <td className={`${TD} py-1.5 pr-0 text-right ${o.bespaard > 0.5 ? "text-kb-good-ink" : "text-kb-ink2"}`}>
                    {o.extra === 0 ? "—" : euroRond(o.bespaard)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-kb-ink2">
          Het extra geld gaat vanaf volgende maand naar de kleinste schuld. Is die weg, dan schuift dat bedrag door naar de
          volgende. {metRente ? "Met rente gerekend." : "Zonder rente gerekend."}
        </p>
      </div>
    </Kaart>
  );
}

// ─── tabel ───────────────────────────────────────────────────────────────────

function SchuldenTabel({ standen, plan, onOpen }: { standen: SchuldStand[]; plan: AflosPlan; onOpen: (s: BudgetDebt) => void }) {
  const { euro, euroRond } = useBedragen();
  const tot = totalen(standen);
  const opRest = [...standen].sort((a, b) => b.rest - a.rest);
  return (
    <Kaart className="mt-5 overflow-hidden">
      <div className="px-5 pb-2 pt-4">
        <KaartKop titel="Alle schulden" aside="Klik op een schuld om hem aan te passen" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-kb-line">
              <th className={`${TH} pl-5 text-left`}>Schuld</th>
              <th className={`${TH} text-right`}>Nog open</th>
              <th className={`${TH} w-32 text-left`}>Afgelost</th>
              <th className={`${TH} text-right`}>Rente</th>
              <th className={`${TH} text-right`}>Termijn</th>
              <th className={`${TH} text-right`}>Betaald deze maand</th>
              <th className={`${TH} text-left`}>Status</th>
              <th className={`${TH} pr-5 text-right`}>Klaar</th>
            </tr>
          </thead>
          <tbody>
            {opRest.map((s) => {
              const pct = Math.round(s.afgelost * 100);
              const klaar = plan.klaar[s.schuld.id];
              const groeit = groeitDoor(s.schuld, s.rest);
              return (
                <tr
                  key={s.schuld.id}
                  onClick={() => onOpen(s.schuld)}
                  className="cursor-pointer border-b border-kb-sunk transition-colors last:border-0 hover:bg-kb-sunk/50"
                >
                  <td className="py-2.5 pl-5 pr-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(s.schuld);
                      }}
                      className="block rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
                    >
                      <span className="block font-medium">{s.schuld.name}</span>
                      <span className="block text-xs text-kb-ink2">
                        {soortTitel(s.schuld.soort)} · {s.start ? `vanaf ${datumKort(s.start)}` : `rond de ${s.schuld.day_of_month}e`}
                      </span>
                    </button>
                  </td>
                  <td className={`${TD} text-right`}>
                    <span className="block font-medium">{euro(s.rest)}</span>
                    <span className="block text-xs text-kb-ink3">van {euroRond(s.schuld.original_amount)}</span>
                  </td>
                  <td className="px-2.5 py-3">
                    <span
                      role="meter"
                      aria-label={`${s.schuld.name}: ${pct}% afgelost`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                      className="block h-1.5 overflow-hidden rounded-full bg-kb-sunk"
                    >
                      <span className="block h-full rounded-full bg-kb-accent" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="mt-1 block text-xs tabular-nums text-kb-ink2">{pct}%</span>
                  </td>
                  <td className={`${TD} text-right ${s.schuld.interest_rate > 0 ? "" : "text-kb-ink3"}`}>
                    {s.schuld.interest_rate > 0 ? procentRente(s.schuld.interest_rate) : "geen"}
                  </td>
                  <td className={`${TD} text-right`}>{euro(s.schuld.monthly_payment)}</td>
                  <td className={`${TD} text-right ${s.betaaldDezeMaand > 0.005 ? "" : "text-kb-ink3"}`}>{euro(s.betaaldDezeMaand)}</td>
                  <td className="px-2.5 py-3">
                    <StatusPil stand={s} />
                  </td>
                  <td className={`${TD} pr-5 text-right`}>
                    {groeit ? (
                      <span className="inline-flex items-center gap-1 font-medium text-kb-crit-ink" title="De termijn dekt de rente niet">
                        <AlertTriangle className="h-3.5 w-3.5" /> Groeit
                      </span>
                    ) : klaar ? (
                      maandKort(klaar)
                    ) : s.status === "afgelost" ? (
                      "Klaar"
                    ) : (
                      <span className="text-kb-ink3">Niet in zicht</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-kb-line bg-kb-sunk/40 font-semibold">
              <td className="py-3 pl-5 pr-3">Totaal</td>
              <td className={`${TD} text-right`}>{euro(tot.rest)}</td>
              <td className="px-2.5 py-3 text-xs font-normal text-kb-ink2">
                {tot.origineel > 0 && `${Math.round((1 - tot.rest / tot.origineel) * 100)}%`}
              </td>
              <td />
              <td className={`${TD} text-right`}>{euro(tot.termijnen)}</td>
              <td className={`${TD} text-right`}>{euro(tot.betaald)}</td>
              <td className="px-2.5 py-3 text-xs font-normal text-kb-ink2">
                {tot.nogTeBetalen > 0.005 ? `nog ${euro(tot.nogTeBetalen)}` : "alles betaald"}
              </td>
              <td className={`${TD} pr-5 text-right`}>{plan.eind ? maandKort(plan.eind) : "—"}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Kaart>
  );
}
