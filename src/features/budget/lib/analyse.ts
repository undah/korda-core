// src/features/budget/lib/analyse.ts — the sums behind the PC screens: spending day by
// day, where each pot is heading, and how this month compares with earlier ones.
// No React, no Supabase: plain data in, plain data out.
import { dagenInMaand, huidigeMaand, isZelfdeMaand, verschuifMaand } from "./budget";
import { inkomenVan } from "./inzicht";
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

/** A change as "+12%" or "−3%". */
export const procent = (f: number) => `${f > 0 ? "+" : f < 0 ? "−" : ""}${Math.abs(Math.round(f * 100))}%`;

/** Relative difference, or null when there's nothing to compare with. */
export const verschil = (waarde: number, basis: number | undefined | null) =>
  basis && basis > 0 ? (waarde - basis) / basis : null;

// ─── perioden ────────────────────────────────────────────────────────────────

export type Bereik = 3 | 6 | 12 | "jaar";
export type Periode = "maand" | "kwartaal" | "jaar";

/** The months from `van` through `tot`, oldest first. */
export function maandenTussen(van: BudgetMonth, tot: BudgetMonth): BudgetMonth[] {
  const uit: BudgetMonth[] = [];
  for (let m = van; sleutel(m) <= sleutel(tot); m = verschuifMaand(m, 1)) uit.push(m);
  return uit;
}

/**
 * The months the Analyse page looks at: whole months only, ending with last
 * month (a running month would pull every average down). "jaar" is January
 * through last month; in January, when there's no whole month yet, January.
 */
export function analyseMaanden(bereik: Bereik, nu = new Date()): BudgetMonth[] {
  const huidig = huidigeMaand(nu);
  const eind = verschuifMaand(huidig, -1);
  if (bereik !== "jaar") return maandenTussen(verschuifMaand(eind, -(bereik - 1)), eind);
  if (huidig.month === 1) return [huidig];
  return maandenTussen({ year: huidig.year, month: 1 }, eind);
}

/** As many months, right before these. */
export const periodeErvoor = (maanden: BudgetMonth[]) =>
  maanden.length ? maandenTussen(verschuifMaand(maanden[0], -maanden.length), verschuifMaand(maanden[0], -1)) : [];

/**
 * The quarter or year `anker` falls in, as far as it has gone: months after
 * this one aren't there yet. `alle` is every month of the period, for budgets.
 */
export function periodeVan(soort: Periode, anker: BudgetMonth, nu = new Date()) {
  const begin =
    soort === "maand"
      ? anker
      : soort === "kwartaal"
        ? { year: anker.year, month: anker.month - ((anker.month - 1) % 3) }
        : { year: anker.year, month: 1 };
  const lengte = soort === "maand" ? 1 : soort === "kwartaal" ? 3 : 12;
  const alle = maandenTussen(begin, verschuifMaand(begin, lengte - 1));
  const huidig = huidigeMaand(nu);
  const maanden = alle.filter((m) => sleutel(m) <= sleutel(huidig));
  const lopend = maanden.some((m) => isZelfdeMaand(m, huidig));
  return { alle, maanden, lopend };
}

/** "Q4 2026" or "2026". */
export const periodeNaam = (soort: Periode, anker: BudgetMonth) =>
  soort === "jaar" ? String(anker.year) : soort === "kwartaal" ? `Q${Math.ceil(anker.month / 3)} ${anker.year}` : sleutel(anker);

// ─── per maand ───────────────────────────────────────────────────────────────

/**
 * Spending in a set of transactions: money out that isn't income or a transfer
 * between own accounts, with refunds taken off. Assigned to a pot or not.
 */
export const uitgavenVan = (transacties: TxMetDelen[]) =>
  rond(transacties.filter((t) => !t.soort).reduce((s, t) => s - t.amount, 0));

export type MaandCijfers = { maand: BudgetMonth; inkomen: number; uitgaven: number; over: number };

/** Income, spending and what was left, month by month. */
export function cijfersPerMaand(transacties: TxMetDelen[], maanden: BudgetMonth[]): MaandCijfers[] {
  return maanden.map((maand) => {
    const deze = transacties.filter((t) => inMaand(t, maand));
    const inkomen = inkomenVan(deze);
    const uitgaven = uitgavenVan(deze);
    return { maand, inkomen, uitgaven, over: rond(inkomen - uitgaven) };
  });
}

/** Each pot's spending per month (same order as `maanden`); refunds lower it, never below 0. */
export function potPerMaand(regels: UitgaveRegel[], maanden: BudgetMonth[]): Record<string, number[]> {
  const index = new Map(maanden.map((m, i) => [sleutel(m), i]));
  const uit: Record<string, number[]> = {};
  for (const r of regels) {
    const i = index.get(r.booked_on.slice(0, 7));
    if (i === undefined) continue;
    (uit[r.pot_id] ??= new Array<number>(maanden.length).fill(0))[i] -= r.amount;
  }
  for (const k of Object.keys(uit)) uit[k] = uit[k].map((v) => rond(Math.max(0, v)));
  return uit;
}

/** Add up per pot over all months (pot id → euros). */
export const somPerPot = (perMaand: Record<string, number[]>) =>
  Object.fromEntries(Object.entries(perMaand).map(([k, v]) => [k, rond(v.reduce((s, x) => s + x, 0))]));

/** The heatmap's step for a share of the limit: 0 under 70%, 1 to 90%, 2 to 100%, 3 over. */
export function heatStap(uit: number, limiet: number): 0 | 1 | 2 | 3 | null {
  if (limiet <= 0) return null;
  const f = uit / limiet;
  return f > 1 + 1e-9 ? 3 : f >= 0.9 ? 2 : f >= 0.7 ? 1 : 0;
}

/** What fixed pots took each month together. */
export function vastPerMaand(regels: UitgaveRegel[], vast: Set<string>, maanden: BudgetMonth[]): number[] {
  const per = potPerMaand(
    regels.filter((r) => vast.has(r.pot_id)),
    maanden,
  );
  return maanden.map((_, i) => rond(Object.values(per).reduce((s, v) => s + v[i], 0)));
}

/**
 * The average day per weekday (Monday first): what went out on all Mondays in
 * the period, over the number of Mondays the period had.
 */
export function perWeekdag(regels: UitgaveRegel[], maanden: BudgetMonth[]): number[] {
  const som = new Array<number>(7).fill(0);
  const keer = new Array<number>(7).fill(0);
  const wd = (j: number, m: number, d: number) => (new Date(j, m - 1, d).getDay() + 6) % 7;
  const binnen = new Set(maanden.map(sleutel));
  for (const m of maanden) for (let d = 1; d <= dagenInMaand(m); d++) keer[wd(m.year, m.month, d)] += 1;
  for (const r of regels) {
    if (!binnen.has(r.booked_on.slice(0, 7))) continue;
    const [j, m, d] = r.booked_on.slice(0, 10).split("-").map(Number);
    som[wd(j, m, d)] -= r.amount;
  }
  return som.map((s, i) => (keer[i] ? rond(Math.max(0, s) / keer[i]) : 0));
}

/**
 * The biggest counterparties now, each with how it moved against the period
 * before (null when it didn't show up then).
 */
export function tegenpartijTrend(nu: TxMetDelen[], ervoor: TxMetDelen[], aantal = 6) {
  const toen = new Map(grootsteTegenpartijen(ervoor, Infinity).map((t) => [norm(t.naam), t.bedrag]));
  return grootsteTegenpartijen(nu, aantal).map((t) => ({ ...t, trend: verschil(t.bedrag, toen.get(norm(t.naam))) }));
}

/**
 * Months that got an extra payday: with weekly or four-weekly pay most months
 * have four, some five. Counts the months with more paydays than the usual
 * number (the most common one), only when pay comes more than once a month.
 */
export function extraLoonMaanden(transacties: TxMetDelen[], maanden: BudgetMonth[]) {
  const dagen = maanden.map(
    (m) => new Set(transacties.filter((t) => t.soort === "inkomen" && t.amount > 0 && inMaand(t, m)).map((t) => t.booked_on.slice(0, 10))).size,
  );
  const tel = new Map<number, number>();
  for (const d of dagen) if (d > 0) tel.set(d, (tel.get(d) ?? 0) + 1);
  const gewoon = [...tel.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
  if (gewoon < 2) return 0;
  return dagen.filter((d) => d > gewoon).length;
}

/** Per pot, the average of the months in which the household spent anything (indexes into the series). */
export function gemiddeldeMaand(perPot: Record<string, number[]>, indexen: number[]): Record<string, number> {
  const bruikbaar = indexen.filter((i) => Object.values(perPot).some((v) => (v[i] ?? 0) > 0));
  if (!bruikbaar.length) return {};
  return Object.fromEntries(
    Object.entries(perPot).map(([k, v]) => [k, rond(bruikbaar.reduce((s, i) => s + (v[i] ?? 0), 0) / bruikbaar.length)]),
  );
}

/**
 * Where each pot ends a quarter or year that's still running: what the months
 * behind us took, plus the running month's forecast, plus a normal month for
 * every month still to come (a fixed pot at least its limit; a pot with no
 * history its limit).
 */
export function prognoseVoorPeriode(
  potjes: BudgetPot[],
  gedaan: Record<string, number>,
  dezeMaand: Record<string, number>,
  normaal: Record<string, number>,
  nogTeGaan: number,
): Record<string, number> {
  return Object.fromEntries(
    potjes.map((p) => {
      const gewoon = normaal[p.id] ?? p.monthly_limit;
      const perMaand = p.kind === "vast" ? Math.max(p.monthly_limit, gewoon) : gewoon;
      return [p.id, rond((gedaan[p.id] ?? 0) + (dezeMaand[p.id] ?? 0) + nogTeGaan * perMaand)];
    }),
  );
}

/**
 * Which months have anything in them at all. A household that linked its bank
 * in August has nothing before it; averages go over the months that count.
 */
export const actieveMaanden = (cijfers: MaandCijfers[], perPot: Record<string, number[]>) =>
  cijfers.map((c, i) => c.inkomen !== 0 || c.uitgaven !== 0 || Object.values(perPot).some((v) => (v[i] ?? 0) > 0));

/** The average over the months that count; 0 when none do. */
export function gemiddeldActief(waarden: number[], actief: boolean[]) {
  const tel = actief.filter(Boolean).length;
  return tel ? rond(waarden.reduce((s, v, i) => s + (actief[i] ? v : 0), 0) / tel) : 0;
}

/**
 * How fixed costs moved: the last month against the first full one. The first
 * month with data is left out when there are enough, as bank history usually
 * starts halfway through it. Null with too little to go on.
 */
export function vastVerandering(reeks: number[], actief: boolean[]) {
  const idx = reeks.map((_, i) => i).filter((i) => actief[i] && reeks[i] > 0);
  const bruikbaar = idx.length >= 3 ? idx.slice(1) : idx;
  if (bruikbaar.length < 2) return null;
  const [van, tot] = [bruikbaar[0], bruikbaar[bruikbaar.length - 1]];
  return { van, verschil: rond(reeks[tot] - reeks[van]) };
}
