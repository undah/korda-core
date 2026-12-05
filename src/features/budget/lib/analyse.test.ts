import { describe, expect, it } from "vitest";
import {
  gemiddeldPerDag,
  gemiddeldePerPot,
  grootsteTegenpartijen,
  nietIngedeeld,
  opgeteldPerDag,
  prognosePerPot,
  verschil,
  type UitgaveRegel,
} from "./analyse";
import type { BudgetPot, TxMetDelen } from "../types";

const r = (booked_on: string, amount: number, pot_id = "p1"): UitgaveRegel => ({ booked_on, amount, pot_id });
const pot = (o: Partial<BudgetPot>): BudgetPot => ({ id: "p1", monthly_limit: 300, kind: null, ...o }) as BudgetPot;
const tx = (o: Partial<TxMetDelen>): TxMetDelen =>
  ({
    id: Math.random().toString(36),
    booked_on: "2026-12-01",
    amount: -10,
    counterparty: "x",
    description: null,
    pot_id: null,
    soort: null,
    splits: [],
    ...o,
  }) as TxMetDelen;

const nov = { year: 2026, month: 11 };
const dec = { year: 2026, month: 12 };
const okt = { year: 2026, month: 10 };

describe("opgeteldPerDag", () => {
  it("adds up per day, refunds lower it, other months are ignored", () => {
    const reeks = opgeteldPerDag([r("2026-11-01", -10), r("2026-11-03", -5), r("2026-11-03", 2), r("2026-10-31", -99)], nov);
    expect(reeks).toHaveLength(30);
    expect(reeks.slice(0, 4)).toEqual([10, 10, 13, 13]);
    expect(reeks[29]).toBe(13);
  });
});

describe("gemiddeldPerDag", () => {
  it("averages months with spending and carries a short month's total", () => {
    const regels = [r("2026-11-01", -30), r("2026-10-31", -10), r("2026-10-01", -10)];
    const gem = gemiddeldPerDag(regels, [okt, nov, { year: 2026, month: 9 }]);
    expect(gem).toHaveLength(31);
    expect(gem[0]).toBe(20); // (10 + 30) / 2, September had nothing
    expect(gem[30]).toBe(25); // October 20, November carries 30
  });
  it("is empty without earlier months", () => {
    expect(gemiddeldPerDag([], [okt])).toEqual([]);
  });
});

describe("prognosePerPot", () => {
  const nu = new Date(2026, 11, 10);
  it("fixed pot takes its limit or more", () => {
    const p = prognosePerPot([pot({ kind: "vast", monthly_limit: 1000 })], { p1: 0 }, [], dec, [], nu);
    expect(p.p1).toBe(1000);
  });
  it("flexible pot adds what it usually takes after today", () => {
    const regels = [r("2026-11-05", -50), r("2026-11-20", -100), r("2026-10-25", -60)];
    const p = prognosePerPot([pot({})], { p1: 80 }, regels, dec, [okt, nov], nu);
    expect(p.p1).toBe(160); // 80 + (100 + 60) / 2
  });
  it("without history goes on at the current pace", () => {
    const p = prognosePerPot([pot({})], { p1: 100 }, [], dec, [okt, nov], nu);
    expect(p.p1).toBe(310);
  });
  it("a month that's over is what it took", () => {
    const p = prognosePerPot([pot({ kind: "vast" })], { p1: 42 }, [], nov, [okt], nu);
    expect(p.p1).toBe(42);
  });
});

describe("gemiddeldePerPot", () => {
  it("skips the month looked at and empty months", () => {
    const gem = gemiddeldePerPot([
      { maand: { year: 2026, month: 8 }, perPot: {} },
      { maand: { year: 2026, month: 9 }, perPot: { a: 100 } },
      { maand: okt, perPot: { a: 50, b: 30 } },
      { maand: nov, perPot: { a: 999 } },
    ]);
    expect(gem).toEqual({ a: 75, b: 15 });
  });
});

describe("grootsteTegenpartijen", () => {
  it("groups spending by counterparty and leaves income and transfers out", () => {
    const lijst = grootsteTegenpartijen([
      tx({ counterparty: "Albert Heijn", amount: -20 }),
      tx({ counterparty: "albert  heijn", amount: -5 }),
      tx({ counterparty: "Jumbo", amount: -30 }),
      tx({ counterparty: "Werkgever", amount: 900, soort: "inkomen" }),
      tx({ counterparty: "Spaar", amount: -500, soort: "overboeking" }),
    ]);
    expect(lijst).toEqual([
      { naam: "Jumbo", aantal: 1, bedrag: 30 },
      { naam: "Albert Heijn", aantal: 2, bedrag: 25 },
    ]);
  });
});

describe("kleine hulpjes", () => {
  it("nietIngedeeld and verschil", () => {
    expect(nietIngedeeld([tx({}), tx({ pot_id: "p" }), tx({ soort: "inkomen" })])).toHaveLength(1);
    expect(verschil(110, 100)).toBeCloseTo(0.1);
    expect(verschil(5, 0)).toBeNull();
  });
});
