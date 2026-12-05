// src/features/budget/lib/analysePlannen.ts — the sums behind the PC planning screens: goals over
// time and where they're heading, who paid what per month, what extra on the debts does, and how
// each bank link is doing. No React, no Supabase: plain data in, plain data out.
import { huidigeMaand, verschuifMaand } from "./budget";
import { aflosPlan, maandenTot, type AflosPlan, type SchuldStand } from "./schulden";
import type { BudgetAccount, BudgetGoalEntry, BudgetMonth } from "../types";

const rond = (n: number) => Math.round(n * 100) / 100;
const index = (m: BudgetMonth) => m.year * 12 + m.month - 1;
/** The local month a timestamp falls in (created_at is UTC; the 1st at 00:30 here is still the 1st). */
const maandVanTijd = (iso: string) => huidigeMaand(new Date(iso));
/** The month of a plain date column (booked_on): no time zone to shift it. */
const maandVanDatum = (iso: string): BudgetMonth => ({ year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) });

// ─── doelen ──────────────────────────────────────────────────────────────────

type Boeking = Pick<BudgetGoalEntry, "amount" | "created_at">;

/**
 * A goal's balance at the end of each month, from the month it started (or its
 * first entry) to this one; at most `max` months, the earlier ones folded into
 * the first balance shown.
 */
export function doelVerloop(entries: Boeking[], begin: string, nu = new Date(), max = 24) {
  const eind = huidigeMaand(nu);
  const eerste = entries.reduce((m, e) => Math.min(m, index(maandVanTijd(e.created_at))), index(maandVanTijd(begin)));
  const start = Math.max(Math.min(eerste, index(eind)), index(eind) - (max - 1));
  const uit: Array<{ maand: BudgetMonth; saldo: number }> = [];
  for (let i = start; i <= index(eind); i++) {
    const saldo = entries.filter((e) => index(maandVanTijd(e.created_at)) <= i).reduce((s, e) => s + e.amount, 0);
    uit.push({ maand: verschuifMaand(eind, i - index(eind)), saldo: rond(saldo) });
  }
  return uit;
}

export type DoelStatus = "gehaald" | "op_schema" | "achter" | "deze_maand" | "voorbij" | "zonder_datum" | "stil";

export type DoelProjectie = {
  nog: number;
  /** Months from this one to the deadline's month (0: it's this month, negative: it's gone). */
  maanden: number | null;
  /** What has to go in each month to make the deadline, as the phone shows it. */
  nodigPerMaand: number | null;
  /** What went in per month lately, net: the three months before this one, or since it started. */
  tempo: number;
  /** When it's reached if the tempo holds; null when there is no tempo or it's already reached. */
  verwachtKlaar: BudgetMonth | null;
  status: DoelStatus;
};

export function doelProjectie(
  doel: { target: number; saldo: number; deadline: string | null; created_at: string; entries: Boeking[] },
  nu = new Date(),
): DoelProjectie {
  const deze = huidigeMaand(nu);
  const nog = rond(Math.max(0, doel.target - doel.saldo));
  const maanden = doel.deadline ? index(maandVanDatum(doel.deadline)) - index(deze) : null;
  const nodigPerMaand = maanden !== null && maanden > 0 ? rond(nog / maanden) : null;

  // A goal started this month only has this month to go on.
  const start = index(maandVanTijd(doel.created_at));
  const van = start >= index(deze) ? index(deze) : Math.max(start, index(deze) - 3);
  const tot = start >= index(deze) ? index(deze) : index(deze) - 1;
  const inVenster = doel.entries.filter((e) => {
    const i = index(maandVanTijd(e.created_at));
    return i >= van && i <= tot;
  });
  const tempo = rond(inVenster.reduce((s, e) => s + e.amount, 0) / (tot - van + 1));
  const verwachtKlaar = nog > 0.005 && tempo > 0.005 ? verschuifMaand(deze, Math.ceil(nog / tempo)) : null;

  let status: DoelStatus;
  if (nog <= 0.005) status = "gehaald";
  else if (maanden !== null && maanden < 0) status = "voorbij";
  else if (maanden === 0) status = "deze_maand";
  else if (nodigPerMaand !== null) status = tempo >= nodigPerMaand * 0.98 ? "op_schema" : "achter";
  else status = tempo > 0.005 ? "zonder_datum" : "stil";

  return { nog, maanden, nodigPerMaand, tempo, verwachtKlaar, status };
}

// ─── verrekenen ──────────────────────────────────────────────────────────────

/** One line of pot spending with the account it came from. */
export type GedeeldeRegel = { pot_id: string | null; amount: number; account_id: string; booked_on: string };

/**
 * Shared-pot spending per month and per paying person, by the same rules as the
 * running balance: only shared pots, and joint accounts (not in `eigenaar`) count
 * towards nobody.
 */
export function betaaldPerMaand(
  regels: GedeeldeRegel[],
  gedeeld: Set<string>,
  eigenaar: Map<string, string>,
  maanden: BudgetMonth[],
) {
  const rijen = maanden.map((maand) => ({ maand, perPersoon: {} as Record<string, number>, totaal: 0 }));
  const per = new Map(rijen.map((r) => [index(r.maand), r]));
  for (const r of regels) {
    if (!r.pot_id || !gedeeld.has(r.pot_id)) continue;
    const wie = eigenaar.get(r.account_id);
    if (!wie) continue;
    const rij = per.get(index(maandVanDatum(r.booked_on)));
    if (!rij) continue;
    rij.perPersoon[wie] = (rij.perPersoon[wie] ?? 0) - r.amount;
    rij.totaal -= r.amount;
  }
  for (const r of rijen) {
    r.totaal = rond(r.totaal);
    for (const k of Object.keys(r.perPersoon)) r.perPersoon[k] = rond(r.perPersoon[k]);
  }
  return rijen;
}

// ─── schulden ────────────────────────────────────────────────────────────────

/**
 * The interest a payoff plan pays in total. Each month after the first starts
 * from last month's end balance plus interest, so the interest is the part of
 * that start balance above what it was before.
 */
export function renteInPlan(plan: AflosPlan, standen: SchuldStand[]): number {
  const perMaand = new Map(standen.map((s) => [s.schuld.id, s.schuld.interest_rate / 100 / 12]));
  let totaal = 0;
  plan.maanden.forEach((m, k) => {
    if (k === 0) return;
    m.stand.forEach((b, i) => {
      const r = perMaand.get(plan.ids[i]) ?? 0;
      if (r > 0 && b > 0) totaal += b - b / (1 + r);
    });
  });
  return rond(totaal);
}

export type SneeuwbalOptie = {
  extra: number;
  plan: AflosPlan;
  /** Months sooner than the plan as it is now; null when either never gets there. */
  eerder: number | null;
  rente: number;
  /** Interest saved compared with the plan as it is now. */
  bespaard: number;
};

/** The plan as it is now next to the same plan with each extra amount per month on top. */
export function sneeuwbalOpties(standen: SchuldStand[], extras: readonly number[], nu = new Date()): SneeuwbalOptie[] {
  const basis = aflosPlan(standen, 0, nu);
  const basisRente = renteInPlan(basis, standen);
  return extras.map((extra) => {
    const plan = extra === 0 ? basis : aflosPlan(standen, extra, nu);
    const rente = extra === 0 ? basisRente : renteInPlan(plan, standen);
    return {
      extra,
      plan,
      eerder: basis.eind && plan.eind ? maandenTot(plan.eind, basis.eind) : null,
      rente,
      bespaard: basis.eind && plan.eind ? rond(Math.max(0, basisRente - rente)) : 0,
    };
  });
}

// ─── rekeningen ──────────────────────────────────────────────────────────────

/** Days from now until a moment; 1 for anything later today or tomorrow morning. */
export const dagenTot = (iso: string, nu = new Date()) => Math.ceil((new Date(iso).getTime() - nu.getTime()) / 86400000);

/** Consent this close to running out gets a warning. */
export const VERLOOPT_BINNEN = 14;

export type KoppelStatus = {
  soort: "ok" | "verloopt" | "fout" | "los" | "via_ander";
  /** Until when it's readable for you, when known. */
  geldigTot: string | null;
  /** What to tell you; null when all is well. */
  melding: string | null;
};

/**
 * How current an account is for you. Your own: your consent, falling back to the
 * account's own summary. Someone else's: only your own link to it, if you made one.
 */
export function koppelStatus(
  r: Pick<BudgetAccount, "link_id" | "consent_valid_until" | "sync_error">,
  toegang: { valid_until: string | null; sync_error: string | null } | undefined,
  eigen: boolean,
  nu = new Date(),
): KoppelStatus {
  const geldigTot = eigen ? (toegang?.valid_until ?? r.consent_valid_until ?? null) : (toegang?.valid_until ?? null);
  const dagen = geldigTot ? dagenTot(geldigTot, nu) : null;
  const verloopt = (wie: string) => `${wie} toestemming verloopt over ${dagen} ${dagen === 1 ? "dag" : "dagen"}`;

  if (!eigen) {
    if (!toegang) return { soort: "via_ander", geldigTot: null, melding: null };
    if (toegang.sync_error) return { soort: "fout", geldigTot, melding: toegang.sync_error };
    if (dagen !== null && dagen <= VERLOOPT_BINNEN) return { soort: "verloopt", geldigTot, melding: verloopt("Jouw") };
    return { soort: "ok", geldigTot, melding: null };
  }
  if (!r.link_id)
    return { soort: "los", geldigTot, melding: "Niet meer gekoppeld: er komen geen nieuwe transacties binnen" };
  const fout = toegang?.sync_error ?? r.sync_error;
  if (fout) return { soort: "fout", geldigTot, melding: fout };
  if (dagen !== null && dagen <= VERLOOPT_BINNEN) return { soort: "verloopt", geldigTot, melding: verloopt("Je") };
  return { soort: "ok", geldigTot, melding: null };
}
