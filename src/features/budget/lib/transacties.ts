// src/features/budget/lib/transacties.ts — pure sums behind the PC transactions table:
// filtering, the summary tiles, shift-click ranges, CSV export and the "this counterparty
// over six months" chart. No React, so it's all tested in transacties.test.ts.
import { verschuifMaand } from "./budget";
import type { BudgetMonth, TxMetDelen } from "../types";

/** "Who paid": a member (by user id), or a joint account nobody owns alone. */
export const GEZAMENLIJK = "gezamenlijk";

export type TxFilter = {
  /** Only payments nobody has put in a pot or marked yet. */
  teSorteren: boolean;
  /** A pot id; "geen" = no pot at all. */
  potId: string | null;
  accountId: string | null;
  /** A member's user id, or GEZAMENLIJK. */
  persoon: string | null;
  /** Bounds on the size of the amount (sign ignored), in euros. */
  min: number | null;
  max: number | null;
  alleenUitgaven: boolean;
  zoek: string;
};

export const LEEG_FILTER: TxFilter = {
  teSorteren: false,
  potId: null,
  accountId: null,
  persoon: null,
  min: null,
  max: null,
  alleenUitgaven: false,
  zoek: "",
};

export const isOpen = (t: Pick<TxMetDelen, "pot_id" | "splits" | "soort">) => !t.pot_id && !t.splits.length && !t.soort;

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** "31,50" the way people type an amount, for matching. */
const bedragTekst = (n: number) => Math.abs(n).toFixed(2).replace(".", ",");

/**
 * Does a payment match free text? Over counterparty, description and note; and when
 * the text looks like an amount ("31,5", "€ 31.50", "-12"), over the amount too.
 */
export function pastBijZoek(t: Pick<TxMetDelen, "counterparty" | "description" | "note" | "amount">, zoek: string) {
  const z = norm(zoek);
  if (!z) return true;
  if ([t.counterparty, t.description, t.note].some((v) => norm(v).includes(z))) return true;
  const getal = z.replace(/[€\s+\-−]/g, "").replace(".", ",");
  return /^\d+(,\d*)?$/.test(getal) && bedragTekst(t.amount).includes(getal);
}

export function filterTransacties(transacties: TxMetDelen[], f: TxFilter): TxMetDelen[] {
  return transacties.filter((t) => {
    if (f.teSorteren && !isOpen(t)) return false;
    if (f.alleenUitgaven && (t.amount >= 0 || t.soort)) return false;
    if (f.potId === "geen" ? t.pot_id || t.splits.length : f.potId && t.pot_id !== f.potId && !t.splits.some((s) => s.pot_id === f.potId))
      return false;
    if (f.accountId && t.account?.id !== f.accountId) return false;
    if (f.persoon) {
      const wie = t.account?.is_joint ? GEZAMENLIJK : t.account?.owner_id;
      if (wie !== f.persoon) return false;
    }
    const grootte = Math.abs(t.amount);
    if (f.min != null && grootte < f.min) return false;
    if (f.max != null && grootte > f.max) return false;
    return pastBijZoek(t, f.zoek);
  });
}

const rond = (n: number) => Math.round(n * 100) / 100;

/** The tiles above the table. Transfers between own accounts are neither in nor out. */
export function samenvatting(transacties: TxMetDelen[]) {
  let uit = 0;
  let in_ = 0;
  let open = 0;
  let openBedrag = 0;
  for (const t of transacties) {
    if (t.soort !== "overboeking") {
      if (t.amount < 0) uit -= t.amount;
      else in_ += t.amount;
    }
    if (isOpen(t)) {
      open += 1;
      openBedrag -= t.amount;
    }
  }
  return { uit: rond(uit), in: rond(in_), open, openBedrag: rond(openBedrag) };
}

/** The ids from one row to another (either direction), for shift-click. */
export function reeks(ids: string[], van: string, tot: string): string[] {
  const a = ids.indexOf(van);
  const b = ids.indexOf(tot);
  if (a < 0 || b < 0) return b < 0 ? [] : [tot];
  return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
}

// ─── CSV ─────────────────────────────────────────────────────────────────────

const csvVeld = (v: string) => (/[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * The rows as a CSV that Dutch Excel opens as-is: semicolons between fields,
 * a decimal comma, and a BOM so accents survive.
 */
export function naarCsv(transacties: TxMetDelen[], potNaam: (id: string) => string | undefined): string {
  const kop = ["Datum", "Tegenpartij", "Omschrijving", "Rekening", "Potje", "Bedrag", "Notitie"];
  const rijen = transacties.map((t) => {
    const potje = t.splits.length
      ? t.splits.map((s) => `${(s.pot_id && potNaam(s.pot_id)) ?? "?"} ${bedragTekst(s.amount)}`).join(" + ")
      : t.soort === "inkomen"
        ? "Inkomen"
        : t.soort === "overboeking"
          ? "Overboeking"
          : t.pot_id
            ? (potNaam(t.pot_id) ?? "")
            : "";
    return [
      t.booked_on,
      t.counterparty ?? "",
      t.description ?? "",
      t.account?.name ?? "",
      potje,
      `${t.amount < 0 ? "-" : ""}${bedragTekst(t.amount)}`,
      t.note ?? "",
    ];
  });
  const BOM = "﻿";
  return `${BOM}${[kop, ...rijen].map((r) => r.map(csvVeld).join(";")).join("\r\n")}\r\n`;
}

// ─── bij deze tegenpartij ────────────────────────────────────────────────────

const maandSleutel = (m: BudgetMonth) => `${m.year}-${String(m.month).padStart(2, "0")}`;

/**
 * Spending at one counterparty per month, oldest first, for the `aantal` months
 * up to and including `tot`. Income and transfers are left out.
 */
export function perMaandBij(transacties: TxMetDelen[], tegenpartij: string, tot: BudgetMonth, aantal = 6) {
  const naam = norm(tegenpartij);
  const maanden = Array.from({ length: aantal }, (_, i) => verschuifMaand(tot, i - (aantal - 1)));
  const per = new Map(maanden.map((m) => [maandSleutel(m), { maand: m, bedrag: 0, aantal: 0 }]));
  for (const t of transacties) {
    if (t.amount >= 0 || t.soort || norm(t.counterparty) !== naam) continue;
    const rij = per.get(t.booked_on.slice(0, 7));
    if (!rij) continue;
    rij.bedrag = rond(rij.bedrag - t.amount);
    rij.aantal += 1;
  }
  return maanden.map((m) => per.get(maandSleutel(m))!);
}

// ─── URL ─────────────────────────────────────────────────────────────────────

/** "2026-11" for ?maand=, and back. */
export const maandParam = (m: BudgetMonth) => maandSleutel(m);

export function leesMaand(tekst: string | null | undefined): BudgetMonth | null {
  const m = /^(\d{4})-(\d{2})$/.exec(tekst ?? "");
  if (!m) return null;
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? { year: Number(m[1]), month } : null;
}
