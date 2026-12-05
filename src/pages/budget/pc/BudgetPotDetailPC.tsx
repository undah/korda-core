// src/pages/budget/pc/BudgetPotDetailPC.tsx — one pot on a PC: how this month runs against a
// normal one, a year of months against the limit, every payment, and who the money goes to.
import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { ChevronLeft, Lightbulb, Lock, Pencil, Receipt, Split } from "lucide-react";
import { useBedragen } from "@/features/budget/components/Bedrag";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { MaandGrafiek } from "@/features/budget/components/MaandGrafiek";
import { Meter, PotStatusRegel } from "@/features/budget/components/PotMeter";
import { PotSheet } from "@/features/budget/components/PotSheet";
import { TxSheet } from "@/features/budget/components/TxSheet";
import { VerloopGrafiek, VerloopLegenda } from "@/features/budget/components/pc/VerloopGrafiek";
import { Kaart, Knop, MaandKiezer } from "@/features/budget/components/ui";
import {
  usePotjes,
  usePotTransacties,
  useUitgavenHistorie,
  useUitgavenPerPotje,
  useUitgavenRegels,
} from "@/features/budget/hooks/useBudget";
import { useRegels } from "@/features/budget/hooks/useBudgetData";
import { gemiddeldPerDag, maandenMetUitgaven, opgeteldPerDag, prognosePerPot, verschil } from "@/features/budget/lib/analyse";
import {
  WEEKDAGEN,
  perWeekdag,
  potJaarCijfers,
  reeksVoorPot,
  regelsVanPot,
  tegenpartijenInPot,
} from "@/features/budget/lib/analysePotjes";
import {
  dagenInMaand,
  huidigeMaand,
  isZelfdeMaand,
  korteMaand,
  maandNaam,
  maandVoortgang,
  resterendeDagen,
  verschuifMaand,
} from "@/features/budget/lib/budget";
import { GROEPEN, limietVoorstel, regelVoor } from "@/features/budget/lib/inzicht";
import { leesMaand } from "@/features/budget/lib/transacties";
import type { TxMetDelen } from "@/features/budget/types";

const datum = (iso: string) =>
  new Intl.DateTimeFormat("nl-NL", { weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
const procent = (f: number) => `${f > 0 ? "+" : f < 0 ? "−" : ""}${Math.abs(Math.round(f * 100))}%`;

export default function BudgetPotDetailPC() {
  const { potId } = useParams();
  const navigate = useNavigate();
  const { huishouden } = useOutletContext<BudgetOutletContext>();
  const hhId = huishouden.household.id;
  const { euro, euroRond } = useBedragen();
  // Analyse links here with ?maand=YYYY-MM to open the month that was clicked.
  const [params] = useSearchParams();
  const [maand, setMaand] = useState(() => leesMaand(params.get("maand")) ?? huidigeMaand());
  const [bewerken, setBewerken] = useState(false);
  const [open, setOpen] = useState<TxMetDelen | null>(null);
  const { data: potjes = [], isLoading } = usePotjes(hhId);
  const { data: uitgaven = {} } = useUitgavenPerPotje(hhId, maand);
  const { data: historie = [] } = useUitgavenHistorie(hhId, maand, 12);
  const { data: regels = [] } = useUitgavenRegels(hhId, maand, 4);
  const { data: transacties = [] } = usePotTransacties(potId, maand);
  const { data: leerRegels = [] } = useRegels(hhId);
  const zichtbaar = useMemo(() => new Set(potjes.map((p) => p.id)), [potjes]);
  const pot = potjes.find((p) => p.id === potId);

  const eerder = useMemo(() => [1, 2, 3].map((i) => verschuifMaand(maand, -i)), [maand]);
  const ditIsNu = isZelfdeMaand(maand, huidigeMaand());
  const eigen = useMemo(() => (pot ? regelsVanPot(regels, pot.id) : []), [regels, pot]);
  const reeks = useMemo(() => opgeteldPerDag(eigen, maand), [eigen, maand]);
  const gem = useMemo(() => gemiddeldPerDag(eigen, eerder), [eigen, eerder]);
  const vergeleken = useMemo(() => maandenMetUitgaven(eigen, eerder), [eigen, eerder]);
  const jaarReeks = useMemo(() => (pot ? reeksVoorPot(historie, pot.id) : []), [historie, pot]);
  const jaar = useMemo(() => potJaarCijfers(jaarReeks, pot?.monthly_limit ?? 0), [jaarReeks, pot]);
  const tegenpartijen = useMemo(() => tegenpartijenInPot(transacties), [transacties]);
  const weekdag = useMemo(() => perWeekdag(eigen), [eigen]);

  if (!isLoading && !pot) {
    return (
      <div className="mx-auto w-full max-w-[90rem] px-8 pb-14 pt-8">
        <TerugLink />
        <h1 className="mt-3 text-[1.75rem] font-semibold tracking-tight">Potje niet gevonden</h1>
        <p className="mt-1 text-sm text-kb-ink2">Dit potje bestaat niet meer, of hoort bij een ander huishouden.</p>
      </div>
    );
  }
  if (!pot) return null;

  const uit = uitgaven[pot.id] ?? 0;
  const rest = pot.monthly_limit - uit;
  const dagen = dagenInMaand(maand);
  const vandaag = ditIsNu ? new Date().getDate() : null;
  const nogDagen = resterendeDagen(maand);
  const prognose = ditIsNu ? (prognosePerPot([pot], { [pot.id]: uit }, regels, maand, eerder)[pot.id] ?? uit) : null;
  const normaalNu = gem.length ? gem[(vandaag ?? dagen) - 1] : null;
  const tovNormaal = verschil(reeks[(vandaag ?? dagen) - 1] ?? 0, normaalNu);
  const voorstel = limietVoorstel(jaarReeks, pot.monthly_limit);
  const volgende = potjes.reduce((m, p) => Math.max(m, p.sort_order), 0) + 1;
  const groep = GROEPEN.find((g) => g.id === pot.groep);
  const vergelijkTekst =
    vergeleken.length === 0
      ? null
      : vergeleken.length === 1
        ? korteMaand(vergeleken[0])
        : `${korteMaand(vergeleken[vergeleken.length - 1])}–${korteMaand(vergeleken[0])}`;

  return (
    <div className="mx-auto w-full max-w-[90rem] px-8 pb-14 pt-8">
      <TerugLink />
      <header className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-kb-surface text-[1.75rem] ring-1 ring-kb-line">
            {pot.emoji}
          </span>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">
              {pot.scope === "personal" ? (
                <>
                  <Lock className="h-3 w-3" /> Persoonlijk
                </>
              ) : (
                "Gedeeld"
              )}
              <span aria-hidden="true">·</span> {pot.kind === "vast" ? "Vast bedrag" : "Flexibel"}
              {groep && (
                <>
                  <span aria-hidden="true">·</span> {groep.titel}
                </>
              )}
            </p>
            <h1 className="mt-0.5 truncate text-[1.75rem] font-semibold leading-tight tracking-tight">{pot.name}</h1>
            <p className="mt-1 text-sm text-kb-ink2">
              <span className="capitalize">{maandNaam(maand)}</span>
              {vandaag ? ` · dag ${vandaag} van ${dagen}` : " · afgelopen maand"}
              {vergelijkTekst && ` · vergeleken met ${vergelijkTekst}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-kb-line bg-kb-surface">
            <MaandKiezer maand={maand} onChange={setMaand} />
          </div>
          <Knop variant="rustig" onClick={() => setBewerken(true)}>
            <Pencil className="h-4 w-4" /> Bewerken
          </Knop>
        </div>
      </header>

      {/* De maand van dit potje */}
      <Kaart className="mt-6 grid gap-6 p-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)]">
        <div>
          <p className="text-sm text-kb-ink2">{rest < 0 ? "Te veel uitgegeven" : "Nog over"}</p>
          <p className={`mt-1 text-5xl font-semibold leading-none tracking-tight tabular-nums ${rest < 0 ? "text-kb-crit-ink" : ""}`}>
            {euro(Math.abs(rest))}
          </p>
          <p className="mt-2 text-sm text-kb-ink2">
            {euro(uit)} van {euroRond(pot.monthly_limit)} uitgegeven
          </p>
          <div className="mt-4">
            <Meter
              dik
              uitgegeven={uit}
              limiet={pot.monthly_limit}
              tempo={ditIsNu ? maandVoortgang(maand) : undefined}
              vast={pot.kind === "vast"}
              label={`${pot.name}: ${euro(uit)} van ${euroRond(pot.monthly_limit)}`}
            />
          </div>
          <div className="mt-2.5">
            <PotStatusRegel pot={pot} uitgegeven={uit} maand={maand} />
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-kb-line xl:grid-cols-4">
          <Cijfer label="Per dag nog" waarde={nogDagen > 0 && rest > 0 && pot.kind !== "vast" ? euro(rest / nogDagen) : "—"} onder={nogDagen > 0 ? `nog ${nogDagen} ${nogDagen === 1 ? "dag" : "dagen"}` : "maand is om"} />
          <Cijfer
            label={ditIsNu ? "Verwacht" : "Eindstand"}
            waarde={euroRond(prognose ?? uit)}
            onder={
              prognose !== null && pot.kind !== "vast" && prognose > pot.monthly_limit + 0.5
                ? `${euroRond(prognose - pot.monthly_limit)} boven de limiet`
                : ditIsNu
                  ? "aan het eind van de maand"
                  : "die maand"
            }
          />
          <Cijfer
            label="T.o.v. normaal"
            waarde={tovNormaal === null ? "—" : procent(tovNormaal)}
            onder={normaalNu === null ? "nog geen eerdere maanden" : `normaal ${euroRond(normaalNu)} ${vandaag ? "op deze dag" : "per maand"}`}
          />
          <Cijfer
            label="Gemiddeld"
            waarde={jaar.gemiddeld === null ? "—" : euroRond(jaar.gemiddeld)}
            onder={jaar.maandenGebruikt > 0 ? `over ${jaar.maandenGebruikt} ${jaar.maandenGebruikt === 1 ? "maand" : "maanden"}` : "nog geen geschiedenis"}
          />
        </dl>
      </Kaart>

      <div className="mt-5 grid gap-5 min-[1400px]:grid-cols-[minmax(0,1fr)_21rem] min-[1400px]:items-start">
        <div className="min-w-0 space-y-5">
          <div className="space-y-5">
            <Kaart className="p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="text-[0.95rem] font-semibold">Dag voor dag opgeteld</h2>
                <VerloopLegenda metGemiddeld={gem.length > 0} metPrognose={ditIsNu && pot.kind !== "vast"} />
              </div>
              <div className="mt-3">
                <VerloopGrafiek
                  maand={maand}
                  dezeMaand={reeks}
                  totDag={vandaag}
                  gemiddeld={gem}
                  limiet={pot.monthly_limit}
                  prognose={ditIsNu && pot.kind !== "vast" ? prognose : null}
                />
              </div>
            </Kaart>

            <Kaart className="p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="text-[0.95rem] font-semibold">Laatste 12 maanden</h2>
                {jaar.maandenGebruikt > 0 && (
                  <p className="text-xs text-kb-ink2">
                    {jaar.keerOver === 0 ? "Nooit over de limiet" : `${jaar.keerOver}× over de limiet`}
                  </p>
                )}
              </div>
              <div className="mt-6">
                <MaandGrafiek punten={jaarReeks} limiet={pot.monthly_limit} />
              </div>
              {jaar.hoogste && jaar.laagste && jaar.maandenGebruikt > 1 && (
                <p className="mt-4 text-xs text-kb-ink2">
                  Hoogste <span className="capitalize">{korteMaand(jaar.hoogste.maand)}</span> {euroRond(jaar.hoogste.bedrag)} · laagste{" "}
                  <span className="capitalize">{korteMaand(jaar.laagste.maand)}</span> {euroRond(jaar.laagste.bedrag)} · de streepjeslijn is
                  de limiet van nu
                </p>
              )}
            </Kaart>
          </div>

          <TransactieTabel transacties={transacties} onOpen={setOpen} />
        </div>

        <aside className="grid content-start gap-4 lg:grid-cols-2 min-[1400px]:grid-cols-1">
          {voorstel && (
            <button
              type="button"
              onClick={() => setBewerken(true)}
              className="flex items-start gap-3 rounded-2xl border border-[#d6d4f6] bg-kb-accent-soft p-4 text-left text-sm text-kb-accent-ink transition-colors hover:bg-kb-accent-soft/70"
            >
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <span className="block font-semibold">Limiet {euroRond(voorstel.bedrag)}?</span>
                De afgelopen {voorstel.maanden} maanden ging er gemiddeld zo'n {euroRond(voorstel.bedrag)} uit, tegen een limiet van{" "}
                {euroRond(pot.monthly_limit)}. Open het potje om het over te nemen.
              </span>
            </button>
          )}

          <Kaart className="p-5">
            <h2 className="text-[0.95rem] font-semibold">Waar het heen ging</h2>
            <p className="mt-0.5 text-xs text-kb-ink3">
              <span className="capitalize">{maandNaam(maand)}</span>, alleen het deel in dit potje
            </p>
            {tegenpartijen.length === 0 ? (
              <p className="mt-3 text-sm text-kb-ink2">Nog niets in dit potje deze maand.</p>
            ) : (
              <ul className="mt-2">
                {tegenpartijen.map((t) => (
                  <li key={t.naam} className="flex items-center gap-3 border-t border-kb-sunk py-2 text-sm first:border-0">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{t.naam}</span>
                      <span className="block text-xs text-kb-ink3">
                        {t.aantal}× · gem. {euroRond(t.gemiddeld)}
                      </span>
                    </span>
                    <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-kb-sunk" aria-hidden="true">
                      <span className="block h-full rounded-full bg-kb-accent" style={{ width: `${(t.bedrag / tegenpartijen[0].bedrag) * 100}%` }} />
                    </span>
                    <span className="w-16 shrink-0 text-right font-medium tabular-nums">{euroRond(t.bedrag)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Kaart>

          <WeekdagKaart weekdag={weekdag} />

          <Kaart className="p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-[0.95rem] font-semibold">Instellingen</h2>
              <button type="button" onClick={() => setBewerken(true)} className="text-xs font-medium text-kb-accent-ink hover:underline">
                Bewerken
              </button>
            </div>
            <dl className="mt-3 space-y-2 text-sm">
              {[
                ["Limiet", `${euroRond(pot.monthly_limit)} per maand`],
                ["Soort", pot.kind === "vast" ? "Vast bedrag (gereserveerd)" : "Flexibel"],
                ["Groep", groep ? groep.titel : "Nog geen groep"],
                ["Voor wie", pot.scope === "personal" ? "Alleen jij" : "Het hele huishouden"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="text-kb-ink2">{k}</dt>
                  <dd className="text-right font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </Kaart>
        </aside>
      </div>

      <TxSheet
        tx={open}
        potjes={potjes}
        voorstel={open ? regelVoor(open, leerRegels, zichtbaar) : null}
        householdId={hhId}
        onSluit={() => setOpen(null)}
      />

      <PotSheet
        open={bewerken}
        onOpenChange={setBewerken}
        householdId={hhId}
        pot={pot}
        volgendeSortering={volgende}
        onVerwijderd={() => navigate("/budget/potjes", { replace: true })}
      />
    </div>
  );
}

function TerugLink() {
  return (
    <Link
      to="/budget/potjes"
      className="-ml-1 inline-flex min-h-[2.25rem] items-center gap-1 rounded-lg pr-2 text-sm text-kb-ink2 hover:text-kb-ink"
    >
      <ChevronLeft className="h-4 w-4" /> Potjes
    </Link>
  );
}

function Cijfer({ label, waarde, onder }: { label: string; waarde: string; onder: ReactNode }) {
  return (
    <div className="bg-kb-surface px-4 py-3.5">
      <dt className="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">{label}</dt>
      <dd className="mt-1.5 text-xl font-semibold tracking-tight tabular-nums">{waarde}</dd>
      <dd className="mt-0.5 text-xs text-kb-ink2">{onder}</dd>
    </div>
  );
}

function TransactieTabel({
  transacties,
  onOpen,
}: {
  transacties: Array<TxMetDelen & { deel: number }>;
  onOpen: (t: TxMetDelen) => void;
}) {
  const { euro } = useBedragen();
  const th = "px-2.5 py-2.5 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-kb-ink2 whitespace-nowrap";
  const totaal = transacties.reduce((s, t) => s - t.deel, 0);
  return (
    <Kaart className="overflow-hidden">
      <div className="flex items-baseline justify-between gap-4 px-5 pb-2 pt-4">
        <h2 className="text-[0.95rem] font-semibold">Transacties</h2>
        {transacties.length > 0 && (
          <p className="text-xs tabular-nums text-kb-ink2">
            {transacties.length} {transacties.length === 1 ? "betaling" : "betalingen"} · {euro(totaal)}
          </p>
        )}
      </div>
      {transacties.length === 0 ? (
        <div className="flex items-center gap-3 border-t border-kb-line px-5 py-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-kb-sunk text-kb-ink2">
            <Receipt className="h-4 w-4" />
          </span>
          <p className="text-sm text-kb-ink2">
            Nog niets in dit potje deze maand. Na het koppelen van ING komen je uitgaven hier vanzelf binnen.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-kb-line">
                <th className={`${th} w-32 pl-5 text-left`}>Datum</th>
                <th className={`${th} text-left`}>Omschrijving</th>
                <th className={`${th} text-left`}>Rekening</th>
                <th className={`${th} text-left`}>Notitie</th>
                <th className={`${th} pr-5 text-right`}>Bedrag</th>
              </tr>
            </thead>
            <tbody>
              {transacties.map((t) => (
                <tr
                  key={t.id}
                  onClick={() => onOpen(t)}
                  className="cursor-pointer border-b border-kb-sunk transition-colors last:border-0 hover:bg-kb-sunk/50"
                >
                  <td className="whitespace-nowrap py-2.5 pl-5 pr-2.5 text-kb-ink2">
                    <span className="first-letter:uppercase">{datum(t.booked_on)}</span>
                  </td>
                  <td className="max-w-0 px-2.5 py-2.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(t);
                      }}
                      className="block w-full truncate rounded text-left font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
                    >
                      {t.counterparty ?? t.description ?? "Onbekend"}
                    </button>
                    {t.counterparty && t.description && <span className="block truncate text-xs text-kb-ink3">{t.description}</span>}
                    {t.in_behandeling && <span className="block text-xs text-kb-ink3">In behandeling</span>}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-kb-ink2">{t.account?.name ?? "Handmatig"}</td>
                  <td className="max-w-[12rem] truncate px-2.5 py-2.5 text-kb-ink2">{t.note ?? ""}</td>
                  <td className="whitespace-nowrap py-2.5 pl-2.5 pr-5 text-right tabular-nums">
                    <span className={`block font-medium ${t.deel > 0 ? "text-kb-good-ink" : ""}`}>
                      {t.deel > 0 ? "+" : "−"}
                      {euro(Math.abs(t.deel))}
                    </span>
                    {t.splits.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs text-kb-ink3">
                        <Split className="h-3 w-3" /> deel van {euro(Math.abs(t.amount))}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Kaart>
  );
}

function WeekdagKaart({ weekdag }: { weekdag: number[] }) {
  const { euroRond } = useBedragen();
  const totaal = weekdag.reduce((s, v) => s + v, 0);
  if (totaal <= 0) return null;
  const max = Math.max(...weekdag);
  const top = weekdag.indexOf(max);
  return (
    <Kaart className="p-5">
      <h2 className="text-[0.95rem] font-semibold">Wanneer in de week</h2>
      <p className="mt-0.5 text-xs text-kb-ink3">Laatste 4 maanden · de meeste op {["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"][top]}</p>
      <ul className="mt-3 space-y-1.5">
        {weekdag.map((v, i) => (
          <li key={WEEKDAGEN[i]} className="flex items-center gap-3 text-sm">
            <span className="w-6 text-kb-ink2">{WEEKDAGEN[i]}</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-kb-sunk" aria-hidden="true">
              <span className={`block h-full rounded-full ${i === top ? "bg-kb-accent" : "bg-kb-accent/45"}`} style={{ width: `${(v / max) * 100}%` }} />
            </span>
            <span className="w-16 text-right tabular-nums">{euroRond(v)}</span>
            <span className="w-9 text-right text-xs tabular-nums text-kb-ink3">{Math.round((v / totaal) * 100)}%</span>
          </li>
        ))}
      </ul>
    </Kaart>
  );
}
