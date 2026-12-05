// src/features/budget/lib/schulden.ts — the sums behind Meer → Schulden.
// No React, no Supabase: plain data in, plain data out.
import { dagenInMaand, huidigeMaand, maandGrenzen, verschuifMaand } from "./budget";
import type { BudgetDebt, BudgetDebtPayment, BudgetMonth, SchuldSoort } from "../types";

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const rond = (n: number) => Math.round(n * 100) / 100;
/** Local date as YYYY-MM-DD (never toISOString: that is UTC). */
export const dagSleutel = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const inMaand = (iso: string, m: BudgetMonth) => {
  const { van, tot } = maandGrenzen(m);
  return iso >= van && iso < tot;
};

export const SOORTEN: Array<{ id: SchuldSoort; titel: string }> = [
  { id: "regeling", titel: "Betalingsregeling" },
  { id: "lening", titel: "Lening" },
  { id: "krediet", titel: "Krediet" },
  { id: "studieschuld", titel: "Studieschuld" },
  { id: "overig", titel: "Overig" },
];
export const soortTitel = (s: SchuldSoort) => SOORTEN.find((x) => x.id === s)?.titel ?? "Schuld";

/** The few fields of a transaction the debt sums need (pot_id: where it was booked, when known). */
export type SchuldTx = { id: string; booked_on: string; amount: number; counterparty: string | null; pot_id?: string | null };

export type Betaling = { datum: string; bedrag: number; bron: "bank" | "hand"; id: string; potId?: string | null };

/**
 * A debt paid to the same party as a fixed cost (either name containing the
 * other) is already counted as that fixed cost: sums that add both leave the
 * debt out.
 */
export function alsVasteLast(
  schuld: { counterparty: string | null },
  lasten: ReadonlyArray<{ counterparty: string | null }>,
): boolean {
  const d = norm(schuld.counterparty);
  if (!d) return false;
  return lasten.some((l) => {
    const c = norm(l.counterparty);
    return !!c && (c.includes(d) || d.includes(c));
  });
}

/**
 * Every payment per debt: outgoing transactions to the debt's counterparty, plus
 * the ones marked by hand. A hand-marked payment only counts in a month where
 * the bank shows nothing for that debt, so "al betaald" followed by the real
 * transfer never counts twice. One transaction goes to one debt: the one whose
 * instalment is closest, when two debts share a counterparty.
 */
export function betalingenPerSchuld(
  schulden: BudgetDebt[],
  transacties: SchuldTx[],
  handmatig: BudgetDebtPayment[],
): Record<string, Betaling[]> {
  const uit: Record<string, Betaling[]> = Object.fromEntries(schulden.map((s) => [s.id, []]));
  for (const t of transacties) {
    const tp = norm(t.counterparty);
    if (t.amount >= 0 || !tp) continue;
    const kandidaten = schulden.filter((s) => s.counterparty && (tp.includes(s.counterparty) || s.counterparty.includes(tp)));
    if (kandidaten.length === 0) continue;
    const beste = kandidaten.reduce((a, b) =>
      Math.abs(-t.amount - b.monthly_payment) < Math.abs(-t.amount - a.monthly_payment) ? b : a,
    );
    uit[beste.id].push({ datum: t.booked_on, bedrag: rond(-t.amount), bron: "bank", id: t.id, potId: t.pot_id ?? null });
  }
  for (const h of handmatig) {
    const lijst = uit[h.debt_id];
    if (!lijst) continue;
    const maand = h.paid_on.slice(0, 7);
    if (lijst.some((b) => b.bron === "bank" && b.datum.slice(0, 7) === maand)) continue;
    lijst.push({ datum: h.paid_on, bedrag: h.amount, bron: "hand", id: h.id });
  }
  for (const lijst of Object.values(uit)) lijst.sort((a, b) => a.datum.localeCompare(b.datum));
  return uit;
}

/** "later": the first instalment falls in a later month, so nothing is due yet. */
export type SchuldStatus = "afgelost" | "betaald" | "deels" | "te_laat" | "binnenkort" | "gepland" | "later";

export type SchuldStand = {
  schuld: BudgetDebt;
  /** Still owed today: the balance minus everything paid after its date. */
  rest: number;
  /** Share of the original amount that's gone, 0..1. */
  afgelost: number;
  /** This month's instalment (the last one can be smaller). */
  termijn: number;
  betaaldDezeMaand: number;
  nogTeBetalen: number;
  vervaldag: number;
  status: SchuldStatus;
  /** Days late, or days until it's due (with "later": until the first instalment). */
  dagen: number;
  /** The first instalment (YYYY-MM-DD) when it falls in a later month. */
  start: string | null;
  betalingen: Betaling[];
  /** The pot its bank payments were last booked against, if any. */
  potId: string | null;
};

const BINNENKORT = 7;

const maandSleutel = (m: BudgetMonth) => `${m.year}-${String(m.month).padStart(2, "0")}`;
const dagNr = (iso: string) => Math.round(new Date(`${iso}T12:00:00`).getTime() / 86400000);

/** Months from `m` to the month of the first instalment (0 when it has started). */
export const maandenTotStart = (schuld: BudgetDebt, m: BudgetMonth) => {
  if (!schuld.first_due_on) return 0;
  const [j, mm] = schuld.first_due_on.split("-").map(Number);
  return Math.max(0, (j - m.year) * 12 + (mm - m.month));
};

export function schuldStand(schuld: BudgetDebt, betalingen: Betaling[], nu = new Date()): SchuldStand {
  const maand = huidigeMaand(nu);
  const na = betalingen.filter((b) => b.datum > schuld.balance_date).reduce((s, b) => s + b.bedrag, 0);
  const rest = rond(Math.max(0, schuld.balance - na));
  const betaaldDezeMaand = rond(betalingen.filter((b) => inMaand(b.datum, maand)).reduce((s, b) => s + b.bedrag, 0));
  // Before the first instalment's month nothing is due; in its month, not before its day.
  const later = maandenTotStart(schuld, maand) > 0;
  const startDag = schuld.first_due_on?.slice(0, 7) === maandSleutel(maand) ? Number(schuld.first_due_on.slice(8, 10)) : 0;
  const termijn = later ? 0 : rond(Math.min(schuld.monthly_payment, rest + betaaldDezeMaand));
  const nogTeBetalen = rond(Math.max(0, termijn - betaaldDezeMaand));
  const vervaldag = Math.min(Math.max(schuld.day_of_month, startDag), dagenInMaand(maand));
  const vandaag = nu.getDate();
  const afgelost = schuld.original_amount > 0 ? Math.min(1, Math.max(0, 1 - rest / schuld.original_amount)) : 0;

  let status: SchuldStatus;
  if (rest <= 0.005 && nogTeBetalen <= 0.005) status = "afgelost";
  else if (later) status = "later";
  else if (nogTeBetalen <= Math.max(0.5, termijn * 0.01)) status = "betaald";
  else if (betaaldDezeMaand > 0) status = "deels";
  else if (vandaag > vervaldag) status = "te_laat";
  else if (vervaldag - vandaag <= BINNENKORT) status = "binnenkort";
  else status = "gepland";

  return {
    schuld,
    rest,
    afgelost,
    termijn,
    betaaldDezeMaand,
    nogTeBetalen,
    vervaldag,
    status,
    dagen: later ? dagNr(schuld.first_due_on!) - dagNr(dagSleutel(nu)) : Math.abs(vervaldag - vandaag),
    start: later ? schuld.first_due_on! : null,
    betalingen,
    potId: [...betalingen].reverse().find((b) => b.bron === "bank" && b.potId)?.potId ?? null,
  };
}

export function schuldStanden(
  schulden: BudgetDebt[],
  transacties: SchuldTx[],
  handmatig: BudgetDebtPayment[],
  nu = new Date(),
): SchuldStand[] {
  const per = betalingenPerSchuld(schulden, transacties, handmatig);
  return schulden
    .map((s) => schuldStand(s, per[s.id] ?? [], nu))
    .sort((a, b) => a.vervaldag - b.vervaldag || a.schuld.name.localeCompare(b.schuld.name));
}

/**
 * The date of the next instalment still to pay: the first one when it's yet to
 * come, this month's while it's open, otherwise next month's.
 */
export function volgendeTermijn(stand: SchuldStand, nu = new Date()): string {
  const maand = huidigeMaand(nu);
  if (stand.start) return stand.start;
  const open = stand.status === "te_laat" || stand.status === "deels" || stand.status === "binnenkort" || stand.status === "gepland";
  const m = open ? maand : verschuifMaand(maand, 1);
  const dag = open ? stand.vervaldag : Math.min(stand.schuld.day_of_month, dagenInMaand(m));
  return `${maandSleutel(m)}-${String(dag).padStart(2, "0")}`;
}

/** Earliest date the payment sums need transactions from. */
export function nodigVanaf(schulden: BudgetDebt[], nu = new Date()): string {
  const begin = maandGrenzen(huidigeMaand(nu)).van;
  return schulden.reduce((min, s) => (s.balance_date < min ? s.balance_date : min), begin);
}

export function totalen(standen: SchuldStand[]) {
  const open = standen.filter((s) => s.status !== "afgelost");
  return {
    rest: rond(open.reduce((s, x) => s + x.rest, 0)),
    origineel: rond(open.reduce((s, x) => s + x.schuld.original_amount, 0)),
    termijnen: rond(open.reduce((s, x) => s + x.termijn, 0)),
    betaald: rond(open.reduce((s, x) => s + Math.min(x.betaaldDezeMaand, x.termijn), 0)),
    nogTeBetalen: rond(open.reduce((s, x) => s + x.nogTeBetalen, 0)),
  };
}

// ─── aflospad ────────────────────────────────────────────────────────────────

/** Longer than this and a debt counts as "not paid off at this rate". */
const MAX_MAANDEN = 600;

export type AflosPlan = {
  /** Debts in the plan, in a fixed order (largest balance first: it sits at the bottom of the chart). */
  ids: string[];
  /** Balance per debt at the start of each month, from this month to the last one with a payment. */
  maanden: Array<{ maand: BudgetMonth; stand: number[] }>;
  /** Month the last instalment goes out, per debt; null when it never gets there. */
  klaar: Record<string, BudgetMonth | null>;
  eind: BudgetMonth | null;
};

/**
 * Month by month from now. This month only what's still due; from next month
 * interest is added and every debt gets its instalment. With `extra`, from next
 * month that amount plus the instalments of debts already gone goes to the
 * smallest balance first (the snowball). Without it: just the instalments, as
 * now, so the date matches each debt's own payoff month.
 */
export function aflosPlan(standen: SchuldStand[], extra = 0, nu = new Date()): AflosPlan {
  const open = standen.filter((s) => s.status !== "afgelost").sort((a, b) => b.rest - a.rest);
  const ids = open.map((s) => s.schuld.id);
  const saldo = open.map((s) => s.rest);
  const rente = open.map((s) => s.schuld.interest_rate / 100 / 12);
  const termijn = open.map((s) => s.schuld.monthly_payment);
  const start = open.map((s) => maandenTotStart(s.schuld, huidigeMaand(nu)));
  const budget = termijn.reduce((a, b) => a + b, 0) + extra;
  const begin = huidigeMaand(nu);
  const klaar: Record<string, BudgetMonth | null> = Object.fromEntries(ids.map((id) => [id, null]));
  const maanden: AflosPlan["maanden"] = [];

  for (let k = 0; k < MAX_MAANDEN && saldo.some((b) => b > 0.005); k++) {
    const maand = verschuifMaand(begin, k);
    if (k > 0) saldo.forEach((b, i) => (saldo[i] = rond(b + b * rente[i])));
    maanden.push({ maand, stand: [...saldo] });
    // A debt that hasn't started yet doesn't free up its instalment for the others.
    let pot = budget - termijn.reduce((t, x, i) => t + (k < start[i] ? x : 0), 0);
    saldo.forEach((b, i) => {
      if (b <= 0.005 || k < start[i]) return;
      const deel = Math.min(k === 0 ? open[i].nogTeBetalen : termijn[i], b);
      saldo[i] = rond(b - deel);
      pot -= deel;
    });
    if (extra > 0 && k > 0) {
      const opVolgorde = saldo.map((b, i) => ({ b, i })).filter((x) => x.b > 0.005 && k >= start[x.i]).sort((a, b) => a.b - b.b);
      for (const { i } of opVolgorde) {
        if (pot <= 0.005) break;
        const deel = Math.min(pot, saldo[i]);
        saldo[i] = rond(saldo[i] - deel);
        pot -= deel;
      }
    }
    saldo.forEach((b, i) => {
      if (b <= 0.005 && !klaar[ids[i]]) klaar[ids[i]] = maand;
    });
  }

  const alle = Object.values(klaar);
  const eind =
    alle.length > 0 && alle.every(Boolean)
      ? (alle as BudgetMonth[]).reduce((a, b) => (b.year * 12 + b.month > a.year * 12 + a.month ? b : a))
      : null;
  return { ids, maanden, klaar, eind };
}

export const maandenTot = (van: BudgetMonth, tot: BudgetMonth) => (tot.year - van.year) * 12 + (tot.month - van.month);

/** A debt whose instalment doesn't even cover its interest. */
export const groeitDoor = (s: BudgetDebt, rest: number) =>
  s.interest_rate > 0 && (rest * s.interest_rate) / 100 / 12 >= s.monthly_payment;

