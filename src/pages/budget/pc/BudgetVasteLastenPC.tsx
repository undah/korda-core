// src/pages/budget/pc/BudgetVasteLastenPC.tsx — fixed costs on a PC: a calendar of when each
// one goes out and whether it did, every cost per month and per year with its price changes,
// the coming year month by month, and what the app spotted in your transactions.
import { useMemo, useState, type ReactNode } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  Lock,
  Plus,
  Radar,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useBedragen } from "@/features/budget/components/Bedrag";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { Kaart, Knop, MaandKiezer, foutTekst } from "@/features/budget/components/ui";
import { usePotjes } from "@/features/budget/hooks/useBudget";
import {
  useBewaarVasteLast,
  useMarkeerBekeken,
  useNieuwePrijs,
  useSchuldOverzicht,
  useTransacties,
  useVasteLasten,
} from "@/features/budget/hooks/useBudgetData";
import {
  WEEKDAGEN,
  lastenPerMaand,
  maandStand,
  prijsWijziging,
  vasteLastenTotalen,
  vervalKalender,
  vervalStand,
  type VervalStand,
} from "@/features/budget/lib/analysePotjes";
import { dagenInMaand, huidigeMaand, isZelfdeMaand, korteMaand, maandGrenzen, maandNaam } from "@/features/budget/lib/budget";
import {
  herkenVasteLasten,
  jaarBedrag,
  komtEraan,
  maandBedrag,
  vasteLastenDezeMaand,
  type Aankomend,
  type VasteLastStatus,
} from "@/features/budget/lib/inzicht";
import { SchuldLabel } from "@/features/budget/components/OverzichtKaarten";
import type { BudgetRecurring } from "@/features/budget/types";
import { VasteLastSheet } from "../BudgetVasteLasten";

const HALFJAAR = 182 * 86400000;
const MAANDEN = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

/** How each state looks: always an icon and a word, never colour alone. */
const STAND: Record<Exclude<VervalStand, "geen">, { label: string; Icoon: typeof Check; chip: string; tekst: string }> = {
  betaald: { label: "Betaald", Icoon: CircleCheck, chip: "bg-kb-sunk text-kb-ink2", tekst: "text-kb-good-ink" },
  komt: { label: "Komt nog", Icoon: CalendarClock, chip: "bg-kb-accent-soft text-kb-accent-ink", tekst: "text-kb-ink2" },
  laat: { label: "Nog niet gezien", Icoon: AlertTriangle, chip: "bg-kb-warn-soft text-kb-warn-ink", tekst: "text-kb-warn-ink" },
  niet_gezien: { label: "Niet gevonden", Icoon: CircleDashed, chip: "bg-kb-sunk text-kb-ink2", tekst: "text-kb-ink2" },
};

export default function BudgetVasteLastenPC() {
  const { huishouden } = useOutletContext<BudgetOutletContext>();
  const hhId = huishouden.household.id;
  const { euroRond } = useBedragen();
  const nu = useMemo(() => huidigeMaand(), []);
  const [maand, setMaand] = useState(nu);
  const ditIsNu = isZelfdeMaand(maand, nu);
  const { data: lasten = [], isLoading } = useVasteLasten(hhId);
  const { data: potjes = [] } = usePotjes(hhId);
  // Four months up to today: for recognising new ones and this month's status.
  const { data: tx4 = [] } = useTransacties(hhId, nu, 4);
  // Another month only when one is picked.
  const { data: txAnders = [] } = useTransacties(ditIsNu ? undefined : hhId, maand, 1);
  const [sheet, setSheet] = useState<{ open: boolean; last?: BudgetRecurring }>({ open: false });

  const vanNu = maandGrenzen(nu).van;
  const statussenNu = useMemo(
    () => vasteLastenDezeMaand(lasten, tx4.filter((t) => t.booked_on >= vanNu), nu),
    [lasten, tx4, vanNu, nu],
  );
  const statussen = useMemo(
    () => (ditIsNu ? statussenNu : vasteLastenDezeMaand(lasten, txAnders, maand)),
    [ditIsNu, statussenNu, lasten, txAnders, maand],
  );
  const stand = useMemo(() => maandStand(statussen, maand), [statussen, maand]);
  const herkend = useMemo(() => herkenVasteLasten(tx4, lasten), [tx4, lasten]);
  const totalen = useMemo(() => vasteLastenTotalen(lasten), [lasten]);
  const prijsNieuw = statussenNu.filter((s) => s.nieuwePrijs !== null);
  // Debt payments still due this month: not fixed costs, but they go out of the same account.
  const { standen: schulden } = useSchuldOverzicht(hhId);
  const schuldenNog = useMemo(
    () => (ditIsNu ? komtEraan(statussenNu, schulden).filter((a) => a.soort === "schuld") : []),
    [ditIsNu, statussenNu, schulden],
  );
  const nakijken = lasten.filter(
    (l) => l.is_subscription && (!l.reviewed_at || Date.now() - new Date(l.reviewed_at).getTime() > HALFJAAR),
  );
  const openen = (last: BudgetRecurring) => setSheet({ open: true, last });

  return (
    <div className="mx-auto w-full max-w-[90rem] px-8 pb-14 pt-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">Vaste lasten</p>
          <h1 className="mt-0.5 text-[1.75rem] font-semibold leading-tight tracking-tight">
            {lasten.length > 0 ? `${euroRond(totalen.maand)} per maand` : "Wat elke maand terugkomt"}
          </h1>
          <p className="mt-1 text-sm text-kb-ink2">
            {lasten.length > 0
              ? `${euroRond(totalen.jaar)} per jaar · ${lasten.length} vaste lasten, waarvan ${totalen.aboAantal} ${totalen.aboAantal === 1 ? "abonnement" : "abonnementen"}`
              : "Huur, energie en abonnementen, en wanneer ze afgaan."}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-kb-line bg-kb-surface">
            <MaandKiezer maand={maand} onChange={setMaand} />
          </div>
          <Knop onClick={() => setSheet({ open: true })}>
            <Plus className="h-4 w-4" /> Toevoegen
          </Knop>
        </div>
      </header>

      {!isLoading && lasten.length === 0 && herkend.length === 0 ? (
        <Kaart className="mt-8 px-6 py-14 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-kb-accent-soft text-kb-accent-ink">
            <CalendarClock className="h-6 w-6" />
          </div>
          <p className="mt-4 text-lg font-semibold tracking-tight">Nog geen vaste lasten</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-kb-ink2">
            Voeg huur, energie en abonnementen toe. Na het koppelen van ING herkent de app ze ook zelf. Dan zie je hier
            wanneer alles afgaat, of het betaald is, en hoor je het als iets duurder wordt.
          </p>
          <Knop className="mt-6" onClick={() => setSheet({ open: true })}>
            <Plus className="h-4 w-4" /> Vaste last toevoegen
          </Knop>
        </Kaart>
      ) : (
        <>
          <section aria-label="Kerncijfers" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
            <Tegel donker label="Per maand" waarde={euroRond(totalen.maand)} onder="jaarlijkse over 12 maanden verdeeld" />
            <Tegel label="Per jaar" waarde={euroRond(totalen.jaar)} onder={`${lasten.length} vaste lasten`} />
            <Tegel
              label="Abonnementen"
              waarde={euroRond(totalen.aboJaar)}
              onder={`per jaar · ${totalen.aboAantal} ${totalen.aboAantal === 1 ? "abonnement" : "abonnementen"}`}
            />
            <Tegel
              label={`Betaald in ${korteMaand(maand)}`}
              waarde={euroRond(stand.betaald)}
              onder={`${stand.betaaldAantal} van ${stand.betaaldAantal + stand.openAantal} gezien in je transacties`}
            />
            <Tegel
              label={ditIsNu ? "Komt nog" : "Niet gevonden"}
              waarde={euroRond(stand.open)}
              onder={
                stand.laat > 0 ? (
                  <span className="inline-flex items-center gap-1 font-medium text-kb-warn-ink">
                    <AlertTriangle className="h-3.5 w-3.5" /> {stand.laat} over de datum, nog niet gezien
                  </span>
                ) : (
                  `${stand.openAantal} ${stand.openAantal === 1 ? "betaling" : "betalingen"}`
                )
              }
            />
          </section>

          <div className="mt-5 grid gap-5 min-[1640px]:grid-cols-[minmax(0,1fr)_21rem] min-[1640px]:items-start">
            <div className="min-w-0 space-y-5">
              <Kalender statussen={statussen} maand={maand} onOpen={openen} />
              <LastenTabel lasten={lasten} statussen={statussen} maand={maand} potjes={potjes} onOpen={openen} />
              <KomendJaar lasten={lasten} />
            </div>

            <aside className="grid content-start gap-4 lg:grid-cols-2 min-[1640px]:grid-cols-1">
              {schuldenNog.length > 0 && <SchuldenNogKaart aankomend={schuldenNog} maand={maand} />}
              {prijsNieuw.length > 0 && <PrijsKaart statussen={prijsNieuw} />}
              {herkend.length > 0 && <HerkendKaart householdId={hhId} herkend={herkend} />}
              {nakijken.length > 0 && <RadarKaart lasten={nakijken} onOpzeggen={openen} />}
              {prijsNieuw.length === 0 && herkend.length === 0 && nakijken.length === 0 && (
                <Kaart className="p-5 text-sm text-kb-ink2">
                  <p className="font-semibold text-kb-ink">Alles bijgewerkt</p>
                  <p className="mt-1">
                    Geen prijswijzigingen, nieuwe vaste lasten of abonnementen om na te kijken. Prijs gewijzigd of iets nieuws?
                    Dan zie je het hier.
                  </p>
                </Kaart>
              )}
              <p className="px-1 text-xs text-kb-ink2">
                Een betaling telt als betaald als de naam op je afschrift klopt en het bedrag binnen een kwart van het
                bekende bedrag ligt.
              </p>
            </aside>
          </div>
        </>
      )}

      <VasteLastSheet
        open={sheet.open}
        last={sheet.last}
        potjes={potjes}
        householdId={hhId}
        onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
      />
    </div>
  );
}

/** Debt payments still due this month, linking to Schulden. */
function SchuldenNogKaart({ aankomend, maand }: { aankomend: Aankomend[]; maand: { month: number } }) {
  const { euro } = useBedragen();
  return (
    <Kaart className="overflow-hidden">
      <div className="flex items-baseline justify-between gap-3 px-5 pb-2 pt-4">
        <p className="text-sm font-semibold">Ook nog deze maand</p>
        <p className="text-xs tabular-nums text-kb-ink2">{euro(aankomend.reduce((s, a) => s + a.bedrag, 0))}</p>
      </div>
      <ul>
        {aankomend.map((a) => (
          <li key={a.id} className="border-t border-kb-sunk">
            <Link to="/budget/schulden" className="flex items-center gap-3 px-5 py-2.5 hover:bg-kb-sunk/50">
              <span
                className={`flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-xl leading-none ${
                  a.teLaat ? "bg-kb-crit-soft text-kb-crit-ink" : "bg-kb-sunk"
                }`}
              >
                <span className="text-sm font-semibold">{a.vervaldag}</span>
                <span className="text-[0.58rem] uppercase opacity-70">{MAANDEN[maand.month - 1]}</span>
              </span>
              <span className="flex min-w-0 flex-1 items-center text-sm font-medium">
                <span className="truncate">{a.naam}</span>
                <SchuldLabel kort />
                {a.teLaat && (
                  <span className="ml-2 inline-flex shrink-0 items-center gap-1 text-xs font-medium text-kb-crit-ink">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" /> te laat
                  </span>
                )}
              </span>
              <span className="text-sm tabular-nums">{euro(a.bedrag)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Kaart>
  );
}

function Tegel({ label, waarde, onder, donker = false }: { label: string; waarde: string; onder: ReactNode; donker?: boolean }) {
  return (
    <div className={`rounded-2xl border px-4 py-4 ${donker ? "border-kb-ink bg-kb-ink text-white" : "border-kb-line bg-kb-surface"}`}>
      <p className={`text-[0.7rem] font-semibold uppercase tracking-[0.08em] ${donker ? "text-white/70" : "text-kb-ink2"}`}>{label}</p>
      <p className="mt-2 text-[1.65rem] font-semibold leading-none tracking-tight tabular-nums">{waarde}</p>
      <p className={`mt-2 text-xs ${donker ? "text-white/75" : "text-kb-ink2"}`}>{onder}</p>
    </div>
  );
}

// ─── kalender ────────────────────────────────────────────────────────────────

function Kalender({
  statussen,
  maand,
  onOpen,
}: {
  statussen: VasteLastStatus[];
  maand: { year: number; month: number };
  onOpen: (l: BudgetRecurring) => void;
}) {
  const { euro } = useBedragen();
  const dagen = useMemo(() => vervalKalender(statussen, maand), [statussen, maand]);
  const leeg = (new Date(maand.year, maand.month - 1, 1).getDay() + 6) % 7;
  const vandaag = isZelfdeMaand(maand, huidigeMaand()) ? new Date().getDate() : null;
  const gevuld = [...Array.from({ length: leeg }, () => null), ...dagen.map((d, i) => ({ dag: i + 1, items: d }))];
  // Blank cells after the last day too, so the final week is a full row.
  const cellen = [...gevuld, ...Array.from({ length: (7 - (gevuld.length % 7)) % 7 }, () => null)];
  const MAX = 3;

  return (
    <Kaart className="p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[0.95rem] font-semibold">
          Wanneer wat afgaat · <span className="capitalize">{maandNaam(maand)}</span>
        </h2>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-kb-ink2">
          {(["betaald", "komt", "laat", "niet_gezien"] as const).map((k) => {
            const { label, Icoon, tekst } = STAND[k];
            return (
              <span key={k} className="flex items-center gap-1">
                <Icoon className={`h-3.5 w-3.5 ${tekst}`} /> {label}
              </span>
            );
          })}
        </p>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-kb-line bg-kb-line">
        {WEEKDAGEN.map((w) => (
          <div key={w} className="bg-kb-sunk/60 px-2 py-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.06em] text-kb-ink2">
            {w}
          </div>
        ))}
        {cellen.map((c, i) =>
          c === null ? (
            <div key={`leeg-${i}`} className="min-h-[5.75rem] bg-kb-bg/60" />
          ) : (
            <div key={c.dag} className={`min-h-[5.75rem] min-w-0 bg-kb-surface p-1.5 ${c.dag === vandaag ? "ring-2 ring-inset ring-kb-accent" : ""}`}>
              <p className={`px-0.5 text-xs tabular-nums ${c.dag === vandaag ? "font-semibold text-kb-accent-ink" : "text-kb-ink3"}`}>
                {c.dag}
                {c.dag === vandaag && <span className="sr-only"> (vandaag)</span>}
              </p>
              <ul className="mt-1 space-y-1">
                {c.items.slice(0, MAX).map((s) => {
                  const st = vervalStand(s, maand) as Exclude<VervalStand, "geen">;
                  const { Icoon, chip, label } = STAND[st];
                  return (
                    <li key={s.last.id}>
                      <button
                        type="button"
                        onClick={() => onOpen(s.last)}
                        title={`${s.last.name}: ${euro(s.last.amount)} · ${label}`}
                        className={`flex w-full min-w-0 items-center gap-1 rounded-md px-1.5 py-1 text-left text-[0.7rem] leading-tight transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent ${chip}`}
                      >
                        <Icoon className="h-3 w-3 shrink-0" aria-label={label} />
                        <span className="min-w-0 flex-1 truncate font-medium">{s.last.name}</span>
                      </button>
                    </li>
                  );
                })}
                {c.items.length > MAX && (
                  <li className="px-1.5 text-[0.68rem] text-kb-ink2">+{c.items.length - MAX} meer</li>
                )}
              </ul>
            </div>
          ),
        )}
      </div>
    </Kaart>
  );
}

// ─── tabel ───────────────────────────────────────────────────────────────────

function LastenTabel({
  lasten,
  statussen,
  maand,
  potjes,
  onOpen,
}: {
  lasten: BudgetRecurring[];
  statussen: VasteLastStatus[];
  maand: { year: number; month: number };
  potjes: Array<{ id: string; name: string; emoji: string }>;
  onOpen: (l: BudgetRecurring) => void;
}) {
  const { euro, euroRond } = useBedragen();
  const [sorteer, setSorteer] = useState<"dag" | "bedrag">("bedrag");
  const potVan = new Map(potjes.map((p) => [p.id, p]));
  const statusVan = new Map(statussen.map((s) => [s.last.id, s]));
  const rijen = [...lasten].sort((a, b) =>
    sorteer === "bedrag"
      ? jaarBedrag(b) - jaarBedrag(a)
      : (a.cadence === "jaar" ? 100 + (a.month_of_year ?? 0) : 0) + a.day_of_month - ((b.cadence === "jaar" ? 100 + (b.month_of_year ?? 0) : 0) + b.day_of_month),
  );
  const th = "px-2.5 py-2.5 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-kb-ink2 whitespace-nowrap";
  const td = "px-2.5 py-2.5 tabular-nums whitespace-nowrap";
  const kop = (id: "dag" | "bedrag", tekst: string, rechts = false) => (
    <button
      type="button"
      onClick={() => setSorteer(id)}
      aria-pressed={sorteer === id}
      className={`inline-flex items-center gap-1 uppercase hover:text-kb-ink ${rechts ? "flex-row-reverse" : ""} ${sorteer === id ? "text-kb-ink" : ""}`}
    >
      {tekst}
      {sorteer === id && <span aria-hidden="true">↓</span>}
    </button>
  );

  return (
    <Kaart className="overflow-hidden">
      <div className="flex items-baseline justify-between gap-4 px-5 pb-2 pt-4">
        <h2 className="text-[0.95rem] font-semibold">Alle vaste lasten</h2>
        <p className="text-xs text-kb-ink2">Klik op een regel om hem te wijzigen of op te zeggen</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[54rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-kb-line">
              <th className={`${th} pl-5 text-left`}>Naam</th>
              <th className={`${th} text-left`}>{kop("dag", "Wanneer")}</th>
              <th className={`${th} text-left`}>Potje</th>
              <th className={`${th} text-right`}>Per maand</th>
              <th className={`${th} text-right`}>{kop("bedrag", "Per jaar", true)}</th>
              <th className={`${th} text-left`}>Prijs</th>
              <th className={`${th} text-left`}>
                <span className="capitalize">{korteMaand(maand)}</span>
              </th>
              <th className={`${th} pr-5`}>
                <span className="sr-only">Openen</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rijen.map((l) => {
              const pot = l.pot_id ? potVan.get(l.pot_id) : undefined;
              const pw = prijsWijziging(l);
              const s = statusVan.get(l.id);
              const st = s ? vervalStand(s, maand) : "geen";
              return (
                <tr
                  key={l.id}
                  onClick={() => onOpen(l)}
                  className="cursor-pointer border-b border-kb-sunk transition-colors last:border-0 hover:bg-kb-sunk/50"
                >
                  <td className="py-2.5 pl-5 pr-2.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(l);
                      }}
                      className="flex items-center gap-2 rounded text-left font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
                    >
                      {l.name}
                      {l.scope === "personal" && <Lock className="h-3 w-3 text-kb-ink3" aria-label="Alleen jij" />}
                      {l.is_subscription && (
                        <span className="rounded-full bg-kb-sunk px-2 py-0.5 text-[0.66rem] font-medium text-kb-ink2">Abonnement</span>
                      )}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-kb-ink2">
                    {l.cadence === "jaar" ? `Elk jaar in ${MAANDEN[(l.month_of_year ?? 1) - 1]}` : `Rond de ${l.day_of_month}e`}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-kb-ink2">
                    {pot ? (
                      <>
                        <span aria-hidden="true">{pot.emoji}</span> {pot.name}
                      </>
                    ) : (
                      <span className="text-kb-ink3">—</span>
                    )}
                  </td>
                  <td className={`${td} text-right`}>{euro(maandBedrag(l))}</td>
                  <td className={`${td} text-right font-medium`}>{euroRond(jaarBedrag(l))}</td>
                  <td className={td}>
                    {pw ? (
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${pw.perJaar > 0 ? "text-kb-warn-ink" : "text-kb-good-ink"}`}
                        title={`Was ${euro(pw.oud)}, nu ${euro(pw.nieuw)}`}
                      >
                        {pw.perJaar > 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                        was {euro(pw.oud)} · {pw.perJaar > 0 ? "+" : "−"}
                        {euroRond(Math.abs(pw.perJaar))}/jr
                      </span>
                    ) : (
                      <span className="text-xs text-kb-ink3">—</span>
                    )}
                  </td>
                  <td className={td}>
                    {st === "geen" ? (
                      <span className="text-xs text-kb-ink3">Niet deze maand</span>
                    ) : (
                      <StandLabel stand={st} dag={s!.vervaldag} maand={maand} />
                    )}
                  </td>
                  <td className="py-2.5 pl-2.5 pr-5 text-right">
                    <ChevronRight className="inline h-4 w-4 text-kb-ink3" />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-kb-line bg-kb-sunk/40 font-semibold">
              <td className="py-3 pl-5 pr-2.5" colSpan={3}>
                Totaal
              </td>
              <td className={`${td} text-right`}>{euro(lasten.reduce((s, l) => s + maandBedrag(l), 0))}</td>
              <td className={`${td} text-right`}>{euroRond(lasten.reduce((s, l) => s + jaarBedrag(l), 0))}</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </div>
    </Kaart>
  );
}

function StandLabel({ stand, dag, maand }: { stand: Exclude<VervalStand, "geen">; dag: number; maand: { year: number; month: number } }) {
  const { label, Icoon, tekst } = STAND[stand];
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${tekst}`}>
      <Icoon className="h-3.5 w-3.5" />
      {stand === "komt" ? `${dag} ${MAANDEN[maand.month - 1]}` : label}
    </span>
  );
}

// ─── het komende jaar ────────────────────────────────────────────────────────

function KomendJaar({ lasten }: { lasten: BudgetRecurring[] }) {
  const { euro, euroRond, verborgen } = useBedragen();
  const [actief, setActief] = useState<number | null>(null);
  const maanden = useMemo(() => lastenPerMaand(lasten, huidigeMaand(), 12), [lasten]);
  const max = Math.max(...maanden.map((m) => m.bedrag), 1);
  const gewoon = Math.min(...maanden.map((m) => m.bedrag));
  const pieken = maanden.filter((m) => m.jaarlijks.length > 0);
  const hoogte = 120;

  // Every month the same: twelve equal bars would say nothing.
  if (pieken.length === 0)
    return (
      <Kaart className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-4">
        <h2 className="text-[0.95rem] font-semibold">Het komende jaar</h2>
        <p className="text-sm text-kb-ink2">
          Geen jaarlijkse lasten: elke maand gaat er {euroRond(gewoon)} af, {euroRond(gewoon * 12)} in twaalf maanden.
        </p>
      </Kaart>
    );

  return (
    <Kaart className="p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[0.95rem] font-semibold">Het komende jaar</h2>
        <p className="text-xs text-kb-ink2">
          Een gewone maand {euroRond(gewoon)} · jaarlijkse lasten maken een maand duurder
        </p>
      </div>
      <div className="mt-5 flex items-end gap-2" style={{ height: hoogte + 4 }} onMouseLeave={() => setActief(null)}>
        {maanden.map((m, i) => {
          const h = Math.max(m.bedrag > 0 ? 3 : 0, (m.bedrag / max) * hoogte);
          const piek = m.jaarlijks.length > 0;
          return (
            <button
              key={`${m.maand.year}-${m.maand.month}`}
              type="button"
              onMouseEnter={() => setActief(i)}
              onFocus={() => setActief(i)}
              onBlur={() => setActief(null)}
              aria-label={`${maandNaam(m.maand)}: ${euro(m.bedrag)}${piek ? `, met ${m.jaarlijks.map((l) => l.name).join(", ")}` : ""}`}
              className="relative flex h-full flex-1 items-end justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
            >
              {/* The usual month in the light step, a yearly cost on top in the full one. */}
              <span className="flex w-full max-w-[2.5rem] flex-col overflow-hidden rounded-t-[4px]" style={{ height: h }}>
                <span className="w-full bg-kb-accent" style={{ height: `${((m.bedrag - gewoon) / (m.bedrag || 1)) * 100}%` }} />
                <span className="w-full flex-1 bg-kb-accent/35" />
              </span>
              {actief === i && !verborgen && (
                <span
                  role="tooltip"
                  className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-kb-ink px-2 py-1 text-xs font-medium text-white shadow-lg"
                  style={{ bottom: h + 8 }}
                >
                  <span className="capitalize">{korteMaand(m.maand)}</span> · {euro(m.bedrag)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2">
        {maanden.map((m, i) => (
          <span key={i} className={`flex-1 text-center text-[0.7rem] capitalize ${i === 0 ? "font-semibold text-kb-ink" : "text-kb-ink2"}`}>
            {korteMaand(m.maand)}
          </span>
        ))}
      </div>
      {pieken.length > 0 ? (
        <ul className="mt-4 grid gap-x-6 gap-y-1.5 border-t border-kb-sunk pt-3 text-sm sm:grid-cols-2">
          {pieken.flatMap((m) =>
            m.jaarlijks.map((l) => (
              <li key={`${m.maand.month}-${l.id}`} className="flex justify-between gap-3">
                <span className="truncate">
                  <span className="capitalize text-kb-ink2">{korteMaand(m.maand)}</span> · {l.name}
                </span>
                <span className="tabular-nums">{euro(l.amount)}</span>
              </li>
            )),
          )}
        </ul>
      ) : (
        <p className="mt-4 border-t border-kb-sunk pt-3 text-xs text-kb-ink2">Geen jaarlijkse lasten: elke maand is even duur.</p>
      )}
    </Kaart>
  );
}

// ─── zijkolom ────────────────────────────────────────────────────────────────

function PrijsKaart({ statussen }: { statussen: VasteLastStatus[] }) {
  const { euro, euroRond } = useBedragen();
  const nieuwePrijs = useNieuwePrijs();
  return (
    <Kaart className="overflow-hidden">
      <p className="flex items-center gap-1.5 px-4 pb-1 pt-4 text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-kb-warn-ink">
        <TrendingUp className="h-3.5 w-3.5" /> Prijs veranderd
      </p>
      <ul>
        {statussen.map((s) => {
          const nieuw = s.nieuwePrijs!;
          const perJaar = (nieuw - s.last.amount) * (s.last.cadence === "jaar" ? 1 : 12);
          return (
            <li key={s.last.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{s.last.name}</span>
                <span className="block text-xs text-kb-ink2">
                  {euro(s.last.amount)} → {euro(nieuw)} · {euroRond(Math.abs(perJaar))} per jaar {perJaar > 0 ? "meer" : "minder"}
                </span>
              </span>
              <Knop
                variant="zacht"
                className="min-h-[2.25rem] px-3"
                disabled={nieuwePrijs.isPending}
                onClick={() => nieuwePrijs.mutate({ last: s.last, bedrag: nieuw }, { onError: (err) => toast.error(foutTekst(err)) })}
              >
                Bijwerken
              </Knop>
            </li>
          );
        })}
      </ul>
    </Kaart>
  );
}

function HerkendKaart({ householdId, herkend }: { householdId: string; herkend: ReturnType<typeof herkenVasteLasten> }) {
  const { euro, euroRond } = useBedragen();
  const bewaar = useBewaarVasteLast();
  const volg = async (h: (typeof herkend)[number]) => {
    try {
      await bewaar.mutateAsync({
        householdId,
        invoer: {
          name: h.naam,
          counterparty: h.tegenpartij,
          amount: h.bedrag,
          cadence: "maand",
          day_of_month: h.dag,
          month_of_year: null,
          is_subscription: h.lijktAbonnement,
          pot_id: h.potId,
          scope: "shared",
          source: "herkend",
        },
      });
      toast.success(`${h.naam} toegevoegd`);
    } catch (err) {
      toast.error(foutTekst(err));
    }
  };
  const lijst = herkend.slice(0, 8);
  return (
    <div className="overflow-hidden rounded-2xl border border-[#d6d4f6] bg-kb-accent-soft">
      <p className="flex items-center gap-1.5 px-4 pb-1 pt-4 text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-kb-accent-ink">
        <Sparkles className="h-3.5 w-3.5" /> Herkend in je transacties
      </p>
      <p className="px-4 text-xs text-kb-ink2">
        Elke maand rond dezelfde dag, steeds hetzelfde bedrag. Samen {euroRond(lijst.reduce((s, h) => s + h.bedrag, 0))} per maand.
      </p>
      <ul className="mt-1">
        {lijst.map((h) => (
          <li key={h.tegenpartij} className="flex items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{h.naam}</span>
              <span className="block text-xs text-kb-ink2">
                {euro(h.bedrag)} rond de {h.dag}e · {h.maanden} maanden gezien{h.lijktAbonnement ? " · abonnement" : ""}
              </span>
            </span>
            <button
              type="button"
              disabled={bewaar.isPending}
              onClick={() => volg(h)}
              className="inline-flex min-h-[2.25rem] items-center gap-1 rounded-xl bg-kb-surface px-3 text-sm font-medium text-kb-accent-ink transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Volgen
            </button>
          </li>
        ))}
      </ul>
      {herkend.length > lijst.length && <p className="px-4 pb-3 text-xs text-kb-ink2">En nog {herkend.length - lijst.length} andere.</p>}
    </div>
  );
}

function RadarKaart({ lasten, onOpzeggen }: { lasten: BudgetRecurring[]; onOpzeggen: (l: BudgetRecurring) => void }) {
  const { euroRond } = useBedragen();
  const bekeken = useMarkeerBekeken();
  const lijst = [...lasten].sort((a, b) => jaarBedrag(b) - jaarBedrag(a));
  return (
    <Kaart className="overflow-hidden">
      <p className="flex items-center gap-1.5 px-4 pb-1 pt-4 text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">
        <Radar className="h-3.5 w-3.5 text-kb-accent-ink" /> Nog nodig?
      </p>
      <p className="px-4 text-xs text-kb-ink2">Abonnementen die je een half jaar niet hebt nagekeken.</p>
      <ul className="mt-1">
        {lijst.map((l) => (
          <li key={l.id} className="flex items-center gap-2 px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{l.name}</span>
              <span className="block text-xs text-kb-ink2">{euroRond(jaarBedrag(l))} per jaar</span>
            </span>
            <button
              type="button"
              onClick={() => bekeken.mutate(l.id, { onError: (err) => toast.error(foutTekst(err)) })}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-kb-accent-ink hover:bg-kb-sunk"
            >
              <Check className="h-3.5 w-3.5" /> Ja
            </button>
            <button
              type="button"
              onClick={() => onOpzeggen(l)}
              className="rounded-lg px-2 py-1 text-xs font-medium text-kb-ink2 hover:bg-kb-sunk"
            >
              Opzeggen
            </button>
          </li>
        ))}
      </ul>
    </Kaart>
  );
}
