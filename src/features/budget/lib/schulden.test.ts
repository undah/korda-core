import { describe, expect, it } from "vitest";
import { aflosPlan, alsVasteLast, betalingenPerSchuld, schuldStanden, totalen, volgendeTermijn, type SchuldTx } from "./schulden";
import type { BudgetDebt, BudgetDebtPayment } from "../types";

const NU = new Date(2026, 11, 5); // 5 december 2026

const schuld = (o: Partial<BudgetDebt>): BudgetDebt => ({
  id: Math.random().toString(36).slice(2),
  household_id: "hh",
  name: "Schuld",
  soort: "regeling",
  counterparty: null,
  original_amount: 1000,
  balance: 1000,
  balance_date: "2026-11-30",
  monthly_payment: 100,
  day_of_month: 1,
  interest_rate: 0,
  scope: "shared",
  owner_id: null,
  archived_at: null,
  created_at: "2026-11-30T10:00:00Z",
  ...o,
});
const tx = (booked_on: string, amount: number, counterparty: string): SchuldTx => ({
  id: Math.random().toString(36).slice(2),
  booked_on,
  amount,
  counterparty,
});
const hand = (debt_id: string, paid_on: string, amount: number): BudgetDebtPayment => ({
  id: Math.random().toString(36).slice(2),
  debt_id,
  household_id: "hh",
  amount,
  paid_on,
  created_by: "u",
  created_at: paid_on,
});

// The three debts from the user's spreadsheet, on 5 December 2026, nothing paid yet.
const belasting = schuld({ id: "bel", name: "Belastingdienst", counterparty: "belastingdienst", original_amount: 2000, balance: 1300, monthly_payment: 100, day_of_month: 1 });
const telefoon = schuld({ id: "tel", name: "Telefoon", counterparty: "odido", original_amount: 720, balance: 405, monthly_payment: 45, day_of_month: 15 });
const lening = schuld({ id: "len", name: "Persoonlijke lening", soort: "lening", counterparty: "lender bv", original_amount: 6000, balance: 3540, monthly_payment: 240, day_of_month: 25 });

describe("schuldStanden", () => {
  it("matches the spreadsheet: overdue, due soon, planned", () => {
    const standen = schuldStanden([lening, telefoon, belasting], [], [], NU);
    expect(standen.map((s) => [s.schuld.id, s.status, s.dagen])).toEqual([
      ["bel", "te_laat", 4],
      ["tel", "gepland", 10],
      ["len", "gepland", 20],
    ]);
    expect(totalen(standen)).toMatchObject({ rest: 5245, termijnen: 385, nogTeBetalen: 385, betaald: 0 });
    expect(Math.round(standen[0].afgelost * 100)).toBe(35);
  });

  it("a bank payment to the counterparty marks the month paid and lowers what's owed", () => {
    const [bel] = schuldStanden([belasting], [tx("2026-12-03", -100, "Belastingdienst Apeldoorn")], [], NU);
    expect(bel.status).toBe("betaald");
    expect(bel.rest).toBe(1200);
  });

  it("payments before the balance date count for the month but not against the balance", () => {
    const nieuw = { ...belasting, balance_date: "2026-12-04" };
    const [bel] = schuldStanden([nieuw], [tx("2026-12-01", -100, "belastingdienst")], [], NU);
    expect(bel.status).toBe("betaald");
    expect(bel.rest).toBe(1300);
  });

  it("a partial payment is 'deels', and due within a week is 'binnenkort'", () => {
    const [tel] = schuldStanden([{ ...telefoon, day_of_month: 9 }], [tx("2026-12-02", -20, "Odido")], [], NU);
    expect(tel.status).toBe("deels");
    expect(tel.nogTeBetalen).toBe(25);
    const [tel2] = schuldStanden([{ ...telefoon, day_of_month: 9 }], [], [], NU);
    expect(tel2.status).toBe("binnenkort");
  });

  it("a hand-marked payment is dropped once the bank shows one that month", () => {
    const per = betalingenPerSchuld(
      [belasting],
      [tx("2026-12-03", -100, "belastingdienst")],
      [hand("bel", "2026-12-02", 100), hand("bel", "2026-11-01", 100)],
    );
    expect(per.bel.map((b) => [b.datum, b.bron])).toEqual([
      ["2026-11-01", "hand"],
      ["2026-12-03", "bank"],
    ]);
  });

  it("two debts at one counterparty: the payment goes to the closest instalment", () => {
    const a = schuld({ id: "a", counterparty: "duo", monthly_payment: 50 });
    const b = schuld({ id: "b", counterparty: "duo", monthly_payment: 200 });
    const per = betalingenPerSchuld([a, b], [tx("2026-12-01", -195, "DUO")], []);
    expect(per.a).toHaveLength(0);
    expect(per.b).toHaveLength(1);
  });

  it("incoming money and other counterparties are ignored", () => {
    const per = betalingenPerSchuld([belasting], [tx("2026-12-01", 100, "belastingdienst"), tx("2026-12-01", -100, "albert heijn")], []);
    expect(per.bel).toHaveLength(0);
  });

  it("the last instalment is only what's left, and a paid-off debt says so", () => {
    const [bijna] = schuldStanden([{ ...belasting, balance: 30 }], [], [], NU);
    expect(bijna.termijn).toBe(30);
    const [klaar] = schuldStanden([{ ...belasting, balance: 30 }], [tx("2026-12-01", -30, "belastingdienst")], [], NU);
    expect(klaar.status).toBe("afgelost");
    expect(klaar.rest).toBe(0);
    const [later] = schuldStanden([{ ...belasting, balance: 0 }], [], [], NU);
    expect(later.status).toBe("afgelost");
  });
});

describe("aflosPlan", () => {
  const standen = schuldStanden([belasting, telefoon, lening], [], [], NU);
  const mnd = (m: { year: number; month: number } | null) => (m ? `${m.year}-${m.month}` : null);

  it("as now: each debt on its own schedule, debt-free in February 2028", () => {
    const plan = aflosPlan(standen, 0, NU);
    expect(mnd(plan.klaar.tel)).toBe("2027-8");
    expect(mnd(plan.klaar.bel)).toBe("2027-12");
    expect(mnd(plan.eind)).toBe("2028-2");
    expect(plan.maanden).toHaveLength(15);
    expect(plan.maanden[0].stand.reduce((a, b) => a + b, 0)).toBe(5245);
  });

  it("€50 and €100 extra from next month, with the snowball, bring it forward", () => {
    expect(mnd(aflosPlan(standen, 50, NU).eind)).toBe("2027-12");
    expect(mnd(aflosPlan(standen, 100, NU).eind)).toBe("2027-11");
  });

  it("interest makes it longer, and an instalment below the interest never ends", () => {
    const [metRente] = schuldStanden([{ ...lening, interest_rate: 9 }], [], [], NU);
    expect(mnd(aflosPlan([metRente], 0, NU).eind)).toBe("2028-3");
    const [nooit] = schuldStanden([{ ...lening, interest_rate: 90 }], [], [], NU);
    expect(aflosPlan([nooit], 0, NU).eind).toBeNull();
  });
});

describe("alsVasteLast", () => {
  it("matches when either counterparty contains the other, whatever the case", () => {
    expect(alsVasteLast({ counterparty: "odido" }, [{ counterparty: "Odido Netherlands" }])).toBe(true);
    expect(alsVasteLast({ counterparty: "belastingdienst toeslagen" }, [{ counterparty: "belastingdienst" }])).toBe(true);
    expect(alsVasteLast({ counterparty: "odido" }, [{ counterparty: "vesteda" }, { counterparty: null }])).toBe(false);
    expect(alsVasteLast({ counterparty: null }, [{ counterparty: "odido" }])).toBe(false);
  });
});

describe("pot van een schuld", () => {
  it("is the pot its latest booked bank payment went to", () => {
    const [stand] = schuldStanden(
      [belasting],
      [
        { ...tx("2026-11-01", -100, "Belastingdienst"), pot_id: "vast" },
        { ...tx("2026-12-01", -100, "Belastingdienst"), pot_id: null },
      ],
      [],
      NU,
    );
    expect(stand.potId).toBe("vast");
  });
});

describe("eerste termijn later", () => {
  // Entered on 5 December, first payment on 1 January: not late, nothing due yet.
  const hypotheek = schuld({ id: "hyp", name: "Hypotheek", counterparty: "bank", balance: 1277.93, original_amount: 1277.93, monthly_payment: 212.99, day_of_month: 1, balance_date: "2026-12-05", first_due_on: "2027-01-01" });

  it("owes nothing this month and says when it starts", () => {
    const [s] = schuldStanden([hypotheek], [], [], NU);
    expect(s).toMatchObject({ status: "later", termijn: 0, nogTeBetalen: 0, start: "2027-01-01", dagen: 27 });
    expect(totalen([s])).toMatchObject({ termijnen: 0, nogTeBetalen: 0, rest: 1277.93 });
    expect(volgendeTermijn(s, NU)).toBe("2027-01-01");
  });

  it("is due as usual from its first month, and on its own day in that month", () => {
    const [jan] = schuldStanden([hypotheek], [], [], new Date(2027, 0, 3));
    expect(jan).toMatchObject({ status: "te_laat", termijn: 212.99, start: null });
    const [halverwege] = schuldStanden([{ ...hypotheek, first_due_on: "2026-12-20" }], [], [], NU);
    expect(halverwege).toMatchObject({ status: "gepland", vervaldag: 20, nogTeBetalen: 212.99 });
  });

  it("the payoff plan starts paying in the first month, and the snowball waits for it", () => {
    const mnd = (m: { year: number; month: number } | null) => (m ? `${m.year}-${m.month}` : null);
    const standen = schuldStanden([hypotheek], [], [], NU);
    // Six instalments from January: the last one goes out in June.
    expect(mnd(aflosPlan(standen, 0, NU).eind)).toBe("2027-6");
    const februari = schuldStanden([{ ...hypotheek, first_due_on: "2027-02-01" }, telefoon], [], [], NU);
    const plan = aflosPlan(februari, 100, NU);
    // January: only Telefoon pays (45 + the 100 extra); the mortgage's 212.99 doesn't go to it.
    expect(plan.maanden[2].stand[plan.ids.indexOf("tel")]).toBe(405 - 45 - 145);
    expect(plan.maanden[2].stand[plan.ids.indexOf("hyp")]).toBe(1277.93);
  });

  it("next instalment: this month's while open, next month's once paid", () => {
    const [open] = schuldStanden([belasting], [], [], NU);
    expect(volgendeTermijn(open, NU)).toBe("2026-12-01");
    const [betaald] = schuldStanden([belasting], [tx("2026-12-01", -100, "belastingdienst")], [], NU);
    expect(volgendeTermijn(betaald, NU)).toBe("2027-01-01");
  });
});
