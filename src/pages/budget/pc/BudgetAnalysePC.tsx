// src/pages/budget/pc/BudgetAnalysePC.tsx — Analyse, only on a PC: months next to each other
// instead of one at a time. What came in and went out, which pots keep going over, which days
// and shops the money goes to, and how that compares with the period before.
import { useMemo, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, ChartLine, CheckCircle2, ChevronRight, Lightbulb, Minus, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import { useBedragen } from "@/features/budget/components/Bedrag";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { MaandStaven, StavenLegenda } from "@/features/budget/components/pc/MaandStaven";
import { Tegel, Trend } from "@/features/budget/components/pc/Tegel";
import { Kaart, Knop, foutTekst } from "@/features/budget/components/ui";
import { useAnalyseRegels, useAnalyseTransacties } from "@/features/budget/hooks/useAnalyse";
import { useBewaarPotje, usePotjes } from "@/features/budget/hooks/useBudget";
import { useInzichten, useTransacties } from "@/features/budget/hooks/useBudgetData";
import {
  actieveMaanden,
  analyseMaanden,
  gemiddeldActief,
  vastVerandering,
  cijfersPerMaand,
  extraLoonMaanden,
  heatStap,
  periodeErvoor,
  perWeekdag,
  potPerMaand,
  tegenpartijTrend,
  vastPerMaand,
  verschil,
  type Bereik,
} from "@/features/budget/lib/analyse";
import { huidigeMaand, korteMaand, maandGrenzen, maandNaam } from "@/features/budget/lib/budget";
import { inkomenPerMaand, limietVoorstel } from "@/features/budget/lib/inzicht";
import type { BudgetMonth, BudgetPot, KordaInzicht, TxMetDelen } from "@/features/budget/types";

const KLEUR = { accent: "#3d3bd4", zacht: "#c9c7f2", midden: "#8f8de6", over: "#1fa3c4" };
const DAGEN = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];
const som = (v: number[]) => v.reduce((s, x) => s + x, 0);
const mnd = (m: BudgetMonth) => `${korteMaand(m)} ${m.year}`;
const vanTot = (ms: BudgetMonth[]) =>
  ms.length === 0 ? "" : ms.length === 1 ? mnd(ms[0]) : `${mnd(ms[0])} – ${mnd(ms[ms.length - 1])}`;
const binnen = (tx: TxMetDelen[], ms: BudgetMonth[]) => {
  if (!ms.length) return [];
  const van = maandGrenzen(ms[0]).van;
  const tot = maandGrenzen(ms[ms.length - 1]).tot;
  return tx.filter((t) => t.booked_on >= van && t.booked_on < tot);
};

export default function BudgetAnalysePC() {
  const { huishouden } = useOutletContext<BudgetOutletContext>();
  const hhId = huishouden.household.id;
  const { euroRond } = useBedragen();
  const [bereik, setBereik] = useState<Bereik>(12);
  const [vergelijk, setVergelijk] = useState(true);

  const maanden = useMemo(() => analyseMaanden(bereik), [bereik]);
  const ervoor = useMemo(() => periodeErvoor(maanden), [maanden]);
  const n = maanden.length;
  const eind = maanden[n - 1];
  const { data: potjes = [], isLoading: potjesLaden } = usePotjes(hhId);
  // The period and the one before it, in one go: the toggle then costs nothing.
  const { data: regels = [], isLoading: regelsLaden } = useAnalyseRegels(hhId, eind, n * 2);
  const { data: tx = [], isLoading: txLaden } = useAnalyseTransacties(hhId, eind, n * 2);
  const { data: recent = [] } = useTransacties(hhId, huidigeMaand(), 4);
  const laden = potjesLaden || regelsLaden || txLaden;

  const a = useMemo(() => {
    const vast = new Set(potjes.filter((p) => p.kind === "vast").map((p) => p.id));
    const cijfers = cijfersPerMaand(tx, maanden);
    const cijfersErvoor = cijfersPerMaand(tx, ervoor);
    const heeftErvoor = cijfersErvoor.some((c) => c.uitgaven > 0 || c.inkomen > 0);
    const inkomen = som(cijfers.map((c) => c.inkomen));
    const uitgaven = som(cijfers.map((c) => c.uitgaven));
    const inkomenErvoor = som(cijfersErvoor.map((c) => c.inkomen));
    const uitgavenErvoor = som(cijfersErvoor.map((c) => c.uitgaven));
    const vastReeks = vastPerMaand(regels, vast, maanden);
    const vastErvoor = vastPerMaand(regels, vast, ervoor);
    const losseRegels = regels.filter((r) => !vast.has(r.pot_id));
    const perPot = potPerMaand(regels, maanden);
    const actief = actieveMaanden(cijfers, perPot);
    const actiefErvoor = actieveMaanden(cijfersErvoor, potPerMaand(regels, ervoor));
    // Averages go over the months that have data: a bank linked in August
    // would otherwise be averaged over a year of nothing.
    const nActief = Math.max(1, actief.filter(Boolean).length);
    return {
      vast,
      cijfers,
      cijfersErvoor,
      heeftErvoor,
      inkomen,
      uitgaven,
      gespaard: inkomen - uitgaven,
      gespaardErvoor: inkomenErvoor - uitgavenErvoor,
      inkomenErvoor,
      uitgavenErvoor,
      vastReeks,
      actief,
      nActief,
      gemInkomen: gemiddeldActief(cijfers.map((c) => c.inkomen), actief),
      gemUitgaven: gemiddeldActief(cijfers.map((c) => c.uitgaven), actief),
      gemInkomenErvoor: gemiddeldActief(cijfersErvoor.map((c) => c.inkomen), actiefErvoor),
      gemUitgavenErvoor: gemiddeldActief(cijfersErvoor.map((c) => c.uitgaven), actiefErvoor),
      vastGem: gemiddeldActief(vastReeks, actief),
      vastGemErvoor: gemiddeldActief(vastErvoor, actiefErvoor),
      vastVerandering: vastVerandering(vastReeks, actief),
      perPot,
      weekdag: perWeekdag(losseRegels, maanden),
      tegenpartijen: tegenpartijTrend(binnen(tx, maanden), binnen(tx, ervoor), 6),
      extraLoon: extraLoonMaanden(tx, maanden),
      leeg: !cijfers.some((c) => c.uitgaven !== 0 || c.inkomen !== 0) && regels.length === 0,
    };
  }, [potjes, tx, regels, maanden, ervoor]);

  const normaalInkomen = useMemo(() => inkomenPerMaand(recent).perMaand, [recent]);
  const vgl = vergelijk && a.heeftErvoor;

  const gesorteerd = useMemo(
    () =>
      [...potjes]
        .filter((p) => p.monthly_limit > 0 || (a.perPot[p.id] ?? []).some((v) => v > 0))
        .sort((x, y) => (x.scope === y.scope ? x.sort_order - y.sort_order : x.scope === "shared" ? -1 : 1)),
    [potjes, a.perPot],
  );
  const voorstellen = useMemo(
    () =>
      gesorteerd
        .filter((p) => p.kind !== "vast")
        .map((p) => ({
          pot: p,
          voorstel: limietVoorstel(
            maanden.map((m, i) => ({ maand: m, bedrag: a.perPot[p.id]?.[i] ?? 0 })),
            p.monthly_limit,
          ),
        }))
        .filter((v): v is { pot: BudgetPot; voorstel: { bedrag: number; maanden: number } } => v.voorstel !== null),
    [gesorteerd, maanden, a.perPot],
  );

  const tabs: Array<{ id: Bereik; label: string }> = [
    { id: 3, label: "3 mnd" },
    { id: 6, label: "6 mnd" },
    { id: 12, label: "12 mnd" },
    { id: "jaar", label: String(huidigeMaand().year) },
  ];

  return (
    <div className="mx-auto w-full max-w-[90rem] px-8 pb-14 pt-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">Inzicht</p>
          <h1 className="mt-0.5 text-[1.75rem] font-semibold leading-tight tracking-tight">Analyse</h1>
          <p className="mt-1 text-sm text-kb-ink2">
            {vanTot(maanden)}
            {n > 1 ? ` · ${n} hele maanden` : ""}
            {!laden && a.nActief < n && ` · gemiddelden over de ${a.nActief} ${a.nActief === 1 ? "maand" : "maanden"} met gegevens`}
            {vgl && ` · vergeleken met ${vanTot(ervoor)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div role="group" aria-label="Periode" className="flex overflow-hidden rounded-xl border border-kb-line bg-kb-surface text-sm">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={bereik === t.id}
                onClick={() => setBereik(t.id)}
                className={`min-h-[2.5rem] px-3.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-kb-accent ${
                  bereik === t.id ? "bg-kb-ink text-white" : "text-kb-ink2 hover:bg-kb-sunk hover:text-kb-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-kb-ink2">
            <input
              type="checkbox"
              checked={vergelijk}
              onChange={(e) => setVergelijk(e.target.checked)}
              className="h-4 w-4 accent-kb-accent"
            />
            Vergelijk met de periode ervoor
          </label>
        </div>
      </header>

      {laden ? (
        <Kaart className="mt-6 px-6 py-14 text-center text-sm text-kb-ink2">Ik reken je maanden door…</Kaart>
      ) : a.leeg ? (
        <Kaart className="mt-6 px-6 py-14 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-kb-accent-soft text-kb-accent-ink">
            <ChartLine className="h-6 w-6" />
          </div>
          <p className="mt-4 text-lg font-semibold tracking-tight">Nog niets om te analyseren</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-kb-ink2">
            Zodra er een hele maand aan transacties is, zet ik hier de maanden naast elkaar.
          </p>
        </Kaart>
      ) : (
        <>
          <section aria-label="Kerncijfers" className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Tegel
              label="Gem. inkomen"
              waarde={euroRond(a.gemInkomen)}
              onder={
                vgl ? (
                  <Trend f={verschil(a.gemInkomen, a.gemInkomenErvoor)} meerIsGoed achter="vs periode ervoor" />
                ) : a.extraLoon > 0 ? (
                  `per maand · ${a.extraLoon} ${a.extraLoon === 1 ? "maand" : "maanden"} met een extra loon`
                ) : normaalInkomen > 0 ? (
                  `per maand · nu ${euroRond(normaalInkomen)} per maand`
                ) : (
                  "per maand"
                )
              }
            />
            <Tegel
              label="Gem. uitgaven"
              waarde={euroRond(a.gemUitgaven)}
              onder={vgl ? <Trend f={verschil(a.gemUitgaven, a.gemUitgavenErvoor)} achter="vs periode ervoor" /> : "per maand, alles wat eraf ging"}
            />
            <Tegel
              label={a.gespaard < 0 ? "Tekort" : "Overgehouden"}
              waarde={euroRond(Math.abs(a.gespaard))}
              onder={
                a.inkomen > 0 ? (
                  <span>
                    <span className={`font-medium ${a.gespaard < 0 ? "text-kb-crit-ink" : "text-kb-good-ink"}`}>
                      {a.gespaard < 0 && <Minus className="mr-0.5 inline h-3 w-3" aria-label="tekort" />}
                      {Math.round((Math.abs(a.gespaard) / a.inkomen) * 100)}%
                    </span>{" "}
                    {a.gespaard < 0 ? "meer uit dan binnen" : "van je inkomen"}
                    {vgl && a.gespaardErvoor !== 0 && ` · ervoor ${a.gespaardErvoor < 0 ? "−" : ""}${euroRond(Math.abs(a.gespaardErvoor))}`}
                  </span>
                ) : (
                  "geen inkomen gemarkeerd"
                )
              }
            />
            <Tegel
              label="Vaste lasten"
              waarde={euroRond(a.vastGem)}
              onder={<VastOnder verandering={a.vastVerandering} maanden={maanden} gemErvoor={vgl ? a.vastGemErvoor : null} gem={a.vastGem} />}
            />
          </section>

          <Kaart className="mt-5 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-[0.95rem] font-semibold">Inkomen, uitgaven en wat overbleef</h2>
              <StavenLegenda
                staven={[
                  { naam: "Inkomen", kleur: KLEUR.zacht },
                  { naam: "Uitgaven", kleur: KLEUR.accent },
                ]}
                lijn={{ naam: "Over", kleur: KLEUR.over }}
                ervoor={vgl ? "Uitgaven periode ervoor" : null}
              />
            </div>
            <div className="mt-3">
              <MaandStaven
                maanden={maanden}
                staven={[
                  { naam: "Inkomen", kleur: KLEUR.zacht, waarden: a.cijfers.map((c) => c.inkomen) },
                  { naam: "Uitgaven", kleur: KLEUR.accent, waarden: a.cijfers.map((c) => c.uitgaven) },
                ]}
                lijn={{ naam: "Over", kleur: KLEUR.over, waarden: a.cijfers.map((c) => c.over) }}
                ervoor={vgl ? { naam: "Uitgaven ervoor", waarden: a.cijfersErvoor.map((c) => c.uitgaven) } : null}
                label={grafiekTekst(a.cijfers, euroRond)}
              />
            </div>
          </Kaart>

          <PotHeatmap
            potjes={gesorteerd}
            maanden={maanden}
            actief={a.actief}
            perPot={a.perPot}
            voorstellen={voorstellen}
            householdId={hhId}
          />

          <div className="mt-5 grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
            <WeekdagKaart weekdag={a.weekdag} />
            <TegenpartijenKaart lijst={a.tegenpartijen} vergelijk={vgl} />
            <KordaKaart
              householdId={hhId}
              n={a.nActief}
              maanden={maanden}
              vastVerandering={a.vastVerandering}
              potjes={gesorteerd}
              perPot={a.perPot}
              voorstellen={voorstellen}
              weekdag={a.weekdag}
              inkomen={a.inkomen}
              gespaard={a.gespaard}
            />
          </div>
        </>
      )}
    </div>
  );
}

function grafiekTekst(cijfers: ReturnType<typeof cijfersPerMaand>, euroRond: (n: number) => string) {
  const plus = cijfers.filter((c) => c.over > 0).length;
  const beste = [...cijfers].sort((x, y) => y.over - x.over)[0];
  return (
    `Inkomen en uitgaven per maand over ${cijfers.length} maanden: ${plus} van de ${cijfers.length} maanden meer binnen dan uit` +
    (beste && beste.over > 0 ? `, het meest over in ${maandNaam(beste.maand)} (${euroRond(beste.over)}).` : ".")
  );
}

function VastOnder({
  verandering,
  maanden,
  gem,
  gemErvoor,
}: {
  verandering: ReturnType<typeof vastVerandering>;
  maanden: BudgetMonth[];
  gem: number;
  gemErvoor: number | null;
}) {
  const { euroRond } = useBedragen();
  if (gemErvoor !== null && gemErvoor > 0) return <Trend f={verschil(gem, gemErvoor)} achter="vs periode ervoor" />;
  if (!verandering) return <>per maand</>;
  const { van: eerste, verschil: d } = verandering;
  if (Math.abs(d) < 5) return <>per maand · gelijk sinds {korteMaand(maanden[eerste])}</>;
  const Icoon = d > 0 ? TrendingUp : TrendingDown;
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`inline-flex items-center gap-0.5 font-medium ${d > 0 ? "text-kb-warn-ink" : "text-kb-good-ink"}`}>
        <Icoon className="h-3.5 w-3.5" aria-hidden="true" />
        {d > 0 ? "+" : "−"}
        {euroRond(Math.abs(d))}
      </span>
      per maand sinds {korteMaand(maanden[eerste])}
    </span>
  );
}

// ─── potjes per maand ────────────────────────────────────────────────────────

const STAP_KLASSE = [
  "bg-kb-sunk text-kb-ink2",
  "bg-[#c9c7f2] text-kb-ink",
  "bg-[#8f8de6] font-medium text-kb-ink",
  "bg-kb-accent font-semibold text-white",
];
const STAP_UITLEG = ["onder 70%", "70–90%", "90–100%", "over de limiet"];

function PotHeatmap({
  potjes,
  maanden,
  actief,
  perPot,
  voorstellen,
  householdId,
}: {
  potjes: BudgetPot[];
  maanden: BudgetMonth[];
  actief: boolean[];
  perPot: Record<string, number[]>;
  voorstellen: Array<{ pot: BudgetPot; voorstel: { bedrag: number; maanden: number } }>;
  householdId: string;
}) {
  const { euroRond, verborgen } = useBedragen();
  const navigate = useNavigate();
  const [afstemmen, setAfstemmen] = useState(false);
  const n = maanden.length;
  const th = "px-1 py-2 text-[0.7rem] font-semibold text-kb-ink2 whitespace-nowrap";
  const naar = (p: BudgetPot, m: BudgetMonth) => `/budget/potjes/${p.id}?maand=${m.year}-${String(m.month).padStart(2, "0")}`;

  return (
    <Kaart className="mt-5 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 className="text-[0.95rem] font-semibold">Potjes per maand</h2>
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-kb-ink2">
          {STAP_UITLEG.map((u, i) => (
            <span key={u} className="flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-sm ${STAP_KLASSE[i].split(" ")[0]}`} aria-hidden="true" /> {u}
            </span>
          ))}
        </p>
      </div>
      {potjes.length === 0 ? (
        <p className="mt-3 text-sm text-kb-ink2">Nog geen potjes met een limiet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm" style={{ minWidth: `${16 + n * 3.4}rem` }}>
            <thead>
              <tr>
                <th className={`${th} pl-0 pr-3 text-left`}>Potje</th>
                <th className={`${th} pr-3 text-right`}>Limiet</th>
                {maanden.map((m) => (
                  <th key={`${m.year}-${m.month}`} className={`${th} text-center font-medium`}>
                    {korteMaand(m)}
                  </th>
                ))}
                <th className={`${th} pl-3 text-right`} title="Per maand, over de maanden met gegevens">
                  Gem.
                </th>
              </tr>
            </thead>
            <tbody>
              {potjes.map((p) => {
                const reeks = perPot[p.id] ?? new Array<number>(n).fill(0);
                const over = reeks.filter((v) => heatStap(v, p.monthly_limit) === 3).length;
                return (
                  <tr key={p.id}>
                    <td className="max-w-[11rem] truncate py-0.5 pr-3 font-medium">
                      <span aria-hidden="true">{p.emoji}</span> {p.name}
                    </td>
                    <td className="whitespace-nowrap pr-3 text-right tabular-nums text-kb-ink2">
                      {p.monthly_limit > 0 ? euroRond(p.monthly_limit) : "—"}
                    </td>
                    {maanden.map((m, i) => {
                      const v = reeks[i] ?? 0;
                      const stap = heatStap(v, p.monthly_limit);
                      const uitleg = `${p.name}, ${maandNaam(m)}: ${euroRond(v)}${p.monthly_limit > 0 ? ` van ${euroRond(p.monthly_limit)}` : ""}${stap === 3 ? ", over de limiet" : ""}`;
                      return (
                        <td key={i} className="p-[2px]">
                          <button
                            type="button"
                            onClick={() => navigate(naar(p, m))}
                            title={uitleg}
                            aria-label={uitleg}
                            className={`block w-full min-w-[2.6rem] rounded-md py-1.5 text-center text-xs tabular-nums transition-[filter] hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-ink focus-visible:ring-offset-1 ${
                              stap === null ? "border border-kb-line text-kb-ink2" : STAP_KLASSE[stap]
                            }`}
                          >
                            {verborgen ? "••" : Math.round(v).toLocaleString("nl-NL")}
                          </button>
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap pl-3 text-right tabular-nums">
                      <span className="block font-medium">{euroRond(gemiddeldActief(reeks, actief))}</span>
                      {p.monthly_limit > 0 && (
                        <span className={`block text-[0.7rem] ${over > 0 ? "text-kb-ink" : "text-kb-ink3"}`}>{over}× over</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-kb-ink2">Klik op een vakje om dat potje in die maand te openen. Limiet is de huidige.</p>
        {voorstellen.length > 0 && (
          <button
            type="button"
            onClick={() => setAfstemmen((v) => !v)}
            aria-expanded={afstemmen}
            className="inline-flex items-center gap-1 text-sm font-medium text-kb-accent-ink hover:underline"
          >
            Limieten afstemmen op deze periode ({voorstellen.length})
            <ChevronRight className={`h-4 w-4 transition-transform ${afstemmen ? "rotate-90" : ""}`} />
          </button>
        )}
      </div>
      {afstemmen && voorstellen.length > 0 && (
        <LimietenAfstemmen voorstellen={voorstellen} householdId={householdId} klaar={() => setAfstemmen(false)} />
      )}
    </Kaart>
  );
}

function LimietenAfstemmen({
  voorstellen,
  householdId,
  klaar,
}: {
  voorstellen: Array<{ pot: BudgetPot; voorstel: { bedrag: number; maanden: number } }>;
  householdId: string;
  klaar: () => void;
}) {
  const { euroRond } = useBedragen();
  const bewaar = useBewaarPotje(householdId);
  const [gekozen, setGekozen] = useState(() => new Set(voorstellen.map((v) => v.pot.id)));
  const [bezig, setBezig] = useState(false);

  const pasAan = async () => {
    setBezig(true);
    try {
      for (const { pot, voorstel } of voorstellen.filter((v) => gekozen.has(v.pot.id))) {
        await bewaar.mutateAsync({
          id: pot.id,
          invoer: {
            name: pot.name,
            emoji: pot.emoji,
            monthly_limit: voorstel.bedrag,
            scope: pot.scope,
            kind: pot.kind,
            ...(pot.groep !== undefined ? { groep: pot.groep } : {}),
          },
        });
      }
      toast.success(gekozen.size === 1 ? "Limiet aangepast" : `${gekozen.size} limieten aangepast`);
      klaar();
    } catch (err) {
      toast.error(foutTekst(err));
    } finally {
      setBezig(false);
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-kb-line bg-kb-bg p-4">
      <p className="text-sm text-kb-ink2">
        Ik stel per potje het gemiddelde van de laatste hele maanden voor, afgerond. Vink uit wat je wilt houden.
      </p>
      <ul className="mt-3 divide-y divide-kb-sunk">
        {voorstellen.map(({ pot, voorstel }) => {
          const omhoog = voorstel.bedrag > pot.monthly_limit;
          return (
            <li key={pot.id}>
              <label className="flex cursor-pointer items-center gap-3 py-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-kb-accent"
                  checked={gekozen.has(pot.id)}
                  onChange={(e) =>
                    setGekozen((s) => {
                      const nieuw = new Set(s);
                      if (e.target.checked) nieuw.add(pot.id);
                      else nieuw.delete(pot.id);
                      return nieuw;
                    })
                  }
                />
                <span className="min-w-0 flex-1 truncate font-medium">
                  <span aria-hidden="true">{pot.emoji}</span> {pot.name}
                </span>
                <span className="tabular-nums text-kb-ink2">{euroRond(pot.monthly_limit)}</span>
                <ChevronRight className="h-3.5 w-3.5 text-kb-ink3" aria-label="wordt" />
                <span className="w-20 text-right font-medium tabular-nums">{euroRond(voorstel.bedrag)}</span>
                <span className="w-40 text-right text-xs text-kb-ink2">
                  {omhoog ? "omhoog" : "omlaag"} · gem. {voorstel.maanden} mnd
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex justify-end gap-2">
        <Knop variant="rustig" onClick={klaar}>
          Niet nu
        </Knop>
        <Knop onClick={pasAan} disabled={bezig || gekozen.size === 0}>
          {bezig ? "Bezig…" : `Pas ${gekozen.size} ${gekozen.size === 1 ? "limiet" : "limieten"} aan`}
        </Knop>
      </div>
    </div>
  );
}

// ─── onderaan ────────────────────────────────────────────────────────────────

function WeekdagKaart({ weekdag }: { weekdag: number[] }) {
  const { euroRond, verborgen } = useBedragen();
  const totaal = som(weekdag);
  const top = [...weekdag.keys()].sort((x, y) => weekdag[y] - weekdag[x]).slice(0, 2).sort((x, y) => x - y);
  const max = Math.max(...weekdag, 1);
  const B = 320;
  const H = 150;
  const kolom = (B - 16) / 7;
  const hoogte = (v: number) => (v / max) * 100;
  const deel = totaal > 0 ? Math.round(((weekdag[top[0]] + weekdag[top[1]]) / totaal) * 100) : 0;
  const naam = (i: number) => DAGEN[i];

  return (
    <Kaart className="p-5">
      <h2 className="text-[0.95rem] font-semibold">Per weekdag</h2>
      <p className="mt-0.5 text-xs text-kb-ink2">Gemiddeld per dag, zonder vaste lasten</p>
      {totaal === 0 ? (
        <p className="mt-3 text-sm text-kb-ink2">Nog geen losse uitgaven in deze periode.</p>
      ) : (
        <>
          <svg
            viewBox={`0 0 ${B} ${H}`}
            className="mt-2 h-auto w-full"
            role="img"
            aria-label={`Gemiddelde losse uitgaven per weekdag: ${weekdag.map((v, i) => `${naam(i)} ${euroRond(v)}`).join(", ")}. Het meest op ${naam(top[0])} en ${naam(top[1])}.`}
          >
            {weekdag.map((v, i) => {
              const x = 8 + kolom * i + kolom * 0.15;
              const w = kolom * 0.7;
              const y = 125 - hoogte(v);
              return (
                <g key={i}>
                  <rect x={x} y={y} width={w} height={Math.max(1, hoogte(v))} rx="4" fill={top.includes(i) ? KLEUR.accent : KLEUR.zacht} />
                  {!verborgen && (
                    <text x={x + w / 2} y={y - 5} fontSize="10" textAnchor="middle" fill="#17181c">
                      €{Math.round(v)}
                    </text>
                  )}
                  <text x={x + w / 2} y={142} fontSize="10" textAnchor="middle" fill="#7c7e85">
                    {naam(i).slice(0, 2)}
                  </text>
                </g>
              );
            })}
          </svg>
          <p className="mt-1 text-xs text-kb-ink2">
            <span className="capitalize">{naam(top[0])}</span> en {naam(top[1])} zijn samen {deel}% van een gemiddelde week.
          </p>
        </>
      )}
    </Kaart>
  );
}

function TegenpartijenKaart({ lijst, vergelijk }: { lijst: ReturnType<typeof tegenpartijTrend>; vergelijk: boolean }) {
  const { euroRond } = useBedragen();
  return (
    <Kaart className="p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[0.95rem] font-semibold">Grootste tegenpartijen</h2>
        <Link to="/budget/transacties" className="text-xs font-medium text-kb-accent-ink hover:underline">
          Transacties
        </Link>
      </div>
      {lijst.length === 0 ? (
        <p className="mt-3 text-sm text-kb-ink2">Nog geen uitgaven in deze periode.</p>
      ) : (
        <ul className="mt-2 text-sm">
          {lijst.map((t) => (
            <li key={t.naam} className="flex items-center gap-3 border-t border-kb-sunk py-2 first:border-0">
              <span className="min-w-0 flex-1 truncate font-medium">{t.naam}</span>
              <span className="shrink-0 tabular-nums text-kb-ink3">{t.aantal}×</span>
              <span className="w-16 shrink-0 text-right font-medium tabular-nums">{euroRond(t.bedrag)}</span>
              {vergelijk && (
                <span className="w-14 shrink-0 text-right text-xs">
                  {t.trend === null ? <span className="text-kb-ink3">nieuw</span> : <Trend f={t.trend} />}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {vergelijk && lijst.length > 0 && <p className="mt-2 text-xs text-kb-ink3">Verschil met de periode ervoor</p>}
    </Kaart>
  );
}

const INZICHT_ICOON: Record<KordaInzicht["soort"], { Icoon: typeof Lightbulb; kleur: string }> = {
  let_op: { Icoon: AlertTriangle, kleur: "text-kb-warn-ink" },
  goed: { Icoon: CheckCircle2, kleur: "text-kb-good-ink" },
  tip: { Icoon: Lightbulb, kleur: "text-kb-accent-ink" },
};

/**
 * What I (KordaBudget) take from this period: a few things I can see in the
 * numbers myself, then my latest insights from Korda AI.
 */
function KordaKaart({
  householdId,
  n,
  maanden,
  potjes,
  perPot,
  voorstellen,
  vastVerandering: verandering,
  weekdag,
  inkomen,
  gespaard,
}: {
  householdId: string;
  n: number;
  maanden: BudgetMonth[];
  potjes: BudgetPot[];
  perPot: Record<string, number[]>;
  voorstellen: Array<{ pot: BudgetPot; voorstel: { bedrag: number; maanden: number } }>;
  vastVerandering: ReturnType<typeof vastVerandering>;
  weekdag: number[];
  inkomen: number;
  gespaard: number;
}) {
  const { euroRond } = useBedragen();
  const { data } = useInzichten(householdId);

  const zinnen = useMemo(() => {
    const uit: string[] = [];
    const vaakOver = potjes
      .filter((p) => p.kind !== "vast" && p.monthly_limit > 0)
      .map((p) => ({ p, keer: (perPot[p.id] ?? []).filter((v) => heatStap(v, p.monthly_limit) === 3).length }))
      .sort((x, y) => y.keer - x.keer)[0];
    if (vaakOver && vaakOver.keer >= Math.max(2, Math.ceil(n / 3))) {
      const v = voorstellen.find((x) => x.pot.id === vaakOver.p.id)?.voorstel;
      uit.push(
        `${vaakOver.p.name} ging ${vaakOver.keer} van de ${n} maanden over de limiet.` +
          (v && v.bedrag > vaakOver.p.monthly_limit
            ? ` ${euroRond(v.bedrag)} past beter dan ${euroRond(vaakOver.p.monthly_limit)}.`
            : " Daar zou ik als eerste naar kijken."),
      );
    }
    if (verandering && Math.abs(verandering.verschil) >= 25)
      uit.push(
        `Je vaste lasten ${verandering.verschil > 0 ? "stegen" : "daalden"} ${euroRond(Math.abs(verandering.verschil))} per maand sinds ${korteMaand(maanden[verandering.van])}.`,
      );
    if (inkomen > 0) {
      const deel = Math.round((gespaard / inkomen) * 100);
      uit.push(
        gespaard >= 0
          ? `Je hield ${deel}% van je inkomen over: ${euroRond(gespaard)} in ${n} ${n === 1 ? "maand" : "maanden"}.`
          : `Er ging ${euroRond(-gespaard)} meer uit dan er binnenkwam. Ik help je graag zoeken waar dat zit.`,
      );
    }
    const dag = weekdag.indexOf(Math.max(...weekdag));
    if (uit.length < 3 && weekdag[dag] > 0) uit.push(`Op ${DAGEN[dag]} geef je het meest uit: gemiddeld ${euroRond(weekdag[dag])}.`);
    return uit.slice(0, 3);
  }, [potjes, perPot, voorstellen, verandering, weekdag, inkomen, gespaard, n, maanden, euroRond]);

  const ai = (data?.items ?? []).slice(0, 2);
  return (
    <div className="rounded-2xl border border-[#d6d4f6] bg-kb-accent-soft p-5">
      <p className="flex items-center gap-1.5 text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-kb-accent-ink">
        <Sparkles className="h-3.5 w-3.5" /> Wat ik uit deze periode haal
      </p>
      {zinnen.length === 0 && ai.length === 0 ? (
        <p className="mt-2 text-sm text-kb-ink2">Ik zie nog te weinig om iets zinnigs over deze periode te zeggen.</p>
      ) : (
        <ul className="mt-2.5 space-y-2 text-sm">
          {zinnen.map((z) => (
            <li key={z} className="flex gap-2">
              <span className="mt-[0.45rem] h-1.5 w-1.5 shrink-0 rounded-full bg-kb-accent" aria-hidden="true" />
              <span>{z}</span>
            </li>
          ))}
          {ai.map((i, k) => {
            const { Icoon, kleur } = INZICHT_ICOON[i.soort] ?? INZICHT_ICOON.tip;
            return (
              <li key={k} className="flex gap-2">
                <Icoon className={`mt-0.5 h-4 w-4 shrink-0 ${kleur}`} aria-hidden="true" />
                <span>
                  <span className="font-medium">{i.titel}.</span> <span className="text-kb-ink2">{i.tekst}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <Link
        to="/budget/ai"
        className="mt-4 inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-xl bg-kb-accent px-3.5 text-sm font-medium text-white hover:bg-kb-accent-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent focus-visible:ring-offset-2"
      >
        Bespreek met Korda AI <ChevronRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

