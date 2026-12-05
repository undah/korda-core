// src/pages/budget/pc/BudgetPotjesPC.tsx — every pot in one table on a PC: what it may take,
// what it took this month and normally, and a better limit when the numbers suggest one.
// Limits, groups and kinds change in place; everything else opens the pot's own panel.
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { toast } from "sonner";
import { AlertOctagon, AlertTriangle, ChevronRight, Lightbulb, Lock, Pencil, Plus } from "lucide-react";
import { useBedragen } from "@/features/budget/components/Bedrag";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { VerdelingKaart } from "@/features/budget/components/OverzichtKaarten";
import { Meter } from "@/features/budget/components/PotMeter";
import { PotSheet } from "@/features/budget/components/PotSheet";
import { Kaart, Knop, foutTekst } from "@/features/budget/components/ui";
import {
  useBewaarPotje,
  usePotjes,
  useUitgavenHistorie,
  useUitgavenPerPotje,
  useZetGroep,
  type PotInvoer,
} from "@/features/budget/hooks/useBudget";
import { gemiddeldePerPot } from "@/features/budget/lib/analyse";
import { groepeerPotjes, potjesTotalen, reeksVoorPot } from "@/features/budget/lib/analysePotjes";
import { dagenInMaand, huidigeMaand, maandNaam, maandVoortgang, parseBedrag } from "@/features/budget/lib/budget";
import { GROEPEN, limietVoorstel } from "@/features/budget/lib/inzicht";
import type { BudgetPot, PotGroep } from "@/features/budget/types";
import { Startpakket } from "../BudgetPotjes";

const GROEP_KLEUR: Record<PotGroep | "zonder", string> = {
  nodig: "bg-kb-nodig",
  wil: "bg-kb-wil",
  sparen: "bg-kb-sparen",
  zonder: "bg-kb-ink3",
};

/** Everything a save needs, so changing one field leaves the others as they are. */
const invoerVan = (p: BudgetPot, wijziging: Partial<PotInvoer>): PotInvoer => ({
  name: p.name,
  emoji: p.emoji,
  monthly_limit: p.monthly_limit,
  scope: p.scope,
  kind: p.kind,
  // Only send the group where the column exists (budget_groep.sql has run).
  ...(p.groep !== undefined ? { groep: p.groep } : {}),
  ...wijziging,
});

export default function BudgetPotjesPC() {
  const { huishouden } = useOutletContext<BudgetOutletContext>();
  const hhId = huishouden.household.id;
  const { euroRond } = useBedragen();
  const maand = huidigeMaand();
  const { data: potjes = [], isLoading } = usePotjes(hhId);
  const { data: uitgaven = {} } = useUitgavenPerPotje(hhId, maand);
  const { data: historie = [] } = useUitgavenHistorie(hhId, maand, 4);
  const [sheet, setSheet] = useState<{ open: boolean; pot?: BudgetPot }>({ open: false });
  const volgende = potjes.reduce((m, p) => Math.max(m, p.sort_order), 0) + 1;

  const gemiddeld = useMemo(() => gemiddeldePerPot(historie, 3), [historie]);
  const voorstellen = useMemo(() => {
    const uit: Record<string, { bedrag: number; maanden: number }> = {};
    for (const p of potjes) {
      const v = limietVoorstel(reeksVoorPot(historie, p.id), p.monthly_limit);
      if (v) uit[p.id] = v;
    }
    return uit;
  }, [potjes, historie]);
  const groepen = useMemo(() => groepeerPotjes(potjes), [potjes]);
  const totalen = useMemo(
    () => potjesTotalen(potjes, Object.fromEntries(Object.entries(voorstellen).map(([id, v]) => [id, v.bedrag]))),
    [potjes, voorstellen],
  );
  const heeftGroepKolom = potjes.some((p) => p.groep !== undefined);

  return (
    <div className="mx-auto w-full max-w-[90rem] px-8 pb-14 pt-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">Potjes</p>
          <h1 className="mt-0.5 text-[1.75rem] font-semibold leading-tight tracking-tight">
            {potjes.length > 0 ? `${euroRond(totalen.limiet)} per maand verdeeld` : "Verdeel je maandbudget"}
          </h1>
          <p className="mt-1 text-sm text-kb-ink2">
            {potjes.length > 0 ? (
              <>
                {potjes.length} potjes · <span className="capitalize">{maandNaam(maand)}</span>, dag {new Date().getDate()} van{" "}
                {dagenInMaand(maand)} · gemiddelde over de drie maanden ervoor
              </>
            ) : (
              "Geef elke soort uitgave een potje met een limiet."
            )}
          </p>
        </div>
        <Knop onClick={() => setSheet({ open: true })}>
          <Plus className="h-4 w-4" /> Nieuw potje
        </Knop>
      </header>

      {!isLoading && potjes.length === 0 ? (
        <div className="mt-8 max-w-3xl">
          <Startpakket householdId={hhId} />
        </div>
      ) : (
        // The side column only from 1640px: below that the table needs the full width.
        <div className="mt-6 grid gap-5 min-[1640px]:grid-cols-[minmax(0,1fr)_21rem] min-[1640px]:items-start">
          <div className="min-w-0 space-y-5">
            {groepen.map((g) => (
              <PotjesTabel
                key={g.id}
                titel={g.titel}
                potjes={g.potjes}
                householdId={hhId}
                uitgaven={uitgaven}
                gemiddeld={gemiddeld}
                voorstellen={voorstellen}
                tempo={maandVoortgang(maand)}
                metGroep={heeftGroepKolom}
                onBewerk={(pot) => setSheet({ open: true, pot })}
              />
            ))}
            <p className="px-1 text-xs text-kb-ink2">
              Persoonlijke potjes ziet alleen jij. Wat aan het eind van de maand over is, gaat naar sparen. Een limiet
              wijzig je hier direct: klik erin, typ het bedrag en druk op Enter.
            </p>
          </div>

          <aside className="grid content-start gap-4 lg:grid-cols-2 min-[1640px]:grid-cols-1">
            <TotalenKaart totalen={totalen} aantalVoorstellen={Object.keys(voorstellen).length} />
            <VerdelingKaart householdId={hhId} maand={maand} potjes={potjes} uitgaven={uitgaven} />
          </aside>
        </div>
      )}

      <PotSheet
        open={sheet.open}
        onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
        householdId={hhId}
        pot={sheet.pot}
        volgendeSortering={volgende}
      />
    </div>
  );
}

// ─── tabel ───────────────────────────────────────────────────────────────────

function PotjesTabel({
  titel,
  potjes,
  householdId,
  uitgaven,
  gemiddeld,
  voorstellen,
  tempo,
  metGroep,
  onBewerk,
}: {
  titel: string;
  potjes: BudgetPot[];
  householdId: string;
  uitgaven: Record<string, number>;
  gemiddeld: Record<string, number>;
  voorstellen: Record<string, { bedrag: number; maanden: number }>;
  tempo: number;
  metGroep: boolean;
  onBewerk: (pot: BudgetPot) => void;
}) {
  const { euro, euroRond } = useBedragen();
  const bewaar = useBewaarPotje(householdId);
  const zetGroep = useZetGroep(householdId);
  const heeftGem = Object.keys(gemiddeld).length > 0;
  const som = (f: (p: BudgetPot) => number) => potjes.reduce((s, p) => s + f(p), 0);
  const th = "px-2 py-2.5 text-[0.7rem] font-semibold uppercase tracking-[0.06em] text-kb-ink2 whitespace-nowrap";
  const td = "px-2 py-2.5 tabular-nums whitespace-nowrap";
  const select =
    "h-9 rounded-lg border border-kb-line-strong bg-white pl-2 pr-1 text-sm text-kb-ink outline-none transition-colors hover:border-kb-ink3 focus:border-kb-accent focus:ring-2 focus:ring-kb-accent/20 disabled:opacity-50";

  const sla = async (p: BudgetPot, wijziging: Partial<PotInvoer>, melding: string) => {
    try {
      await bewaar.mutateAsync({ id: p.id, invoer: invoerVan(p, wijziging) });
      toast.success(melding);
    } catch (err) {
      toast.error(foutTekst(err));
    }
  };

  return (
    <Kaart className="overflow-hidden">
      <div className="flex items-baseline justify-between gap-4 px-5 pb-2 pt-4">
        <h2 className="text-[0.95rem] font-semibold">{titel}</h2>
        <p className="text-xs tabular-nums text-kb-ink2">{euroRond(som((p) => p.monthly_limit))} per maand</p>
      </div>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[52rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-kb-line">
              <th className={`${th} pl-5 text-left`}>Potje</th>
              {metGroep && <th className={`${th} text-left`}>Groep</th>}
              <th className={`${th} text-left`}>Soort</th>
              <th className={`${th} text-right`}>Limiet</th>
              <th className={`${th} w-40 text-left`}>Deze maand</th>
              <th className={`${th} text-right`} title="Gemiddeld per maand over de drie maanden voor deze">
                Gem. 3 mnd
              </th>
              <th className={`${th} text-left`}>Voorstel</th>
              <th className={`${th} pr-5`}>
                <span className="sr-only">Acties</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {potjes.map((p) => {
              const uit = uitgaven[p.id] ?? 0;
              const gem = gemiddeld[p.id];
              const voorstel = voorstellen[p.id];
              return (
                <tr key={p.id} className="border-b border-kb-sunk transition-colors last:border-0 hover:bg-kb-sunk/40">
                  <td className="py-2.5 pl-5 pr-3">
                    <Link
                      to={`/budget/potjes/${p.id}`}
                      className="flex items-center gap-2.5 rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
                    >
                      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-kb-sunk text-base">
                        {p.emoji}
                      </span>
                      <span className="font-medium">{p.name}</span>
                      {p.scope === "personal" && (
                        <span title="Alleen jij ziet dit potje">
                          <Lock className="h-3 w-3 text-kb-ink3" aria-label="Alleen jij" />
                        </span>
                      )}
                    </Link>
                  </td>
                  {metGroep && (
                    <td className="px-2 py-2.5">
                      <span className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${GROEP_KLEUR[p.groep ?? "zonder"]}`} aria-hidden="true" />
                        <select
                          aria-label={`Groep van ${p.name}`}
                          value={p.groep ?? ""}
                          disabled={p.groep === undefined || zetGroep.isPending}
                          onChange={(e) =>
                            zetGroep.mutate(
                              { potId: p.id, groep: (e.target.value || null) as PotGroep | null },
                              { onError: (err) => toast.error(foutTekst(err)) },
                            )
                          }
                          className={select}
                        >
                          <option value="">Geen</option>
                          {GROEPEN.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.titel}
                            </option>
                          ))}
                        </select>
                      </span>
                    </td>
                  )}
                  <td className="px-2 py-2.5">
                    <select
                      aria-label={`Soort van ${p.name}`}
                      value={p.kind}
                      disabled={bewaar.isPending}
                      onChange={(e) => {
                        const kind = e.target.value as BudgetPot["kind"];
                        sla(p, { kind }, `${p.name} is nu ${kind === "vast" ? "een vast bedrag" : "flexibel"}`);
                      }}
                      className={select}
                      title={p.kind === "vast" ? "Gereserveerd geld, zoals huur: telt niet mee in veilig per dag" : "Uitgaven die je zelf stuurt, zoals boodschappen"}
                    >
                      <option value="flexibel">Flexibel</option>
                      <option value="vast">Vast</option>
                    </select>
                  </td>
                  <td className="px-2 py-2.5 text-right">
                    <LimietVeld
                      pot={p}
                      bezig={bewaar.isPending}
                      onBewaar={(bedrag) => sla(p, { monthly_limit: bedrag }, `Limiet van ${p.name}: ${euroRond(bedrag)}`)}
                    />
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="font-medium tabular-nums">{euroRond(uit)}</span>
                      <PotLabel pot={p} uit={uit} />
                    </span>
                    <span className="mt-1.5 block">
                      <Meter
                        uitgegeven={uit}
                        limiet={p.monthly_limit}
                        tempo={tempo}
                        vast={p.kind === "vast"}
                        label={`${p.name}: ${euro(uit)} van ${euroRond(p.monthly_limit)}`}
                      />
                    </span>
                  </td>
                  <td className={`${td} text-right`}>
                    {gem === undefined || !heeftGem ? (
                      <span className="text-kb-ink3">—</span>
                    ) : (
                      <>
                        <span className="block">{euroRond(gem)}</span>
                        {p.monthly_limit > 0 && (
                          <span className="block text-xs text-kb-ink3">{Math.round((gem / p.monthly_limit) * 100)}% v.d. limiet</span>
                        )}
                      </>
                    )}
                  </td>
                  <td className="px-2 py-2.5">
                    {voorstel ? (
                      <button
                        type="button"
                        disabled={bewaar.isPending}
                        onClick={() => sla(p, { monthly_limit: voorstel.bedrag }, `Limiet van ${p.name}: ${euroRond(voorstel.bedrag)}`)}
                        title={`De afgelopen ${voorstel.maanden} maanden gaf je gemiddeld zo'n ${euroRond(voorstel.bedrag)} uit. Klik om dat als limiet te nemen.`}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-kb-accent-soft px-2.5 py-1.5 text-xs font-medium text-kb-accent-ink transition-colors hover:bg-kb-accent-soft/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent disabled:opacity-50"
                      >
                        <Lightbulb className="h-3.5 w-3.5" />
                        {euroRond(voorstel.bedrag)} nemen
                      </button>
                    ) : (
                      <span className="text-xs text-kb-ink3">Past</span>
                    )}
                  </td>
                  <td className="py-2.5 pl-1 pr-3 text-right">
                    <span className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => onBewerk(p)}
                        aria-label={`${p.name} bewerken`}
                        title="Bewerken"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-kb-ink2 transition-colors hover:bg-kb-sunk hover:text-kb-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <Link
                        to={`/budget/potjes/${p.id}`}
                        aria-label={`${p.name} openen`}
                        title="Openen"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-kb-ink2 transition-colors hover:bg-kb-sunk hover:text-kb-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Link>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-kb-line bg-kb-sunk/40 font-semibold">
              <td className="py-3 pl-5 pr-3">Totaal</td>
              {metGroep && <td />}
              <td />
              <td className={`${td} text-right`}>{euroRond(som((p) => p.monthly_limit))}</td>
              <td className={td}>{euroRond(som((p) => uitgaven[p.id] ?? 0))}</td>
              <td className={`${td} text-right`}>{heeftGem ? euroRond(som((p) => gemiddeld[p.id] ?? 0)) : "—"}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
    </Kaart>
  );
}

/** The limit as a field you type into; saved on Enter or when you click away, Escape undoes. */
function LimietVeld({ pot, bezig, onBewaar }: { pot: BudgetPot; bezig: boolean; onBewaar: (bedrag: number) => void }) {
  const { verborgen, euroRond } = useBedragen();
  const tekst = (n: number) => String(n).replace(".", ",");
  const [waarde, setWaarde] = useState(() => tekst(pot.monthly_limit));
  useEffect(() => setWaarde(tekst(pot.monthly_limit)), [pot.monthly_limit]);

  // Hidden amounts stay hidden: no field showing the number.
  if (verborgen)
    return (
      <span className="tabular-nums text-kb-ink2" title="Toon de bedragen om de limiet te wijzigen">
        {euroRond(pot.monthly_limit)}
      </span>
    );

  const bevestig = () => {
    const bedrag = parseBedrag(waarde);
    if (!waarde.trim() || Math.abs(bedrag - pot.monthly_limit) < 0.005) {
      setWaarde(tekst(pot.monthly_limit));
      return;
    }
    onBewaar(bedrag);
  };
  const toets = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
    if (e.key === "Escape") {
      setWaarde(tekst(pot.monthly_limit));
      // Undo first, then leave the field without saving.
      requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
    }
  };

  return (
    <label className="inline-flex h-9 items-center gap-1 rounded-lg border border-kb-line-strong bg-white px-2 transition-colors focus-within:border-kb-accent focus-within:ring-2 focus-within:ring-kb-accent/20 hover:border-kb-ink3">
      <span className="text-kb-ink3" aria-hidden="true">
        €
      </span>
      <input
        aria-label={`Limiet per maand van ${pot.name}`}
        inputMode="decimal"
        value={waarde}
        disabled={bezig}
        onChange={(e) => setWaarde(e.target.value)}
        onBlur={bevestig}
        onKeyDown={toets}
        onFocus={(e) => e.currentTarget.select()}
        className="w-14 bg-transparent text-right tabular-nums text-kb-ink outline-none"
      />
    </label>
  );
}

function PotLabel({ pot, uit }: { pot: BudgetPot; uit: number }) {
  const { euroRond } = useBedragen();
  const rest = pot.monthly_limit - uit;
  if (rest < -0.005)
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap text-[0.7rem] font-semibold text-kb-crit-ink">
        <AlertOctagon className="h-3 w-3" /> {euroRond(-rest)} over
      </span>
    );
  if (pot.kind !== "vast" && pot.monthly_limit > 0 && uit >= pot.monthly_limit * 0.8)
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap text-[0.7rem] font-semibold text-kb-warn-ink">
        <AlertTriangle className="h-3 w-3" /> Bijna op
      </span>
    );
  return <span className="text-xs text-kb-ink3">nog {euroRond(rest)}</span>;
}

// ─── zijkolom ────────────────────────────────────────────────────────────────

function TotalenKaart({ totalen, aantalVoorstellen }: { totalen: ReturnType<typeof potjesTotalen>; aantalVoorstellen: number }) {
  const { euroRond } = useBedragen();
  const rijen = [
    ...GROEPEN.map((g) => ({ id: g.id, titel: g.titel, bedrag: totalen.perGroep[g.id] })),
    { id: "zonder" as const, titel: "Geen groep", bedrag: totalen.perGroep.zonder },
  ].filter((r) => r.bedrag > 0 || r.id !== "zonder");
  const v = totalen.verschilVoorstellen;
  return (
    <Kaart className="p-5">
      <p className="text-sm font-semibold">Samen</p>
      <p className="mt-2 text-[1.65rem] font-semibold leading-none tracking-tight tabular-nums">{euroRond(totalen.limiet)}</p>
      <p className="mt-1.5 text-xs text-kb-ink2">
        {euroRond(totalen.flexibel)} flexibel · {euroRond(totalen.vast)} vast gereserveerd
      </p>

      <div className="mt-4 flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-kb-sunk" aria-hidden="true">
        {rijen
          .filter((r) => r.bedrag > 0)
          .map((r) => (
            <span key={r.id} className={`h-full ${GROEP_KLEUR[r.id]}`} style={{ width: `${(r.bedrag / (totalen.limiet || 1)) * 100}%` }} />
          ))}
      </div>
      <ul className="mt-3 space-y-1.5">
        {rijen.map((r) => (
          <li key={r.id} className="flex items-center gap-2.5 text-sm">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${GROEP_KLEUR[r.id]}`} aria-hidden="true" />
            <span className="flex-1">{r.titel}</span>
            <span className="tabular-nums">{euroRond(r.bedrag)}</span>
            <span className="w-10 text-right text-xs tabular-nums text-kb-ink3">
              {totalen.limiet > 0 ? `${Math.round((r.bedrag / totalen.limiet) * 100)}%` : "—"}
            </span>
          </li>
        ))}
      </ul>

      {aantalVoorstellen > 0 && (
        <p className="mt-4 flex items-start gap-2 rounded-xl bg-kb-accent-soft px-3 py-2.5 text-xs text-kb-accent-ink">
          <Lightbulb className="mt-px h-3.5 w-3.5 shrink-0" />
          <span>
            {aantalVoorstellen === 1 ? "1 potje heeft" : `${aantalVoorstellen} potjes hebben`} een limiet die niet bij je uitgaven
            past. Neem je alle voorstellen over, dan verdeel je{" "}
            <strong className="tabular-nums">
              {Math.abs(v) < 0.5 ? "evenveel" : `${euroRond(Math.abs(v))} ${v > 0 ? "meer" : "minder"}`}
            </strong>{" "}
            per maand.
          </span>
        </p>
      )}
    </Kaart>
  );
}
