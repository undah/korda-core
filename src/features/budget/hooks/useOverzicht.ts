// src/features/budget/hooks/useOverzicht.ts — what both overviews (phone and PC) are built on,
// and the local notifications they raise when the app is opened.
import { useEffect, useMemo } from "react";
import { potSignaal } from "../components/PotMeter";
import { huidigeMaand, isZelfdeMaand, maandVoortgang } from "../lib/budget";
import { komtEraan, vasteLastenDezeMaand, veiligeRuimte, weekoverzicht } from "../lib/inzicht";
import { meldEenmalig, weekSleutel } from "../lib/meldingen";
import type { BudgetMonth } from "../types";
import { usePotjes, useUitgavenPerPotje, type Huishouden } from "./useBudget";
import { useMeldingVoorkeuren, useRekeningen, useSchuldOverzicht, useTransacties, useVasteLasten } from "./useBudgetData";

export function useOverzicht(huishouden: Huishouden, maand: BudgetMonth) {
  const hhId = huishouden.household.id;
  const { data: potjes = [], isLoading } = usePotjes(hhId);
  const { data: rekeningen, isLoading: rekeningenLaden } = useRekeningen(hhId);
  // Ask to link ING only until the household has a bank account it can see.
  const heeftBank = rekeningenLaden || !!rekeningen?.some((r) => r.provider === "enable_banking");
  const { data: uitgaven = {} } = useUitgavenPerPotje(hhId, maand);
  const ditIsNu = isZelfdeMaand(maand, huidigeMaand());
  const tempo = ditIsNu ? maandVoortgang(maand) : undefined;
  const { data: lasten = [] } = useVasteLasten(hhId);
  const { data: maandTx = [] } = useTransacties(hhId, maand);
  const { data: recenteTx = [] } = useTransacties(hhId, huidigeMaand(), 2);
  const { data: uit = [] } = useMeldingVoorkeuren();
  const { standen: schulden } = useSchuldOverzicht(hhId);
  const aankomend = useMemo(
    () => (ditIsNu ? komtEraan(vasteLastenDezeMaand(lasten, maandTx, maand), schulden) : []),
    [ditIsNu, lasten, maandTx, maand, schulden],
  );
  const ruimte = useMemo(
    () => veiligeRuimte(potjes, uitgaven, aankomend, maand),
    [potjes, uitgaven, aankomend, maand],
  );

  const totaal = useMemo(() => {
    const limiet = potjes.reduce((s, p) => s + p.monthly_limit, 0);
    const uit = potjes.reduce((s, p) => s + (uitgaven[p.id] ?? 0), 0);
    return { limiet, uit, over: limiet - uit };
  }, [potjes, uitgaven]);

  // Worst first: over the limit, then nearly empty, then "will run out early".
  const aandacht = useMemo(() => {
    const gewicht = { over: 0, bijna: 1, ok: 2 } as const;
    return potjes
      .map((p) => ({ pot: p, uit: uitgaven[p.id] ?? 0, ...potSignaal(uitgaven[p.id] ?? 0, p, maand) }))
      .filter((r) => r.status !== "ok" || r.opDag)
      .sort((a, b) => gewicht[a.status] - gewicht[b.status] || (a.opDag ?? 99) - (b.opDag ?? 99));
  }, [potjes, uitgaven, maand]);

  // Local notifications: a pot crossing 80% or its limit (once per pot per month),
  // and on Sundays a weekly recap (once per week). Shown when the app is opened.
  useEffect(() => {
    if (!ditIsNu || potjes.length === 0) return;
    const m = `${maand.year}-${maand.month}`;
    for (const r of aandacht) {
      const url = `/budget/potjes/${r.pot.id}`;
      if (r.status === "over" && !uit.includes("potje_over"))
        meldEenmalig(`${r.pot.id}:${m}:over`, `${r.pot.emoji} ${r.pot.name} is over de limiet`, "Kijk in KordaBudget wat er nog kan.", url);
      else if (r.status === "bijna" && !uit.includes("potje_bijna"))
        meldEenmalig(`${r.pot.id}:${m}:bijna`, `${r.pot.emoji} ${r.pot.name} is bijna op`, "Je zit boven de 80% van de limiet.", url);
    }
    const w = weekoverzicht(recenteTx, potjes);
    if (w.deze > 0 && new Date().getDay() === 0 && !uit.includes("week")) {
      const vergelijk = w.vorige > 0 ? `, ${w.verschil > 0 ? "meer" : "minder"} dan vorige week` : "";
      meldEenmalig(
        `week:${hhId}:${weekSleutel()}`,
        "Je week in KordaBudget",
        `€ ${Math.round(w.deze)} uitgegeven${vergelijk}.`,
      );
    }
  }, [ditIsNu, aandacht, recenteTx, potjes, maand, hhId, uit]);

  // Shared pots first, each group in its own order.
  const gesorteerd = useMemo(
    () =>
      [...potjes].sort((a, b) =>
        a.scope === b.scope ? a.sort_order - b.sort_order : a.scope === "shared" ? -1 : 1,
      ),
    [potjes],
  );

  return {
    hhId,
    potjes,
    gesorteerd,
    isLoading,
    heeftBank,
    uitgaven,
    ditIsNu,
    tempo,
    lasten,
    maandTx,
    recenteTx,
    aankomend,
    ruimte,
    totaal,
    aandacht,
  };
}

export type AandachtRegel = ReturnType<typeof useOverzicht>["aandacht"][number];
