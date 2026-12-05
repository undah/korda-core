// src/pages/budget/BudgetSchulden.tsx — debts and payment plans: this month, and the way out
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, CircleCheck, Clock, HandCoins, PartyPopper, Plus, Sparkles } from "lucide-react";
import { useBedragen } from "@/features/budget/components/Bedrag";
import { Blad, Wissel } from "@/features/budget/components/Blad";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { Kaart, Knop, Pagina, Sectie, Veld, foutTekst } from "@/features/budget/components/ui";
import {
  useBewaarSchuld,
  useMeldSchuldBetaald,
  useSchuldOverzicht,
  useTransacties,
  useVerwijderSchuld,
  useZetSchuldWeg,
} from "@/features/budget/hooks/useBudgetData";
import { huidigeMaand, korteDatum, korteMaand, parseBedrag } from "@/features/budget/lib/budget";
import { inkomenPerMaand } from "@/features/budget/lib/inzicht";
import {
  SOORTEN,
  aflosPlan,
  dagSleutel,
  groeitDoor,
  maandenTot,
  soortTitel,
  totalen,
  volgendeTermijn,
  type AflosPlan,
  type SchuldStand,
} from "@/features/budget/lib/schulden";
import type { BudgetDebt, BudgetMonth, BudgetScope, SchuldSoort } from "@/features/budget/types";

/** Shades of the accent: debts are categories here, never status colours. */
const KLEUREN = ["#3d3bd4", "#8b8ae6", "#c9c8f4", "#2c2aa8", "#6563dc", "#aeadee"];
const EXTRA = [0, 50, 100] as const;

const maandKort = (m: BudgetMonth) => `${korteMaand(m)} ${m.year}`;
const maandLang = (m: BudgetMonth) =>
  new Intl.DateTimeFormat("nl-NL", { month: "long", year: "numeric" }).format(new Date(m.year, m.month - 1, 1));
/** "1 jan." from YYYY-MM-DD. */
const datumKort = (iso: string) => korteDatum(huidigeMaand(new Date(`${iso}T12:00:00`)), Number(iso.slice(8, 10)));
const maanden = (n: number) => `${n} ${n === 1 ? "maand" : "maanden"}`;

export default function BudgetSchulden() {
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
  const dezeMaand = standen.filter((s) => s.status !== "later");
  const eersteStart = standen.map((s) => s.start).filter(Boolean).sort()[0] ?? null;
  const betaaldAantal = dezeMaand.filter((s) => s.status === "betaald" || s.status === "afgelost").length;
  const standVan = (id: string) => standen.find((s) => s.schuld.id === id);

  const meldBetaald = async (s: SchuldStand) => {
    try {
      await meld.mutateAsync({ schuld: s.schuld, bedrag: s.nogTeBetalen });
      toast.success(`${s.schuld.name}: termijn op betaald gezet`);
    } catch (err) {
      toast.error(foutTekst(err));
    }
  };

  return (
    <Pagina
      titel="Schulden"
      sub="Wat je nog afbetaalt, wat er deze maand af moet, en wanneer je er vanaf bent."
      terug={{ naar: "/budget/meer", label: "Meer" }}
      actie={
        <Knop onClick={() => setSheet({ open: true })} className="shrink-0">
          <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Toevoegen</span>
        </Knop>
      }
    >
      {!isLoading && actief.length === 0 && afgelost.length === 0 ? (
        <Kaart className="mx-auto max-w-xl px-6 py-12 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-kb-accent-soft text-kb-accent-ink">
            <HandCoins className="h-6 w-6" />
          </div>
          <p className="mt-4 text-lg font-semibold tracking-tight">Zet je schulden op een rij</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-kb-ink2">
            Voeg elke lening of betalingsregeling één keer toe. Ik herken de betalingen in je transacties,
            laat zien wat er deze maand nog af moet, en reken uit wanneer je schuldenvrij bent.
          </p>
          <Knop className="mt-6" onClick={() => setSheet({ open: true })}>
            <Plus className="h-4 w-4" /> Eerste schuld toevoegen
          </Knop>
        </Kaart>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
          <div className="min-w-0 space-y-7">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Tegel label="Nog open" waarde={euroRond(tot.rest)} hint={tot.origineel > 0 ? `${Math.round((1 - tot.rest / tot.origineel) * 100)}% afgelost` : undefined} />
              <Tegel
                label="Deze maand"
                waarde={euroRond(tot.termijnen)}
                hint={inkomen > 0 ? `${Math.round((tot.termijnen / inkomen) * 100)}% van je inkomen` : `${euroRond(tot.betaald)} betaald`}
              />
              {tot.nogTeBetalen > 0.005 ? (
                <Tegel label="Nog te betalen" waarde={euroRond(tot.nogTeBetalen)} toon="warn" hint={`${betaaldAantal} van ${dezeMaand.length} betaald`} />
              ) : dezeMaand.some((s) => s.status !== "afgelost") ? (
                <Tegel label="Nog te betalen" waarde="Alles betaald" toon="goed" />
              ) : (
                <Tegel label="Nog te betalen" waarde="Niets" hint={eersteStart ? `Eerste betaling ${datumKort(eersteStart)}` : undefined} />
              )}
              <Tegel
                label="Schuldenvrij"
                waarde={plan.eind ? maandKort(plan.eind) : standen.length ? "Niet in zicht" : "Nu"}
                hint={plan.eind ? `over ${maanden(maandenTot(nu, plan.eind) + 1)}` : undefined}
              />
            </div>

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
                    <Knop variant="gevaar" className="min-h-[2.5rem] px-3.5" onClick={() => setSheet({ open: true, schuld: s.schuld })}>
                      Afspraak aanpassen
                    </Knop>
                  </div>
                </div>
              </div>
            ))}

            {standen.length > 0 && (
              <Sectie
                titel="Deze maand, op vervaldatum"
                aside={dezeMaand.length > 0 && <span className="text-xs text-kb-ink2">{betaaldAantal} van {dezeMaand.length} betaald</span>}
              >
                <Kaart className="divide-y divide-kb-line overflow-hidden">
                  {standen.map((s) => (
                    <SchuldRij key={s.schuld.id} stand={s} klaar={plan.klaar[s.schuld.id] ?? null} maand={nu} onClick={() => setSheet({ open: true, schuld: s.schuld })} />
                  ))}
                </Kaart>
              </Sectie>
            )}

          </div>

          <aside className="space-y-4 lg:sticky lg:top-10">
            {standen.length > 0 && <AflospadKaart standen={standen} basis={plan} />}
            {afgelost.length > 0 && (
              <Sectie titel="Afgelost">
                <Kaart className="divide-y divide-kb-line overflow-hidden">
                  {afgelost.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSheet({ open: true, schuld: d })}
                      className="flex min-h-[3.25rem] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-kb-sunk/60"
                    >
                      <CircleCheck className="h-5 w-5 shrink-0 text-kb-good-ink" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{d.name}</span>
                      <span className="text-sm tabular-nums text-kb-ink2">{euroRond(d.original_amount)}</span>
                    </button>
                  ))}
                </Kaart>
              </Sectie>
            )}
            <div className="flex items-start gap-3 rounded-2xl bg-kb-accent-soft p-4 text-sm text-kb-accent-ink">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Betalingen aan deze schuldeisers herken ik in je transacties en zet ik zelf op betaald. Betaal je
                vanaf een rekening die ik niet zie, tik dan op <b>Al betaald</b>.
              </p>
            </div>
          </aside>
        </div>
      )}

      <SchuldSheet
        open={sheet.open}
        schuld={sheet.schuld}
        stand={sheet.schuld ? standVan(sheet.schuld.id) : undefined}
        householdId={hhId}
        onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
      />
    </Pagina>
  );
}

function Tegel({ label, waarde, hint, toon }: { label: string; waarde: string; hint?: string; toon?: "warn" | "goed" }) {
  return (
    <Kaart className={`px-3.5 py-3 ${toon === "warn" ? "border-kb-warn/40 bg-kb-warn-soft" : ""}`}>
      <p className={`text-xs ${toon === "warn" ? "text-kb-warn-ink" : "text-kb-ink2"}`}>{label}</p>
      <p
        className={`mt-1 whitespace-nowrap text-lg font-semibold tracking-tight ${
          toon === "warn" ? "text-kb-warn-ink" : toon === "goed" ? "text-kb-good-ink" : ""
        }`}
      >
        {waarde}
      </p>
      {hint && <p className={`text-[0.7rem] ${toon === "warn" ? "text-kb-warn-ink/80" : "text-kb-ink2"}`}>{hint}</p>}
    </Kaart>
  );
}

export function StatusPil({ stand }: { stand: SchuldStand }) {
  const { euro } = useBedragen();
  const { status, dagen } = stand;
  const [Icoon, kleur, tekst] =
    status === "later" && stand.start
      ? [CalendarClock, "bg-kb-sunk text-kb-ink2", `Begint ${datumKort(stand.start)}`]
      : status === "afgelost"
      ? [PartyPopper, "bg-kb-good-ink/10 text-kb-good-ink", "Afgelost"]
      : status === "betaald"
        ? [CircleCheck, "bg-kb-good-ink/10 text-kb-good-ink", "Betaald"]
        : status === "deels"
          ? [Clock, "bg-kb-warn-soft text-kb-warn-ink", `Nog ${euro(stand.nogTeBetalen)}`]
          : status === "te_laat"
            ? [AlertTriangle, "bg-kb-crit-soft text-kb-crit-ink", dagen === 1 ? "1 dag te laat" : `${dagen} dagen te laat`]
            : [
                CalendarClock,
                status === "binnenkort" ? "bg-kb-warn-soft text-kb-warn-ink" : "bg-kb-sunk text-kb-ink2",
                dagen === 0 ? "Vandaag" : dagen === 1 ? "Morgen" : `Over ${dagen} dagen`,
              ];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${kleur}`}>
      <Icoon className="h-3 w-3" strokeWidth={2.25} /> {tekst}
    </span>
  );
}

function SchuldRij({ stand, klaar, maand, onClick }: { stand: SchuldStand; klaar: BudgetMonth | null; maand: BudgetMonth; onClick: () => void }) {
  const { euro } = useBedragen();
  const { schuld, rest, afgelost, termijn, vervaldag, start } = stand;
  const pct = Math.round(afgelost * 100);
  // Not started yet: show the first instalment's date and amount.
  const opDag = start ? Number(start.slice(8, 10)) : vervaldag;
  const opMaand = start ? huidigeMaand(new Date(`${start}T12:00:00`)) : maand;
  const bedrag = start ? schuld.monthly_payment : termijn;
  return (
    <button type="button" onClick={onClick} className="flex w-full gap-3 px-4 py-3.5 text-left transition-colors hover:bg-kb-sunk/60">
      <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-kb-sunk leading-none">
        <span className="text-base font-semibold">{opDag}</span>
        <span className="mt-0.5 text-[0.62rem] text-kb-ink2">{korteMaand(opMaand)}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate text-sm font-semibold">{schuld.name}</span>
          <span className="text-sm font-semibold tabular-nums">{euro(bedrag)}</span>
        </span>
        <span className="mt-1 flex items-center justify-between gap-3">
          <StatusPil stand={stand} />
          <span className="truncate text-xs text-kb-ink2">{soortTitel(schuld.soort)}</span>
        </span>
        <span
          role="meter"
          aria-label={`${schuld.name}: ${pct}% afgelost`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-kb-sunk"
        >
          <span className="block h-full rounded-full bg-kb-accent" style={{ width: `${pct}%` }} />
        </span>
        <span className="mt-1.5 flex justify-between gap-3 text-xs text-kb-ink2">
          <span>
            Nog {euro(rest)} · {pct}% weg
          </span>
          <span className="whitespace-nowrap">
            {groeitDoor(schuld, rest) ? (
              <span className="font-medium text-kb-crit-ink">termijn dekt de rente niet</span>
            ) : klaar ? (
              `klaar ${maandKort(klaar)}`
            ) : null}
          </span>
        </span>
      </span>
    </button>
  );
}

/** The way out: what's left month by month, and what a little extra does to the date. */
function AflospadKaart({ standen, basis }: { standen: SchuldStand[]; basis: AflosPlan }) {
  const { euro } = useBedragen();
  const [extra, setExtra] = useState<(typeof EXTRA)[number]>(0);
  const plan = useMemo(() => (extra === 0 ? basis : aflosPlan(standen, extra)), [extra, basis, standen]);
  const nu = huidigeMaand();
  const naam = (id: string) => standen.find((s) => s.schuld.id === id)?.schuld.name ?? "";
  const kleur = (id: string) => KLEUREN[plan.ids.indexOf(id) % KLEUREN.length];
  const metRente = standen.some((s) => s.schuld.interest_rate > 0);
  const perMaand = standen.reduce((s, x) => s + x.schuld.monthly_payment, 0) + extra;
  const eerder = basis.eind && plan.eind ? maandenTot(plan.eind, basis.eind) : 0;

  // At most ~36 columns; a long plan shows every 2nd, 3rd… month.
  const stap = Math.max(1, Math.ceil(plan.maanden.length / 36));
  const kolommen = plan.maanden.filter((_, i) => i % stap === 0);
  const hoogste = Math.max(1, ...plan.maanden.map((m) => m.stand.reduce((a, b) => a + b, 0)));
  const kort = plan.maanden.length <= 18;
  const mijlpalen = plan.ids
    .map((id) => ({ id, klaar: plan.klaar[id] }))
    .sort((a, b) => (a.klaar ? a.klaar.year * 12 + a.klaar.month : 1e9) - (b.klaar ? b.klaar.year * 12 + b.klaar.month : 1e9));

  return (
    <Kaart className="p-5">
      <p className="text-sm text-kb-ink2">Schuldenvrij in</p>
      <p className="mt-0.5 text-[1.9rem] font-semibold capitalize leading-tight tracking-tight">
        {plan.eind ? maandLang(plan.eind) : "niet in zicht"}
      </p>
      <p className="mt-1 text-sm text-kb-ink2">
        {plan.eind ? `Nog ${maanden(maandenTot(nu, plan.eind) + 1)} · ${euro(perMaand)} per maand` : "Een termijn is lager dan de rente die erbij komt."}
      </p>

      {kolommen.length > 0 && (
        <figure className="mt-5" aria-label="Wat er per maand nog openstaat">
          <div className="flex h-36 items-end gap-[3px] border-b border-kb-line-strong">
            {kolommen.map((m) => (
              <div key={`${m.maand.year}-${m.maand.month}`} className="flex h-full min-w-0 flex-1 flex-col-reverse">
                {m.stand.map((b, i) => (
                  <div
                    key={plan.ids[i]}
                    className="w-full first:rounded-none last:rounded-t-[3px]"
                    style={{ height: `${(b / hoogste) * 100}%`, background: KLEUREN[i % KLEUREN.length] }}
                  />
                ))}
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-[3px]">
            {kolommen.map((m) => (
              <span
                key={`${m.maand.year}-${m.maand.month}`}
                className={`min-w-0 flex-1 text-center text-[0.62rem] ${m.maand.month === 1 ? "font-bold text-kb-ink" : "text-kb-ink3"}`}
              >
                {kort ? korteMaand(m.maand).charAt(0) : m.maand.month === 1 ? `’${String(m.maand.year).slice(2)}` : ""}
              </span>
            ))}
          </div>
        </figure>
      )}

      <ul className="mt-4 space-y-2 border-t border-kb-line pt-3">
        {mijlpalen.map((m) => (
          <li key={m.id} className="flex items-center gap-2.5 text-sm">
            <span className="h-3 w-3 shrink-0 rounded-[4px]" style={{ background: kleur(m.id) }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{naam(m.id)}</span>
            <span className="whitespace-nowrap text-kb-ink2">{m.klaar ? `klaar ${maandKort(m.klaar)}` : "niet in zicht"}</span>
          </li>
        ))}
      </ul>

      <div className="mt-5 border-t border-kb-line pt-4">
        <p className="text-sm font-semibold">Wat als je elke maand iets extra aflost?</p>
        <div role="group" aria-label="Extra per maand" className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-kb-sunk p-1">
          {EXTRA.map((e) => (
            <button
              key={e}
              type="button"
              aria-pressed={extra === e}
              onClick={() => setExtra(e)}
              className={`min-h-[2.5rem] rounded-lg text-sm font-semibold transition-colors ${
                extra === e ? "bg-kb-surface text-kb-ink shadow-sm" : "text-kb-ink2 hover:text-kb-ink"
              }`}
            >
              {e === 0 ? "Zoals nu" : `+ € ${e}`}
            </button>
          ))}
        </div>
        {extra > 0 && (
          <p className={`mt-3 text-base font-semibold ${eerder > 0 ? "text-kb-good-ink" : ""}`}>
            {eerder > 0 ? `${maanden(eerder)} eerder klaar` : "Scheelt nog geen hele maand"}
          </p>
        )}
        <p className="mt-2 text-xs text-kb-ink2">
          Het extra geld gaat vanaf volgende maand naar de kleinste schuld. Is die weg, dan schuift dat bedrag door naar
          de volgende. {metRente ? "Met rente gerekend." : "Zonder rente gerekend."}
        </p>
      </div>
    </Kaart>
  );
}

export function SchuldSheet({
  open,
  schuld,
  stand,
  householdId,
  onOpenChange,
}: {
  open: boolean;
  schuld?: BudgetDebt;
  stand?: SchuldStand;
  householdId: string;
  onOpenChange: (o: boolean) => void;
}) {
  const { euro } = useBedragen();
  const [naam, setNaam] = useState("");
  const [soort, setSoort] = useState<SchuldSoort>("regeling");
  const [open_, setOpen_] = useState("");
  const [origineel, setOrigineel] = useState("");
  const [termijn, setTermijn] = useState("");
  const [volgende, setVolgende] = useState("");
  const [volgendeOud, setVolgendeOud] = useState("");
  const [rente, setRente] = useState("");
  const [tegenpartij, setTegenpartij] = useState("");
  const [scope, setScope] = useState<BudgetScope>("shared");
  const [zeker, setZeker] = useState(false);
  const bewaar = useBewaarSchuld();
  const meld = useMeldSchuldBetaald();
  const zetWeg = useZetSchuldWeg();
  const verwijder = useVerwijderSchuld();
  const komma = (n: number) => String(n).replace(".", ",");
  const restNu = stand?.rest ?? schuld?.balance ?? 0;
  /** Run a change, close the sheet when it worked, say so when it didn't. */
  const doe = async (fn: () => Promise<void>) => {
    try {
      await fn();
      onOpenChange(false);
    } catch (err) {
      toast.error(foutTekst(err));
    }
  };

  useEffect(() => {
    if (!open) return;
    setNaam(schuld?.name ?? "");
    setSoort(schuld?.soort ?? "regeling");
    setOpen_(schuld ? komma(restNu) : "");
    setOrigineel(schuld ? komma(schuld.original_amount) : "");
    setTermijn(schuld ? komma(schuld.monthly_payment) : "");
    const v = stand ? volgendeTermijn(stand) : "";
    setVolgende(v);
    setVolgendeOud(v);
    setRente(schuld?.interest_rate ? komma(schuld.interest_rate) : "");
    setTegenpartij(schuld?.counterparty ?? "");
    setScope(schuld?.scope ?? "shared");
    setZeker(false);
    // restNu follows the payments; only refill when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, schuld]);

  const verstuur = async (e: FormEvent) => {
    e.preventDefault();
    const nieuwOpen = parseBedrag(open_);
    const perMaand = parseBedrag(termijn);
    if (perMaand <= 0) return toast.error("Vul in hoeveel je per maand betaalt");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(volgende)) return toast.error("Vul in wanneer de volgende betaling is");
    const datumAnders = !schuld || volgende !== volgendeOud;
    // A changed balance starts counting from today; an unchanged one keeps its date.
    const nieuweStand = !schuld || Math.abs(nieuwOpen - restNu) > 0.005;
    try {
      await bewaar.mutateAsync({
        householdId,
        id: schuld?.id,
        invoer: {
          name: naam,
          soort,
          counterparty: tegenpartij || naam,
          original_amount: parseBedrag(origineel) || nieuwOpen,
          balance: nieuweStand ? nieuwOpen : schuld!.balance,
          balance_date: nieuweStand ? dagSleutel(new Date()) : schuld!.balance_date,
          monthly_payment: perMaand,
          // The date sets the day of the month; a date in a later month means nothing is due before it.
          day_of_month: datumAnders ? Number(volgende.slice(8, 10)) : schuld!.day_of_month,
          ...(datumAnders ? { first_due_on: volgende } : {}),
          interest_rate: Math.min(99, parseBedrag(rente)),
          scope,
        },
      });
      toast.success(schuld ? "Bijgewerkt" : "Toegevoegd");
      onOpenChange(false);
    } catch (err) {
      toast.error(foutTekst(err));
    }
  };

  const nogTeDoen = stand && (stand.status === "te_laat" || stand.status === "binnenkort" || stand.status === "gepland" || stand.status === "deels");

  return (
    <Blad
      open={open}
      onOpenChange={onOpenChange}
      titel={schuld ? schuld.name : "Schuld toevoegen"}
      beschrijving={schuld ? undefined : "Eén keer invullen. Daarna houd ik de stand bij."}
    >
      {stand && (nogTeDoen || stand.status === "afgelost") && (
        <div className="mb-5 flex flex-col gap-2">
          {nogTeDoen && (
            <Knop
              variant="zacht"
              disabled={meld.isPending}
              onClick={() =>
                doe(async () => {
                  await meld.mutateAsync({ schuld: stand.schuld, bedrag: stand.nogTeBetalen });
                  toast.success("Termijn op betaald gezet");
                })
              }
            >
              <CircleCheck className="h-4 w-4" /> Deze maand betaald · {euro(stand.nogTeBetalen)}
            </Knop>
          )}
          {stand.status === "afgelost" && (
            <Knop
              onClick={() =>
                doe(async () => {
                  await zetWeg.mutateAsync({ id: stand.schuld.id, weg: true });
                  toast.success(`${stand.schuld.name} is afgelost. Goed gedaan!`);
                })
              }
            >
              <PartyPopper className="h-4 w-4" /> Afgelost, zet bij afgelost
            </Knop>
          )}
        </div>
      )}
      <form onSubmit={verstuur} className="space-y-4">
        <Veld label="Naam" placeholder="Bijv. Belastingdienst of Autolening" value={naam} onChange={(e) => setNaam(e.target.value)} maxLength={60} required />
        <div>
          <p className="mb-2 text-sm font-medium">Soort</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Soort schuld">
            {SOORTEN.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={soort === s.id}
                onClick={() => setSoort(s.id)}
                className={`min-h-[2.5rem] rounded-full border px-3 text-sm transition-colors ${
                  soort === s.id
                    ? "border-kb-accent bg-kb-accent-soft font-medium text-kb-accent-ink"
                    : "border-kb-line-strong bg-white text-kb-ink hover:bg-kb-sunk"
                }`}
              >
                {s.titel}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Veld label="Nog open (€)" inputMode="decimal" value={open_} onChange={(e) => setOpen_(e.target.value)} required />
          <Veld label="Was in totaal (€)" inputMode="decimal" placeholder="Optioneel" value={origineel} onChange={(e) => setOrigineel(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Veld label="Per maand (€)" inputMode="decimal" value={termijn} onChange={(e) => setTermijn(e.target.value)} required />
          <Veld label="Volgende betaling" type="date" value={volgende} onChange={(e) => setVolgende(e.target.value)} required />
        </div>
        <p className="-mt-2 text-xs text-kb-ink2">
          Daarna elke maand op die dag. Begint de regeling pas later, kies dan de eerste betaling: tot die datum staat er niets open.
        </p>
        <Veld
          label="Rente (% per jaar)"
          inputMode="decimal"
          placeholder="0"
          value={rente}
          onChange={(e) => setRente(e.target.value)}
          hint="Laat leeg bij een regeling zonder rente. Staat er rente op, werk de stand dan af en toe bij met je afschrift."
        />
        <Veld
          label="Naam op je afschrift"
          placeholder={naam || "Bijv. Belastingdienst"}
          value={tegenpartij}
          onChange={(e) => setTegenpartij(e.target.value)}
          hint="Hiermee herken ik de betalingen en zet ik ze zelf op betaald."
        />
        <Wissel<BudgetScope>
          opties={[
            { id: "shared", titel: "Gedeeld" },
            { id: "personal", titel: "Persoonlijk", uitleg: "Alleen jij ziet hem" },
          ]}
          waarde={scope}
          onChange={setScope}
        />
        <div className="flex flex-col gap-2 pt-1">
          <Knop type="submit" disabled={bewaar.isPending}>
            {schuld ? "Opslaan" : "Toevoegen"}
          </Knop>
          {schuld?.archived_at && (
            <Knop
              type="button"
              variant="rustig"
              onClick={() =>
                doe(async () => {
                  await zetWeg.mutateAsync({ id: schuld.id, weg: false });
                  toast.success("Teruggezet");
                })
              }
            >
              Terugzetten bij lopende schulden
            </Knop>
          )}
          {schuld && (
            <Knop
              type="button"
              variant="gevaar"
              onClick={() => {
                if (!zeker) return setZeker(true);
                doe(async () => {
                  await verwijder.mutateAsync(schuld.id);
                  toast.success("Weggehaald");
                });
              }}
            >
              {zeker ? "Zeker weten? Tik nogmaals" : "Weghalen"}
            </Knop>
          )}
        </div>
      </form>
    </Blad>
  );
}
