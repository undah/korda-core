// src/features/budget/lib/analyse.ts — the sums behind the PC screens: spending day by
// day, where each pot is heading, and how this month compares with earlier ones.
// No React, no Supabase: plain data in, plain data out.
import { dagenInMaand, huidigeMaand, isZelfdeMaand } from "./budget";
import type { BudgetMonth, BudgetPot, TxMetDelen } from "../types";

/** One line of spending as budget_tx_lines gives it (a split counts per part). */
export type UitgaveRegel = { pot_id: string; amount: number; booked_on: string };

const rond = (n: number) => Math.round(n * 100) / 100;
const sleutel = (m: BudgetMonth) => `${m.year}-${String(m.month).padStart(2, "0")}`;
const inMaand = (r: { booked_on: string }, m: BudgetMonth) => r.booked_on.startsWith(sleutel(m));
const dagVan = (r: { booked_on: string }) => Number(r.booked_on.slice(8, 10));

/**
 * Spending added up day by day: index 0 is the total through day 1. Refunds
 * lower it. As long as the month has days.
 */
export function opgeteldPerDag(regels: UitgaveRegel[], maand: BudgetMonth): number[] {
  const perDag = new Array<number>(dagenInMaand(maand)).fill(0);
  for (const r of regels) if (inMaand(r, maand)) perDag[dagVan(r) - 1] -= r.amount;
  let som = 0;
  return perDag.map((v) => rond((som += v)));
}

/** Of these months, the ones with any spending at all (a new household has empty ones). */
export function maandenMetUitgaven(regels: UitgaveRegel[], maanden: BudgetMonth[]) {
  return maanden.filter((m) => regels.some((r) => inMaand(r, m)));
}

/**
 * The usual running total, day by day (31 long), averaged over the earlier
 * months that had spending. A shorter month keeps its final total for the days
 * it doesn't have. Empty when there's no earlier month to go on.
 */
export function gemiddeldPerDag(regels: UitgaveRegel[], maanden: BudgetMonth[]): number[] {
  const bruikbaar = maandenMetUitgaven(regels, maanden);
  if (bruikbaar.length === 0) return [];
  const reeksen = bruikbaar.map((m) => opgeteldPerDag(regels, m));
  return Array.from({ length: 31 }, (_, i) =>
    rond(reeksen.reduce((s, r) => s + r[Math.min(i, r.length - 1)], 0) / reeksen.length),
  );
}

/**
 * Where each pot ends the month. A month that's over: what it took. A fixed
 * pot: its limit, or more if it already took more. A flexible pot: what it took
 * so far plus what it usually takes in the rest of the month (after today, in
 * the earlier months it was used); a pot with no history goes on at its pace,
 * or counts on its limit in the first days, when a pace means nothing yet.
 */
export function prognosePerPot(
  potjes: BudgetPot[],
  uitgaven: Record<string, number>,
  regels: UitgaveRegel[],
  maand: BudgetMonth,
  eerder: BudgetMonth[],
  nu = new Date(),
): Record<string, number> {
  const lopend = isZelfdeMaand(maand, huidigeMaand(nu));
  const dag = nu.getDate();
  const dagen = dagenInMaand(maand);
  const uit: Record<string, number> = {};
  for (const p of potjes) {
    const nuUit = uitgaven[p.id] ?? 0;
    if (!lopend) uit[p.id] = nuUit;
    else if (p.kind === "vast") uit[p.id] = Math.max(p.monthly_limit, nuUit);
    else {
      const eigen = regels.filter((r) => r.pot_id === p.id);
      const hist = eerder.filter((m) => eigen.some((r) => inMaand(r, m)));
      if (hist.length > 0) {
        const rest =
          hist.reduce(
            (s, m) =>
              s + Math.max(0, eigen.filter((r) => inMaand(r, m) && dagVan(r) > dag).reduce((t, r) => t - r.amount, 0)),
            0,
          ) / hist.length;
        uit[p.id] = rond(nuUit + rest);
      } else uit[p.id] = dag < 4 ? Math.max(nuUit, p.monthly_limit) : rond((nuUit / dag) * dagen);
    }
  }
  return uit;
}

/**
 * What each pot took in an average month, over the last `aantal` months before
 * the final entry of `historie` (that one is the month being looked at). Only
 * months in which the household spent anything count. Pots with nothing in
 * those months get 0; with no usable month at all the result is empty.
 */
export function gemiddeldePerPot(
  historie: Array<{ maand: BudgetMonth; perPot: Record<string, number> }>,
  aantal = 3,
): Record<string, number> {
  const eerder = historie
    .slice(0, -1)
    .slice(-aantal)
    .filter((r) => Object.values(r.perPot).some((v) => v > 0));
  if (eerder.length === 0) return {};
  const ids = new Set(eerder.flatMap((r) => Object.keys(r.perPot)));
  return Object.fromEntries(
    [...ids].map((id) => [id, rond(eerder.reduce((s, r) => s + (r.perPot[id] ?? 0), 0) / eerder.length)]),
  );
}

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Who the money went to: spending only (income and transfers between own
 * accounts left out), grouped by counterparty, largest first.
 */
export function grootsteTegenpartijen(transacties: TxMetDelen[], aantal = 5) {
  const per = new Map<string, { naam: string; aantal: number; bedrag: number }>();
  for (const t of transacties) {
    if (t.amount >= 0 || t.soort) continue;
    const naam = (t.counterparty || t.description || "").trim();
    const k = norm(naam);
    if (!k) continue;
    const rij = per.get(k) ?? { naam, aantal: 0, bedrag: 0 };
    rij.aantal += 1;
    rij.bedrag = rond(rij.bedrag - t.amount);
    per.set(k, rij);
  }
  return [...per.values()].sort((a, b) => b.bedrag - a.bedrag).slice(0, aantal);
}

/** Payments nobody has put in a pot yet (the same test as quick sorting uses). */
export const nietIngedeeld = (transacties: TxMetDelen[]) =>
  transacties.filter((t) => !t.pot_id && !t.splits.length && !t.soort);

/** Relative difference, or null when there's nothing to compare with. */
export const verschil = (waarde: number, basis: number | undefined | null) =>
  basis && basis > 0 ? (waarde - basis) / basis : null;
