// src/pages/budget/pc/BudgetOverzichtPC.tsx — the month on a PC: not "can I spend this?" at a
// glance (that's the phone), but how the month is going, where every pot is heading, and why.
import { useMemo, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Landmark,
  Lightbulb,
  Lock,
  PiggyBank,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useBedragen } from "@/features/budget/components/Bedrag";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import {
  DubbelKaart,
  KomtEraanKaart,
  MaandAfsluiting,
  VerdelingKaart,
  VerrekenKaart,
} from "@/features/budget/components/OverzichtKaarten";
import { Meter } from "@/features/budget/components/PotMeter";
import { MaandStaven, StavenLegenda } from "@/features/budget/components/pc/MaandStaven";
import { Tegel, Trend } from "@/features/budget/components/pc/Tegel";
import { VerloopGrafiek, VerloopLegenda } from "@/features/budget/components/pc/VerloopGrafiek";
import { IcoonKnop, Kaart, Knop, MaandKiezer } from "@/features/budget/components/ui";
import { useAnalyseRegels, useAnalyseTransacties } from "@/features/budget/hooks/useAnalyse";
import { useUitgavenHistorie, useUitgavenRegels, type Huishouden } from "@/features/budget/hooks/useBudget";
import { useDoelen, useInzichten, useSchuldOverzicht, useTransacties } from "@/features/budget/hooks/useBudgetData";
import { useOverzicht, type AandachtRegel } from "@/features/budget/hooks/useOverzicht";
import {
  gemiddeldeMaand,
  gemiddeldPerDag,
  gemiddeldePerPot,
  grootsteTegenpartijen,
  maandenMetUitgaven,
  nietIngedeeld,
  opgeteldPerDag,
  periodeErvoor,
  periodeNaam,
  procent,
  periodeVan,
  potPerMaand,
  prognosePerPot,
  prognoseVoorPeriode,
  somPerPot,
  verschil,
  type Periode,
} from "@/features/budget/lib/analyse";
import {
  dagenInMaand,
  huidigeMaand,
  isZelfdeMaand,
  korteDatum,
  korteMaand,
  maandNaam,
  maandVoortgang,
  verschuifMaand,
} from "@/features/budget/lib/budget";
import { bufferMaanden, inkomenPerMaand, inkomenVan } from "@/features/budget/lib/inzicht";
import { totalen } from "@/features/budget/lib/schulden";
import type { BudgetMonth, BudgetPot, BudgetRecurring, KordaInzicht, TxMetDelen } from "@/features/budget/types";

export default function BudgetOverzichtPC() {
  const { huishouden } = useOutletContext<BudgetOutletContext>();
  const navigate = useNavigate();
  const [maand, setMaand] = useState(huidigeMaand);
  const [periode, setPeriode] = useState<Periode>("maand");
  const o = useOverzicht(huishouden, maand);
  const { hhId, potjes, ditIsNu, uitgaven, totaal } = o;

  // The three months before the one shown are "normal".
  const eerder = useMemo(() => [1, 2, 3].map((i) => verschuifMaand(maand, -i)), [maand]);
  const { data: regels = [] } = useUitgavenRegels(hhId, maand, 4);
  const { data: historie = [] } = useUitgavenHistorie(hhId, maand, 6);
  const { data: recent = [] } = useTransacties(hhId, huidigeMaand(), 4);

  const dagen = dagenInMaand(maand);
  const vandaag = ditIsNu ? new Date().getDate() : null;
  const reeks = useMemo(() => opgeteldPerDag(regels, maand), [regels, maand]);
  const gem = useMemo(() => gemiddeldPerDag(regels, eerder), [regels, eerder]);
  // The pace tile leaves fixed pots out: a mortgage on the 1st one month and
  // the 28th the next would otherwise swamp everything else.
  const losseRegels = useMemo(() => {
    const vast = new Set(potjes.filter((p) => p.kind === "vast").map((p) => p.id));
    return regels.filter((r) => !vast.has(r.pot_id));
  }, [regels, potjes]);
  const losReeks = useMemo(() => opgeteldPerDag(losseRegels, maand), [losseRegels, maand]);
  const losGem = useMemo(() => gemiddeldPerDag(losseRegels, eerder), [losseRegels, eerder]);
  const vergeleken = useMemo(() => maandenMetUitgaven(regels, eerder), [regels, eerder]);
  const prognose = useMemo(
    () => prognosePerPot(potjes, uitgaven, regels, maand, eerder),
    [potjes, uitgaven, regels, maand, eerder],
  );
  const prognoseTotaal = potjes.reduce((s, p) => s + (prognose[p.id] ?? 0), 0);
  const gemPerPot = useMemo(() => gemiddeldePerPot(historie), [historie]);

  const dag = vandaag ?? dagen;
  const totNu = losReeks[dag - 1] ?? 0;
  const normaalNu = losGem.length ? losGem[dag - 1] : null;
  const inkomen = inkomenVan(o.maandTx);
  const normaalInkomen = useMemo(() => inkomenPerMaand(recent).perMaand, [recent]);
  const netto = inkomen - totaal.uit;
  const verwachtNetto = Math.max(inkomen, normaalInkomen) - prognoseTotaal;
  const inTeDelen = useMemo(() => nietIngedeeld(o.maandTx).filter((t) => t.amount < 0), [o.maandTx]);

  const vergelijkTekst =
    vergeleken.length === 0
      ? null
      : vergeleken.length === 1
        ? korteMaand(vergeleken[0])
        : `${korteMaand(vergeleken[vergeleken.length - 1])}–${korteMaand(vergeleken[0])}`;

  // Quarter and year: the same page summed over more months. Month stays as it was.
  const p = usePeriode(hhId, periode, maand, o.gesorteerd);
  const perMaand = periode === "maand";

  return (
    <div className="mx-auto w-full max-w-[90rem] px-8 pb-14 pt-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">Overzicht</p>
          <h1 className="mt-0.5 text-[1.75rem] font-semibold capitalize leading-tight tracking-tight">
            {perMaand ? maandNaam(maand) : periodeNaam(periode, maand)}
          </h1>
          <p className="mt-1 text-sm text-kb-ink2">
            {perMaand ? (
              <>
                {vandaag ? `Dag ${vandaag} van ${dagen}` : "Afgelopen maand"}
                {vergelijkTekst && ` · vergeleken met het gemiddelde van ${vergelijkTekst}`}
              </>
            ) : (
              p.onderkop
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <PeriodeTabs periode={periode} onChange={setPeriode} />
          <div className="rounded-xl border border-kb-line bg-kb-surface">
            {perMaand ? (
              <MaandKiezer maand={maand} onChange={setMaand} />
            ) : (
              <PeriodeKiezer soort={periode} anker={maand} onChange={setMaand} />
            )}
          </div>
          <Link
            to="/budget/ai"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-kb-accent px-4 text-sm font-medium text-white transition-colors hover:bg-kb-accent-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent focus-visible:ring-offset-2"
          >
            <Sparkles className="h-4 w-4" /> Vraag Korda AI
          </Link>
        </div>
      </header>

      {!o.isLoading && potjes.length === 0 ? (
        <Kaart className="mt-8 px-6 py-14 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-kb-accent-soft text-kb-accent-ink">
            <PiggyBank className="h-6 w-6" />
          </div>
          <p className="mt-4 text-lg font-semibold tracking-tight">Verdeel je eerste maand</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-kb-ink2">
            Geef boodschappen, vaste lasten en de rest elk een potje met een limiet. Dan zie je hier hoe de
            maand loopt, waar elk potje op uitkomt en hoe het zich verhoudt tot andere maanden.
          </p>
          <Knop className="mt-6" onClick={() => navigate("/budget/potjes")}>
            Potjes instellen
          </Knop>
        </Kaart>
      ) : (
        <>
          {!perMaand ? (
            <PeriodeKerncijfers p={p} />
          ) : (
          <Kerncijfers
            ruimte={o.ruimte}
            totaal={totaal}
            tempo={o.tempo}
            totNu={totNu}
            normaalNu={normaalNu}
            dag={vandaag}
            inkomen={inkomen}
            normaalInkomen={ditIsNu ? normaalInkomen : 0}
            netto={netto}
            verwachtNetto={ditIsNu ? verwachtNetto : null}
          />
          )}

          <div className="mt-5 grid gap-5 min-[1400px]:grid-cols-[minmax(0,1fr)_20rem] min-[1400px]:items-start">
            <div className="min-w-0 space-y-5">
              {!perMaand ? (
                <PeriodeHoofd p={p} maand={maand} />
              ) : (
              <>
              <Kaart className="p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className="text-[0.95rem] font-semibold">Uitgaven deze maand, opgeteld</h2>
                  <VerloopLegenda metGemiddeld={gem.length > 0} metPrognose={ditIsNu} />
                </div>
                <div className="mt-3">
                  <VerloopGrafiek
                    maand={maand}
                    dezeMaand={reeks}
                    totDag={vandaag}
                    gemiddeld={gem}
                    limiet={totaal.limiet}
                    prognose={ditIsNu ? prognoseTotaal : null}
                  />
                </div>
              </Kaart>

              <PotjesTabel
                potjes={o.gesorteerd}
                uitgaven={uitgaven}
                prognose={prognose}
                gemiddeld={gemPerPot}
                historie={historie}
                maand={maand}
                tempo={o.tempo}
                lopend={ditIsNu}
              />

              </>
              )}

              <div className="grid gap-5 lg:grid-cols-2">
                <TegenpartijenKaart transacties={perMaand ? o.maandTx : p.tx} periode={periode} />
                <DoelenSchuldenKaart huishouden={huishouden} potjes={potjes} lasten={o.lasten} />
              </div>
            </div>

            <aside className="grid content-start gap-4 lg:grid-cols-2 min-[1400px]:grid-cols-1">
              {ditIsNu && <MaandAfsluiting huishouden={huishouden} />}
              {ditIsNu && <VerrekenKaart huishouden={huishouden} />}
              {ditIsNu && <DubbelKaart householdId={hhId} />}
              <LetOpKaart aandacht={o.aandacht} maand={maand} inTeDelen={ditIsNu ? inTeDelen : []} />
              <KomtEraanKaart aankomend={o.aankomend} />
              <InzichtenKaart householdId={hhId} />
              {perMaand && <VerdelingKaart householdId={hhId} maand={maand} potjes={potjes} uitgaven={uitgaven} />}
              {!o.heeftBank && (
                <Link
                  to="/budget/rekeningen"
                  className="flex items-center gap-3 rounded-2xl border border-kb-line bg-kb-surface p-4 hover:bg-kb-sunk/60"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-kb-accent-soft text-kb-accent-ink">
                    <Landmark className="h-4 w-4" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">ING koppelen</span>
                    <span className="block text-xs text-kb-ink2">Dan vullen de potjes zich vanzelf met je uitgaven.</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-kb-ink3" />
                </Link>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

// ─── kwartaal en jaar ────────────────────────────────────────────────────────

const sleutelVan = (m: BudgetMonth) => m.year * 100 + m.month;
const mnd = (m: BudgetMonth) => `${korteMaand(m)} ${m.year}`;
const somVan = (r: Record<string, number>, potjes: BudgetPot[]) => potjes.reduce((t, p) => t + (r[p.id] ?? 0), 0);

/**
 * A quarter or year as the overview shows it: the pots summed over its months,
 * month by month for the chart, where it's heading while it runs, and the
 * period before to compare with. Does nothing (no queries) in month view.
 */
function usePeriode(hhId: string, soort: Periode, anker: BudgetMonth, potjes: BudgetPot[]) {
  const aan = soort !== "maand";
  const { alle, maanden, lopend } = useMemo(() => periodeVan(soort, anker), [soort, anker]);
  const vorige = useMemo(() => periodeErvoor(alle), [alle]);
  const n = maanden.length;
  const lengte = alle.length;
  const eind = maanden[n - 1] ?? anker;
  // The period so far and the whole one before it (which also holds the three
  // months a running month's forecast leans on).
  const { data: regels = [] } = useAnalyseRegels(hhId, eind, aan ? lengte + n : 0);
  const { data: tx = [] } = useAnalyseTransacties(hhId, eind, aan ? n : 0);

  return useMemo(() => {
    const huidig = huidigeMaand();
    const reeksen = potPerMaand(regels, alle);
    const vorigeReeksen = potPerMaand(regels, vorige);
    const iNu = alle.findIndex((m) => isZelfdeMaand(m, huidig));
    const uitgaven = somPerPot(reeksen);
    const vorigSom = somPerPot(vorigeReeksen);
    let prognose = uitgaven;
    let prognoseMaand = 0;
    if (lopend && iNu >= 0) {
      const gedaan = Object.fromEntries(
        Object.entries(reeksen).map(([k, v]) => [k, v.reduce((t, x, i) => t + (i < n && i !== iNu ? x : 0), 0)]),
      );
      const dezeMaand = Object.fromEntries(Object.entries(reeksen).map(([k, v]) => [k, v[iNu]]));
      const eerder = [1, 2, 3].map((i) => verschuifMaand(huidig, -i));
      const pm = prognosePerPot(potjes, dezeMaand, regels, huidig, eerder);
      prognoseMaand = somVan(pm, potjes);
      const normaal = gemiddeldeMaand(potPerMaand(regels, eerder), [0, 1, 2]);
      prognose = prognoseVoorPeriode(potjes, gedaan, pm, normaal, lengte - n);
    }
    const perMaandUit = alle.map((_, i) => potjes.reduce((t, p) => t + (reeksen[p.id]?.[i] ?? 0), 0));
    const vorigPerMaand = vorige.map((_, i) => potjes.reduce((t, p) => t + (vorigeReeksen[p.id]?.[i] ?? 0), 0));
    const limietPerMaand = potjes.reduce((t, p) => t + p.monthly_limit, 0);
    // Months before the first spending (bank not linked yet) don't count for
    // the budget, the pace or "per month": they'd make the year look empty.
    const start = Math.max(0, perMaandUit.slice(0, n).findIndex((v) => v > 0));
    const telt = lengte - start;
    const uit = somVan(uitgaven, potjes);
    const vorigUit = somVan(vorigSom, potjes);
    const inkomen = inkomenVan(tx);
    const vorigNaam = soort === "kwartaal" ? "vorig kwartaal" : "vorig jaar";
    return {
      soort,
      alle,
      maanden,
      lopend,
      lengte,
      n,
      tx,
      potjes,
      uitgaven,
      prognose,
      vorigSom,
      vorigHeeft: vorigUit > 0,
      vorigNaam,
      historie: maanden.map((m, i) => ({
        maand: m,
        perPot: Object.fromEntries(Object.entries(reeksen).map(([k, v]) => [k, v[i]])),
      })),
      perMaandUit,
      verwacht: alle.map((_, i) => (i === iNu ? Math.max(0, prognoseMaand - perMaandUit[i]) : 0)),
      vorigPerMaand,
      limietPerMaand,
      start,
      telt,
      maandenMetData: Math.max(1, n - start),
      budget: limietPerMaand * telt,
      uit,
      prog: somVan(prognose, potjes),
      vorigUit,
      inkomen,
      tempo: lopend ? (n - 1 - start + maandVoortgang(huidig)) / telt : undefined,
      onderkop:
        `${mnd(alle[0])} – ${mnd(alle[lengte - 1])}` +
        (lopend ? ` · maand ${n} van ${lengte}` : "") +
        (start > 0 ? ` · gegevens vanaf ${korteMaand(alle[start])}` : "") +
        (vorigUit > 0 ? ` · vergeleken met ${vorigNaam}` : ""),
    };
  }, [regels, tx, alle, vorige, maanden, lopend, n, lengte, potjes, soort]);
}

type PeriodeData = ReturnType<typeof usePeriode>;

function PeriodeTabs({ periode, onChange }: { periode: Periode; onChange: (p: Periode) => void }) {
  const opties: Array<{ id: Periode; label: string }> = [
    { id: "maand", label: "Maand" },
    { id: "kwartaal", label: "Kwartaal" },
    { id: "jaar", label: "Jaar" },
  ];
  return (
    <div role="group" aria-label="Periode" className="flex overflow-hidden rounded-xl border border-kb-line bg-kb-surface text-sm">
      {opties.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={periode === o.id}
          onClick={() => onChange(o.id)}
          className={`min-h-[2.75rem] px-3.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-kb-accent ${
            periode === o.id ? "bg-kb-ink text-white" : "text-kb-ink2 hover:bg-kb-sunk hover:text-kb-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function PeriodeKiezer({ soort, anker, onChange }: { soort: Periode; anker: BudgetMonth; onChange: (m: BudgetMonth) => void }) {
  const stap = soort === "kwartaal" ? 3 : 12;
  const huidig = huidigeMaand();
  const volgende = verschuifMaand(anker, stap);
  const kanVerder = periodeVan(soort, volgende).maanden.length > 0;
  const nu = periodeVan(soort, anker).lopend;
  const wat = soort === "kwartaal" ? "kwartaal" : "jaar";
  return (
    <div className="flex items-center gap-0.5">
      <IcoonKnop aria-label={`Vorig ${wat}`} onClick={() => onChange(verschuifMaand(anker, -stap))}>
        <ChevronLeft className="h-5 w-5" />
      </IcoonKnop>
      <button
        type="button"
        onClick={() => onChange(huidig)}
        disabled={nu}
        title={nu ? undefined : `Terug naar dit ${wat}`}
        className="min-w-[8.5rem] rounded-lg px-2 py-1.5 text-center text-sm font-medium text-kb-ink enabled:hover:bg-kb-sunk"
      >
        {periodeNaam(soort, anker)}
      </button>
      <IcoonKnop
        aria-label={`Volgend ${wat}`}
        disabled={!kanVerder}
        onClick={() => onChange(sleutelVan(volgende) > sleutelVan(huidig) ? huidig : volgende)}
      >
        <ChevronRight className="h-5 w-5" />
      </IcoonKnop>
    </div>
  );
}

function PeriodeKerncijfers({ p }: { p: PeriodeData }) {
  const { euroRond } = useBedragen();
  const wat = p.soort === "kwartaal" ? "kwartaal" : "jaar";
  const over = p.budget - (p.lopend ? p.prog : p.uit);
  const netto = p.inkomen - p.uit;
  const deel = p.budget > 0 ? Math.round((p.uit / p.budget) * 100) : 0;
  const gemPerMaand = p.lopend ? p.prog / p.telt : p.uit / p.maandenMetData;
  // Before the bank was linked a month is empty; it says nothing about a normal month.
  const vorigGem = p.vorigUit / Math.max(1, p.vorigPerMaand.filter((v) => v > 0).length);
  return (
    <section aria-label="Kerncijfers" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
      <Tegel
        donker
        label={p.lopend ? (over < 0 ? "Verwacht tekort" : "Verwacht over") : over < 0 ? "Te veel uitgegeven" : "Over gebleven"}
        waarde={euroRond(Math.abs(over))}
        onder={
          p.lopend
            ? `verwacht ${euroRond(p.prog)} uitgegeven aan het eind van het ${wat}, budget ${euroRond(p.budget)}`
            : `van een budget van ${euroRond(p.budget)}`
        }
      />
      <Tegel
        label="Uitgegeven"
        waarde={euroRond(p.uit)}
        onder={
          <>
            {deel}% van {euroRond(p.budget)}
            {p.tempo !== undefined && ` · ${Math.round(p.tempo * 100)}% van het ${wat} om`}
          </>
        }
      />
      <Tegel
        label="Per maand"
        waarde={euroRond(gemPerMaand)}
        onder={
          p.vorigHeeft ? (
            <Trend f={verschil(gemPerMaand, vorigGem)} achter={`vs ${p.vorigNaam}${p.lopend ? ", verwacht" : ""}`} />
          ) : (
            `gemiddeld${p.lopend ? ", verwacht" : ""} · nog geen ${p.vorigNaam} om mee te vergelijken`
          )
        }
      />
      <Tegel
        label="Inkomen"
        waarde={euroRond(p.inkomen)}
        onder={`${p.lopend ? "binnen tot nu · " : ""}${euroRond(p.inkomen / p.maandenMetData)} per maand`}
      />
      <Tegel
        label="Over na uitgaven"
        waarde={`${netto < 0 ? "−" : ""}${euroRond(Math.abs(netto))}`}
        onder={p.inkomen > 0 ? `${Math.round((netto / p.inkomen) * 100)}% van het inkomen${p.lopend ? " tot nu" : ""}` : "geen inkomen gemarkeerd"}
      />
    </section>
  );
}

function PeriodeHoofd({ p, maand }: { p: PeriodeData; maand: BudgetMonth }) {
  const { euroRond } = useBedragen();
  const geschaald = useMemo(() => p.potjes.map((x) => ({ ...x, monthly_limit: x.monthly_limit * p.telt })), [p.potjes, p.telt]);
  const wat = p.soort === "kwartaal" ? "kwartaal" : "jaar";
  const gemaakt = p.perMaandUit.slice(0, p.n);
  const boven = gemaakt.filter((v) => p.limietPerMaand > 0 && v > p.limietPerMaand).length;
  return (
    <>
      <Kaart className="p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-[0.95rem] font-semibold">Uitgaven per maand</h2>
          <StavenLegenda
            staven={[{ naam: "Uitgegeven", kleur: "#3d3bd4", verwacht: p.lopend }]}
            ervoor={p.vorigHeeft ? `Zelfde maand ${p.vorigNaam}` : null}
            grens="Budget per maand"
          />
        </div>
        <div className="mt-3">
          <MaandStaven
            maanden={p.alle}
            staven={[{ naam: "Uitgegeven", kleur: "#3d3bd4", waarden: p.perMaandUit, verwacht: p.lopend ? p.verwacht : undefined }]}
            ervoor={p.vorigHeeft ? { naam: p.vorigNaam.replace(/^v/, "V"), waarden: p.vorigPerMaand } : null}
            grens={{ naam: "budget", waarde: p.limietPerMaand }}
            label={
              `Uitgaven per maand in dit ${wat}: ${gemaakt.map((v, i) => `${korteMaand(p.alle[i])} ${euroRond(v)}`).join(", ")}` +
              `. Budget ${euroRond(p.limietPerMaand)} per maand, ${boven} ${boven === 1 ? "maand" : "maanden"} erboven` +
              (p.lopend ? `, verwacht ${euroRond(p.prog)} over het hele ${wat}.` : ".")
            }
          />
        </div>
      </Kaart>
      <PotjesTabel
        potjes={geschaald}
        uitgaven={p.uitgaven}
        prognose={p.prognose}
        gemiddeld={p.vorigHeeft ? p.vorigSom : {}}
        historie={p.historie}
        maand={maand}
        tempo={p.tempo}
        lopend={p.lopend}
        labels={{
          normaal: `T.o.v. ${p.vorigNaam}`,
          normaalUitleg: `Vergeleken met het hele ${p.vorigNaam}`,
          reeks: "Per maand",
          reeksNaam: `per maand dit ${wat}`,
          tijd: wat,
        }}
      />
    </>
  );
}

// ─── kerncijfers ─────────────────────────────────────────────────────────────

function Kerncijfers({
  ruimte,
  totaal,
  tempo,
  totNu,
  normaalNu,
  dag,
  inkomen,
  normaalInkomen,
  netto,
  verwachtNetto,
}: {
  ruimte: ReturnType<typeof useOverzicht>["ruimte"];
  totaal: { limiet: number; uit: number; over: number };
  tempo?: number;
  totNu: number;
  normaalNu: number | null;
  dag: number | null;
  inkomen: number;
  normaalInkomen: number;
  netto: number;
  verwachtNetto: number | null;
}) {
  const { euroRond } = useBedragen();
  const t = verschil(totNu, normaalNu);
  const deel = totaal.limiet > 0 ? Math.round((totaal.uit / totaal.limiet) * 100) : 0;
  return (
    <section aria-label="Kerncijfers" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
      {ruimte.perDag !== null ? (
        <Tegel
          donker
          label="Veilig per dag"
          waarde={euroRond(ruimte.perDag)}
          onder={
            <>
              {euroRond(ruimte.vrij)} vrij · nog {ruimte.dagen} {ruimte.dagen === 1 ? "dag" : "dagen"}
              {ruimte.gereserveerd > 0 && ` · ${euroRond(ruimte.gereserveerd)} gereserveerd`}
            </>
          }
        />
      ) : (
        <Tegel
          donker
          label={totaal.over < 0 ? "Te veel uitgegeven" : "Over gebleven"}
          waarde={euroRond(Math.abs(totaal.over))}
          onder={`van een budget van ${euroRond(totaal.limiet)}`}
        />
      )}
      <Tegel
        label="Uitgegeven"
        waarde={euroRond(totaal.uit)}
        onder={
          <>
            {deel}% van {euroRond(totaal.limiet)}
            {tempo !== undefined && ` · ${Math.round(tempo * 100)}% van de maand om`}
          </>
        }
      />
      <Tegel
        label="Losse uitgaven"
        waarde={t === null ? "—" : procent(t)}
        onder={
          t === null ? (
            "Nog geen eerdere maanden om mee te vergelijken"
          ) : (
            <span className="inline-flex items-center gap-1">
              {t > 0.05 ? (
                <TrendingUp className="h-3.5 w-3.5 text-kb-warn-ink" />
              ) : t < -0.05 ? (
                <TrendingDown className="h-3.5 w-3.5 text-kb-good-ink" />
              ) : null}
              {euroRond(totNu)} {dag ? `tot dag ${dag}` : "die maand"}, normaal {euroRond(normaalNu!)} · zonder vaste lasten
            </span>
          )
        }
      />
      <Tegel
        label="Inkomen"
        waarde={euroRond(inkomen)}
        onder={normaalInkomen > 0 ? `normaal ${euroRond(normaalInkomen)} per maand` : dag ? "binnen tot nu" : "die maand"}
      />
      <Tegel
        label="Over na uitgaven"
        waarde={`${netto < 0 ? "−" : ""}${euroRond(Math.abs(netto))}`}
        onder={
          verwachtNetto !== null
            ? `verwacht ${verwachtNetto < 0 ? "−" : ""}${euroRond(Math.abs(verwachtNetto))} aan het eind van de maand`
            : inkomen > 0
              ? `${Math.round((netto / inkomen) * 100)}% van het inkomen`
              : "geen inkomen gemarkeerd"
        }
      />
    </section>
  );
}

// ─── potjes ──────────────────────────────────────────────────────────────────

function Sparklijn({ waarden, label }: { waarden: number[]; label: string }) {
  if (waarden.length < 2) return null;
  const max = Math.max(...waarden, 1);
  const p = waarden.map((v, i) => [4 + (i / (waarden.length - 1)) * 64, 18 - (v / max) * 14] as const);
  const [lx, ly] = p[p.length - 1];
  return (
    <svg width="60" height="22" viewBox="0 0 72 22" preserveAspectRatio="none" role="img" aria-label={label}>
      <polyline points={p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="none" stroke="#7c7e85" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx={lx} cy={ly} r="2.25" fill="#3d3bd4" />
    </svg>
  );
}

function StatusLabel({ pot, uit }: { pot: BudgetPot; uit: number }) {
  const { euroRond } = useBedragen();
  const rest = pot.monthly_limit - uit;
  if (pot.kind === "vast") {
    if (rest < 0)
      return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-kb-crit-soft px-2 py-0.5 text-[0.68rem] font-semibold text-kb-crit-ink">
          <AlertOctagon className="h-3 w-3" /> {euroRond(-rest)} meer dan gepland
        </span>
      );
    return <span className="rounded-full bg-kb-sunk px-2 py-0.5 text-[0.68rem] font-medium text-kb-ink2">Vast</span>;
  }
  if (rest < 0)
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-kb-crit-soft px-2 py-0.5 text-[0.68rem] font-semibold text-kb-crit-ink">
        <AlertOctagon className="h-3 w-3" /> {euroRond(-rest)} over
      </span>
    );
  if (uit >= pot.monthly_limit * 0.8 && pot.monthly_limit > 0)
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-kb-warn-soft px-2 py-0.5 text-[0.68rem] font-semibold text-kb-warn-ink">
        <AlertTriangle className="h-3 w-3" /> Bijna op
      </span>
    );
  return null;
}

function PotjesTabel({
  potjes,
  uitgaven,
  prognose,
  gemiddeld,
  historie,
  maand,
  tempo,
  lopend,
  labels = {
    normaal: "T.o.v. normaal",
    normaalUitleg: "Vergeleken met een gemiddelde maand van de drie ervoor",
    reeks: "6 mnd",
    reeksNaam: "laatste zes maanden",
    tijd: "maand",
  },
}: {
  potjes: BudgetPot[];
  uitgaven: Record<string, number>;
  prognose: Record<string, number>;
  gemiddeld: Record<string, number>;
  historie: Array<{ maand: BudgetMonth; perPot: Record<string, number> }>;
  maand: BudgetMonth;
  tempo?: number;
  lopend: boolean;
  /** Quarter and year compare with the period before and show its months. */
  labels?: { normaal: string; normaalUitleg: string; reeks: string; reeksNaam: string; tijd: string };
}) {
  const { euroRond, euro } = useBedragen();
  const navigate = useNavigate();
  const heeftGem = Object.keys(gemiddeld).length > 0;
  const som = (r: Record<string, number>) => potjes.reduce((s, p) => s + (r[p.id] ?? 0), 0);
  const limiet = potjes.reduce((s, p) => s + p.monthly_limit, 0);
  const uit = som(uitgaven);
  const prog = som(prognose);
  const gemTotaal = heeftGem ? som(gemiddeld) : null;
  const totaalVerschil = verschil(prog, gemTotaal);
  const th = "px-2.5 py-2.5 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-kb-ink2 whitespace-nowrap";
  const td = "px-2.5 py-3 text-right tabular-nums whitespace-nowrap";

  return (
    <Kaart className="overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pb-2 pt-4">
        <h2 className="text-[0.95rem] font-semibold">Potjes</h2>
        <p className="text-xs text-kb-ink2">
          {tempo !== undefined && "Het streepje is waar je zou zitten bij gelijkmatig uitgeven · "}
          <Link to="/budget/potjes" className="font-medium text-kb-accent-ink hover:underline">
            Potjes beheren
          </Link>
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-kb-line">
              <th className={`${th} pl-5 text-left`}>Potje</th>
              <th className={`${th} text-right`}>Uitgegeven</th>
              <th className={`${th} w-28 text-left`}>Verbruik</th>
              <th className={`${th} text-right`}>Over</th>
              <th className={`${th} text-right`} title={lopend ? "Waar het potje op uitkomt: wat er al uit ging plus wat er normaal de rest van de maand bij komt" : undefined}>
                {lopend ? "Verwacht" : "Eindstand"}
              </th>
              <th className={`${th} text-right`} title={labels.normaalUitleg}>
                {labels.normaal}
              </th>
              <th className={`${th} pr-5 text-right`}>{labels.reeks}</th>
            </tr>
          </thead>
          <tbody>
            {potjes.map((p) => {
              const u = uitgaven[p.id] ?? 0;
              const rest = p.monthly_limit - u;
              const v = verschil(prognose[p.id] ?? 0, gemiddeld[p.id]);
              const reeks = historie.map((h) => h.perPot[p.id] ?? 0);
              const tegroot = (prognose[p.id] ?? 0) > p.monthly_limit + 0.5 && p.kind !== "vast";
              return (
                <tr
                  key={p.id}
                  onClick={() => navigate(`/budget/potjes/${p.id}`)}
                  className="cursor-pointer border-b border-kb-sunk transition-colors last:border-0 hover:bg-kb-sunk/50"
                >
                  <td className="py-3 pl-5 pr-3">
                    <Link
                      to={`/budget/potjes/${p.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-2.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
                    >
                      <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-kb-sunk text-sm">
                        {p.emoji}
                      </span>
                      <span className="font-medium">{p.name}</span>
                      {p.scope === "personal" && (
                        <span title="Alleen jij ziet dit potje">
                          <Lock className="h-3 w-3 text-kb-ink3" aria-label="Alleen jij" />
                        </span>
                      )}
                      <StatusLabel pot={p} uit={u} />
                    </Link>
                  </td>
                  <td className={`${td} py-2`}>
                    <span className="block font-medium">{euroRond(u)}</span>
                    <span className="block text-xs text-kb-ink3">van {euroRond(p.monthly_limit)}</span>
                  </td>
                  <td className="px-3 py-3">
                    <Meter
                      uitgegeven={u}
                      limiet={p.monthly_limit}
                      tempo={tempo}
                      vast={p.kind === "vast"}
                      label={`${p.name}: ${euro(u)} van ${euroRond(p.monthly_limit)}`}
                    />
                  </td>
                  <td className={`${td} ${rest < 0 ? "font-medium text-kb-crit-ink" : ""}`}>
                    {rest < 0 ? `−${euroRond(-rest)}` : euroRond(rest)}
                  </td>
                  <td className={`${td} ${tegroot ? "font-medium text-kb-warn-ink" : ""}`} title={tegroot ? "Komt naar verwachting boven de limiet" : undefined}>
                    {tegroot && <AlertTriangle className="mr-1 inline h-3.5 w-3.5 -translate-y-px" aria-label="Boven de limiet" />}
                    {euroRond(prognose[p.id] ?? 0)}
                  </td>
                  <td className={`${td} ${v === null ? "text-kb-ink3" : v > 0.05 ? "text-kb-warn-ink" : v < -0.05 ? "text-kb-good-ink" : "text-kb-ink2"}`}>
                    {v === null ? "—" : procent(v)}
                  </td>
                  <td className="py-2 pl-3 pr-5 text-right">
                    <span className="inline-block">
                      <Sparklijn
                        waarden={reeks}
                        label={`${p.name}, ${labels.reeksNaam}: ${historie.map((h, i) => `${korteMaand(h.maand)} ${euroRond(reeks[i])}`).join(", ")}`}
                      />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-kb-line bg-kb-sunk/40 font-semibold">
              <td className="py-3 pl-5 pr-3">Totaal</td>
              <td className={`${td} py-2`}>
                <span className="block">{euroRond(uit)}</span>
                <span className="block text-xs font-normal text-kb-ink3">van {euroRond(limiet)}</span>
              </td>
              <td className="px-3 py-3 text-xs font-normal text-kb-ink2">
                {limiet > 0 && `${Math.round((uit / limiet) * 100)}%`}
                {tempo !== undefined && ` · ${labels.tijd} ${Math.round(tempo * 100)}%`}
              </td>
              <td className={`${td} ${limiet - uit < 0 ? "text-kb-crit-ink" : ""}`}>
                {limiet - uit < 0 ? `−${euroRond(uit - limiet)}` : euroRond(limiet - uit)}
              </td>
              <td className={`${td} ${prog > limiet + 0.5 ? "text-kb-warn-ink" : ""}`}>{euroRond(prog)}</td>
              <td className={`${td} ${totaalVerschil === null ? "text-kb-ink3" : totaalVerschil > 0.05 ? "text-kb-warn-ink" : totaalVerschil < -0.05 ? "text-kb-good-ink" : "text-kb-ink2"}`}>
                {totaalVerschil === null ? "—" : procent(totaalVerschil)}
              </td>
              <td className="pr-5" />
            </tr>
          </tfoot>
        </table>
      </div>
    </Kaart>
  );
}

// ─── onder de tabel ──────────────────────────────────────────────────────────

function TegenpartijenKaart({ transacties, periode = "maand" }: { transacties: TxMetDelen[]; periode?: Periode }) {
  const { euroRond } = useBedragen();
  const lijst = useMemo(() => grootsteTegenpartijen(transacties, 6), [transacties]);
  const max = lijst[0]?.bedrag ?? 1;
  return (
    <Kaart className="p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[0.95rem] font-semibold">Waar het geld heen ging</h2>
        <Link to="/budget/transacties" className="text-xs font-medium text-kb-accent-ink hover:underline">
          Alle transacties
        </Link>
      </div>
      {lijst.length === 0 ? (
        <p className="mt-3 text-sm text-kb-ink2">
          Nog geen uitgaven {periode === "maand" ? "deze maand" : periode === "kwartaal" ? "dit kwartaal" : "dit jaar"}.
        </p>
      ) : (
        <ul className="mt-2">
          {lijst.map((t) => (
            <li key={t.naam} className="flex items-center gap-3 border-t border-kb-sunk py-2 text-sm first:border-0">
              <span className="min-w-0 flex-1 truncate">
                <span className="font-medium">{t.naam}</span>
                <span className="text-kb-ink3"> · {t.aantal}×</span>
              </span>
              <span className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-kb-sunk" aria-hidden="true">
                <span className="block h-full rounded-full bg-kb-accent" style={{ width: `${(t.bedrag / max) * 100}%` }} />
              </span>
              <span className="w-16 shrink-0 text-right font-medium tabular-nums">{euroRond(t.bedrag)}</span>
            </li>
          ))}
        </ul>
      )}
    </Kaart>
  );
}

function Balk({ deel, klasse }: { deel: number; klasse: string }) {
  return (
    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-kb-sunk" aria-hidden="true">
      <span className={`block h-full rounded-full ${klasse}`} style={{ width: `${Math.min(1, Math.max(0, deel)) * 100}%` }} />
    </span>
  );
}

function DoelenSchuldenKaart({ huishouden, potjes, lasten }: { huishouden: Huishouden; potjes: BudgetPot[]; lasten: BudgetRecurring[] }) {
  const { euroRond } = useBedragen();
  const hhId = huishouden.household.id;
  const { data: doelen = [] } = useDoelen(hhId);
  const { actief, standen, plan } = useSchuldOverzicht(hhId);
  const buffer = bufferMaanden(huishouden.household.savings_balance, potjes, lasten);
  const schuld = totalen(standen);
  const leeg = doelen.length === 0 && buffer.maanden === null && actief.length === 0;

  return (
    <Kaart className="p-5">
      <h2 className="text-[0.95rem] font-semibold">Doelen en schulden</h2>
      {leeg ? (
        <p className="mt-3 text-sm text-kb-ink2">
          Nog geen doelen of schulden.{" "}
          <Link to="/budget/doelen" className="font-medium text-kb-accent-ink hover:underline">
            Stel een spaardoel in
          </Link>
        </p>
      ) : (
        <div className="mt-3 space-y-4">
          {doelen.slice(0, 3).map((d) => (
            <Link key={d.id} to="/budget/doelen" className="block rounded-lg hover:bg-kb-sunk/40">
              <span className="flex justify-between gap-3 text-sm">
                <span className="truncate font-medium">
                  {d.emoji} {d.name}
                </span>
                <span className="shrink-0 tabular-nums text-kb-ink2">
                  {euroRond(d.saldo)} / {euroRond(d.target)}
                </span>
              </span>
              <Balk deel={d.target > 0 ? d.saldo / d.target : 0} klasse="bg-kb-sparen" />
            </Link>
          ))}
          {buffer.maanden !== null && (
            <Link to="/budget/doelen" className="block rounded-lg hover:bg-kb-sunk/40">
              <span className="flex justify-between gap-3 text-sm">
                <span className="font-medium">Buffer</span>
                <span className="tabular-nums text-kb-ink2">
                  {buffer.maanden.toLocaleString("nl-NL", { maximumFractionDigits: 1 })} maanden
                </span>
              </span>
              <Balk deel={buffer.maanden / 3} klasse="bg-kb-sparen" />
              <span className="mt-1 block text-xs text-kb-ink2">Vaste lasten van {euroRond(buffer.perMaand)} per maand, doel 3 maanden</span>
            </Link>
          )}
          {actief.length > 0 && (
            <Link to="/budget/schulden" className="block rounded-lg hover:bg-kb-sunk/40">
              <span className="flex justify-between gap-3 text-sm">
                <span className="font-medium">Schulden</span>
                <span className="tabular-nums text-kb-ink2">{euroRond(schuld.rest)} open</span>
              </span>
              {schuld.origineel > 0 && <Balk deel={1 - schuld.rest / schuld.origineel} klasse="bg-kb-accent" />}
              <span className="mt-1 block text-xs text-kb-ink2">
                {plan.eind ? `Schuldenvrij in ${korteMaand(plan.eind)} ${plan.eind.year}` : "Bij deze aflossing niet af te lossen"}
                {schuld.nogTeBetalen > 0.005 && ` · deze maand nog ${euroRond(schuld.nogTeBetalen)}`}
              </span>
            </Link>
          )}
        </div>
      )}
    </Kaart>
  );
}

// ─── rechterkolom ────────────────────────────────────────────────────────────

function LetOpKaart({ aandacht, maand, inTeDelen }: { aandacht: AandachtRegel[]; maand: BudgetMonth; inTeDelen: TxMetDelen[] }) {
  const { euro, euroRond } = useBedragen();
  if (aandacht.length === 0 && inTeDelen.length === 0) return null;
  const rijen = aandacht.slice(0, 4).map((r) => {
    const rest = r.pot.monthly_limit - r.uit;
    const [Icoon, kleur, tekst] =
      r.status === "over"
        ? [AlertOctagon, "bg-kb-crit-soft text-kb-crit-ink", `${euro(-rest)} over de limiet`]
        : r.status === "bijna"
          ? [AlertTriangle, "bg-kb-warn-soft text-kb-warn-ink", rest < 0.005 ? "Helemaal op" : `Bijna op · nog ${euro(rest)}`]
          : [TrendingUp, "bg-kb-warn-soft text-kb-warn-ink", `Leeg op ${korteDatum(maand, r.opDag!)} bij dit tempo`];
    return { id: r.pot.id, naar: `/budget/potjes/${r.pot.id}`, Icoon, kleur, titel: `${r.pot.emoji} ${r.pot.name}`, tekst };
  });
  if (inTeDelen.length > 0)
    rijen.push({
      id: "indelen",
      naar: "/budget/indelen",
      Icoon: Inbox,
      kleur: "bg-kb-accent-soft text-kb-accent-ink",
      titel: `${inTeDelen.length} ${inTeDelen.length === 1 ? "betaling" : "betalingen"} nog niet ingedeeld`,
      tekst: `${euroRond(inTeDelen.reduce((s, t) => s - t.amount, 0))} telt nog niet mee in de potjes`,
    });
  return (
    <Kaart className="overflow-hidden">
      <p className="px-4 pb-1 pt-4 text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">Let op</p>
      <ul>
        {rijen.map((r) => (
          <li key={r.id}>
            <Link to={r.naar} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-kb-sunk/60">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${r.kleur}`}>
                <r.Icoon className="h-4 w-4" strokeWidth={2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{r.titel}</span>
                <span className="block text-xs text-kb-ink2">{r.tekst}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-kb-ink3" />
            </Link>
          </li>
        ))}
      </ul>
    </Kaart>
  );
}

const INZICHT_ICOON: Record<KordaInzicht["soort"], { Icoon: typeof Lightbulb; kleur: string }> = {
  let_op: { Icoon: AlertTriangle, kleur: "text-kb-warn-ink" },
  goed: { Icoon: CheckCircle2, kleur: "text-kb-good-ink" },
  tip: { Icoon: Lightbulb, kleur: "text-kb-accent-ink" },
};

function InzichtenKaart({ householdId }: { householdId: string }) {
  const { data } = useInzichten(householdId);
  const items = data?.items ?? [];
  return (
    <div className="rounded-2xl border border-[#d6d4f6] bg-kb-accent-soft p-4">
      <p className="flex items-center gap-1.5 text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-kb-accent-ink">
        <Sparkles className="h-3.5 w-3.5" /> Korda AI ziet
      </p>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-kb-ink2">Ik heb nog geen inzichten voor deze maand. Vraag me iets over je geld.</p>
      ) : (
        <ul className="mt-2.5 space-y-3">
          {items.slice(0, 3).map((i, n) => {
            const { Icoon, kleur } = INZICHT_ICOON[i.soort] ?? INZICHT_ICOON.tip;
            return (
              <li key={n} className="flex gap-2.5 text-sm">
                <Icoon className={`mt-0.5 h-4 w-4 shrink-0 ${kleur}`} />
                <span>
                  <span className="block font-medium">{i.titel}</span>
                  <span className="block text-kb-ink2">{i.tekst}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <Link to="/budget/ai" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-kb-accent-ink hover:underline">
        Praat verder met Korda AI <ChevronRight className="h-4 w-4" />
      </Link>
    </div>
  );
}
