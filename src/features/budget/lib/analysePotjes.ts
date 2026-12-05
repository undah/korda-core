// src/features/budget/lib/analysePotjes.ts — the sums behind the PC screens for pots and fixed
// costs: one pot's year, who its money goes to, and when each fixed cost falls due.
// No React, no Supabase: plain data in, plain data out.
import { dagenInMaand, huidigeMaand, isZelfdeMaand, verschuifMaand } from "./budget";
import { jaarBedrag, maandBedrag, type VasteLastStatus } from "./inzicht";
import type { UitgaveRegel } from "./analyse";
import type { BudgetMonth, BudgetPot, BudgetRecurring, PotGroep, TxMetDelen } from "../types";

const rond = (n: number) => Math.round(n * 100) / 100;
const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const eerder = (a: BudgetMonth, b: BudgetMonth) => a.year < b.year || (a.year === b.year && a.month < b.month);

export type Historie = Array<{ maand: BudgetMonth; perPot: Record<string, number> }>;
export type MaandPunt = { maand: BudgetMonth; bedrag: number };

// ─── potjes ──────────────────────────────────────────────────────────────────

/** One pot's spending per month, out of the household's history (oldest first). */
export const reeksVoorPot = (historie: Historie, potId: string): MaandPunt[] =>
  historie.map((h) => ({ maand: h.maand, bedrag: h.perPot[potId] ?? 0 }));

/** Only the spending lines of one pot. */
export const regelsVanPot = (regels: UitgaveRegel[], potId: string) => regels.filter((r) => r.pot_id === potId);

/** Shared pots first, then personal ones, each with what they may take together. */
export function groepeerPotjes(potjes: BudgetPot[]) {
  return (
    [
      { id: "shared", titel: "Gedeeld" },
      { id: "personal", titel: "Persoonlijk" },
    ] as const
  )
    .map((g) => {
      const lijst = potjes.filter((p) => p.scope === g.id);
      return { ...g, potjes: lijst, limiet: rond(lijst.reduce((s, p) => s + p.monthly_limit, 0)) };
    })
    .filter((g) => g.potjes.length > 0);
}

/**
 * What the pots may take together: in all, flexible against fixed, per
 * needs/wants/saving group, and what the total becomes when every suggested
 * limit (pot id → amount) is taken over.
 */
export function potjesTotalen(potjes: BudgetPot[], voorstellen: Record<string, number> = {}) {
  const perGroep: Record<PotGroep | "zonder", number> = { nodig: 0, wil: 0, sparen: 0, zonder: 0 };
  let flexibel = 0;
  let vast = 0;
  let naVoorstellen = 0;
  for (const p of potjes) {
    perGroep[p.groep ?? "zonder"] += p.monthly_limit;
    if (p.kind === "vast") vast += p.monthly_limit;
    else flexibel += p.monthly_limit;
    naVoorstellen += voorstellen[p.id] ?? p.monthly_limit;
  }
  const limiet = flexibel + vast;
  return {
    limiet: rond(limiet),
    flexibel: rond(flexibel),
    vast: rond(vast),
    perGroep: Object.fromEntries(Object.entries(perGroep).map(([k, v]) => [k, rond(v)])) as typeof perGroep,
    naVoorstellen: rond(naVoorstellen),
    /** Positive: taking every suggestion makes the pots take more. */
    verschilVoorstellen: rond(naVoorstellen - limiet),
  };
}

/**
 * One pot over a run of months, the last of which is the month being looked
 * at (so it's left out of the comparison). Only months it was used in count
 * towards the average, highest and lowest.
 */
export function potJaarCijfers(reeks: MaandPunt[], limiet: number) {
  const vorigeMaanden = reeks.slice(0, -1);
  const gebruikt = vorigeMaanden.filter((r) => r.bedrag > 0);
  const gemiddeld = gebruikt.length ? rond(gebruikt.reduce((s, r) => s + r.bedrag, 0) / gebruikt.length) : null;
  const gesorteerd = [...gebruikt].sort((a, b) => b.bedrag - a.bedrag);
  return {
    vorige: vorigeMaanden.length ? vorigeMaanden[vorigeMaanden.length - 1].bedrag : 0,
    gemiddeld,
    hoogste: gesorteerd[0] ?? null,
    laagste: gesorteerd[gesorteerd.length - 1] ?? null,
    maandenGebruikt: gebruikt.length,
    keerOver: limiet > 0 ? gebruikt.filter((r) => r.bedrag > limiet + 0.005).length : 0,
  };
}

/**
 * Who this pot's money went to, by the part of each payment that landed in it
 * (`deel`: negative is spending, a refund lowers it). Largest first.
 */
export function tegenpartijenInPot(transacties: Array<TxMetDelen & { deel: number }>, aantal = 6) {
  const per = new Map<string, { naam: string; aantal: number; bedrag: number }>();
  for (const t of transacties) {
    const naam = (t.counterparty || t.description || "Onbekend").trim();
    const k = norm(naam);
    const rij = per.get(k) ?? { naam, aantal: 0, bedrag: 0 };
    if (t.deel < 0) rij.aantal += 1;
    rij.bedrag = rond(rij.bedrag - t.deel);
    per.set(k, rij);
  }
  return [...per.values()]
    .filter((r) => r.bedrag > 0)
    .map((r) => ({ ...r, gemiddeld: rond(r.bedrag / Math.max(1, r.aantal)) }))
    .sort((a, b) => b.bedrag - a.bedrag)
    .slice(0, aantal);
}

export const WEEKDAGEN = ["ma", "di", "wo", "do", "vr", "za", "zo"] as const;

/** Spending per day of the week, Monday first (refunds lower it, never below zero). */
export function perWeekdag(regels: UitgaveRegel[]): number[] {
  const uit = new Array<number>(7).fill(0);
  for (const r of regels) {
    const [j, m, d] = r.booked_on.slice(0, 10).split("-").map(Number);
    const dag = (new Date(j, m - 1, d).getDay() + 6) % 7;
    uit[dag] -= r.amount;
  }
  return uit.map((v) => rond(Math.max(0, v)));
}

// ─── vaste lasten ────────────────────────────────────────────────────────────

/**
 * Where a fixed cost stands in a month. "laat": a running month, more than
 * three days past its day and not seen yet. "niet_gezien": a month that's over
 * without a matching payment (a bank that isn't linked looks the same, so it's
 * worded softly). "geen": doesn't fall due in this month at all.
 */
export type VervalStand = "betaald" | "komt" | "laat" | "niet_gezien" | "geen";

export function vervalStand(st: VasteLastStatus, maand: BudgetMonth, nu = new Date()): VervalStand {
  if (!st.dezeMaand) return "geen";
  if (st.betaald) return "betaald";
  const huidig = huidigeMaand(nu);
  if (isZelfdeMaand(maand, huidig)) return nu.getDate() > st.vervaldag + 3 ? "laat" : "komt";
  return eerder(maand, huidig) ? "niet_gezien" : "komt";
}

/** The month as days (index 0 is the 1st), each with the fixed costs due that day. */
export function vervalKalender(statussen: VasteLastStatus[], maand: BudgetMonth): VasteLastStatus[][] {
  const dagen = Array.from({ length: dagenInMaand(maand) }, () => [] as VasteLastStatus[]);
  for (const s of statussen) if (s.dezeMaand) dagen[s.vervaldag - 1]?.push(s);
  return dagen;
}

/** Paid and still to go in a month: amounts and counts. Paid counts what actually went out. */
export function maandStand(statussen: VasteLastStatus[], maand: BudgetMonth, nu = new Date()) {
  let betaald = 0;
  let betaaldAantal = 0;
  let open = 0;
  let openAantal = 0;
  let laat = 0;
  for (const s of statussen) {
    const stand = vervalStand(s, maand, nu);
    if (stand === "geen") continue;
    if (stand === "betaald") {
      betaald += -s.betaald!.amount;
      betaaldAantal += 1;
    } else {
      open += s.last.amount;
      openAantal += 1;
      if (stand === "laat") laat += 1;
    }
  }
  return { betaald: rond(betaald), betaaldAantal, open: rond(open), openAantal, laat };
}

/**
 * What the fixed costs take in each of the coming months, from `vanaf` on:
 * every monthly one, plus the yearly ones in their own month.
 */
export function lastenPerMaand(lasten: BudgetRecurring[], vanaf: BudgetMonth, aantal = 12) {
  return Array.from({ length: aantal }, (_, i) => {
    const maand = verschuifMaand(vanaf, i);
    const hier = lasten.filter((l) => l.cadence === "maand" || l.month_of_year === maand.month);
    return {
      maand,
      bedrag: rond(hier.reduce((s, l) => s + l.amount, 0)),
      jaarlijks: hier.filter((l) => l.cadence === "jaar"),
    };
  });
}

/** A recorded price change: old and new price, and what it means per year. */
export function prijsWijziging(l: BudgetRecurring) {
  if (l.previous_amount === null || Math.abs(l.previous_amount - l.amount) < 0.005) return null;
  const perJaar = rond((l.amount - l.previous_amount) * (l.cadence === "jaar" ? 1 : 12));
  return {
    oud: l.previous_amount,
    nieuw: l.amount,
    perJaar,
    procent: l.previous_amount > 0 ? (l.amount - l.previous_amount) / l.previous_amount : null,
  };
}

/** Fixed costs added up: per month (yearly ones spread out), per year, and subscriptions alone. */
export function vasteLastenTotalen(lasten: BudgetRecurring[]) {
  const abo = lasten.filter((l) => l.is_subscription);
  return {
    maand: rond(lasten.reduce((s, l) => s + maandBedrag(l), 0)),
    jaar: rond(lasten.reduce((s, l) => s + jaarBedrag(l), 0)),
    aboJaar: rond(abo.reduce((s, l) => s + jaarBedrag(l), 0)),
    aboAantal: abo.length,
    prijsStijgingJaar: rond(
      lasten.reduce((s, l) => s + Math.max(0, prijsWijziging(l)?.perJaar ?? 0), 0),
    ),
  };
}
