import { describe, expect, it } from "vitest";
import {
  actieveMaanden,
  analyseMaanden,
  gemiddeldActief,
  vastVerandering,
  cijfersPerMaand,
  extraLoonMaanden,
  gemiddeldeMaand,
  gemiddeldPerDag,
  heatStap,
  maandenTussen,
  periodeErvoor,
  periodeVan,
  perWeekdag,
  potPerMaand,
  somPerPot,
  tegenpartijTrend,
  uitgavenVan,
  vastPerMaand,
  gemiddeldePerPot,
  grootsteTegenpartijen,
  nietIngedeeld,
  opgeteldPerDag,
  prognosePerPot,
  prognoseVoorPeriode,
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

describe("perioden", () => {
  const nu = new Date(2026, 11, 5); // 5 Dec 2026
  it("analyseMaanden: whole months up to last month", () => {
    const zes = analyseMaanden(6, nu);
    expect(zes).toHaveLength(6);
    expect(zes[0]).toEqual({ year: 2026, month: 6 });
    expect(zes[5]).toEqual(nov);
    expect(analyseMaanden(12, nu)[0]).toEqual({ year: 2025, month: 12 });
    expect(analyseMaanden("jaar", nu)).toHaveLength(11);
    expect(analyseMaanden("jaar", new Date(2027, 0, 9))).toEqual([{ year: 2027, month: 1 }]);
  });
  it("periodeErvoor and maandenTussen cross the year", () => {
    expect(maandenTussen({ year: 2025, month: 11 }, { year: 2026, month: 2 })).toHaveLength(4);
    expect(periodeErvoor([{ year: 2026, month: 1 }, { year: 2026, month: 2 }])).toEqual([
      { year: 2025, month: 11 },
      { year: 2025, month: 12 },
    ]);
  });
  it("periodeVan: a quarter or year as far as it has gone", () => {
    const q = periodeVan("kwartaal", nov, nu);
    expect(q.alle.map((m) => m.month)).toEqual([10, 11, 12]);
    expect(q.maanden).toHaveLength(3);
    expect(q.lopend).toBe(true);
    const j = periodeVan("jaar", { year: 2027, month: 1 }, nu);
    expect(j.maanden).toEqual([]);
    const vorig = periodeVan("kwartaal", { year: 2026, month: 8 }, nu);
    expect(vorig.maanden.map((m) => m.month)).toEqual([7, 8, 9]);
    expect(vorig.lopend).toBe(false);
  });
});

describe("per maand", () => {
  it("uitgavenVan counts all money out except income and transfers, refunds lower it", () => {
    expect(
      uitgavenVan([tx({ amount: -40 }), tx({ amount: 10 }), tx({ amount: 900, soort: "inkomen" }), tx({ amount: -500, soort: "overboeking" })]),
    ).toBe(30);
  });
  it("cijfersPerMaand: income, spending and what was left", () => {
    const c = cijfersPerMaand(
      [
        tx({ booked_on: "2026-11-20", amount: 2000, soort: "inkomen" }),
        tx({ booked_on: "2026-11-21", amount: -1500 }),
        tx({ booked_on: "2026-10-02", amount: -300 }),
      ],
      [okt, nov],
    );
    expect(c).toEqual([
      { maand: okt, inkomen: 0, uitgaven: 300, over: -300 },
      { maand: nov, inkomen: 2000, uitgaven: 1500, over: 500 },
    ]);
  });
  it("potPerMaand and somPerPot", () => {
    const per = potPerMaand([r("2026-10-03", -20), r("2026-11-03", -30), r("2026-11-04", 50), r("2026-11-05", -7, "p2"), r("2026-09-01", -99)], [okt, nov]);
    expect(per).toEqual({ p1: [20, 0], p2: [0, 7] });
    expect(somPerPot(per)).toEqual({ p1: 20, p2: 7 });
  });
  it("heatStap", () => {
    expect(heatStap(50, 100)).toBe(0);
    expect(heatStap(70, 100)).toBe(1);
    expect(heatStap(95, 100)).toBe(2);
    expect(heatStap(100, 100)).toBe(2);
    expect(heatStap(101, 100)).toBe(3);
    expect(heatStap(10, 0)).toBeNull();
  });
  it("vastPerMaand adds the fixed pots only", () => {
    expect(vastPerMaand([r("2026-10-01", -1000, "huur"), r("2026-11-01", -1050, "huur"), r("2026-11-02", -40)], new Set(["huur"]), [okt, nov])).toEqual([1000, 1050]);
  });
  it("perWeekdag averages over the number of such days", () => {
    // November 2026 starts on a Sunday: five Sundays and five Mondays.
    const w = perWeekdag([r("2026-11-02", -50), r("2026-11-09", -50), r("2026-11-01", -40)], [nov]);
    expect(w).toHaveLength(7);
    expect(w[0]).toBe(20); // 100 over 5 Mondays
    expect(w[6]).toBe(8); // 40 over 5 Sundays
    expect(w[3]).toBe(0);
  });
  it("tegenpartijTrend compares with the period before", () => {
    const t = tegenpartijTrend(
      [tx({ counterparty: "AH", amount: -110 }), tx({ counterparty: "Nieuw", amount: -20 })],
      [tx({ counterparty: "ah", amount: -100 })],
    );
    expect(t[0]).toMatchObject({ naam: "AH", bedrag: 110 });
    expect(t[0].trend).toBeCloseTo(0.1);
    expect(t[1].trend).toBeNull();
  });
  it("extraLoonMaanden: months with a fifth weekly pay", () => {
    const loon = (d: string) => tx({ booked_on: d, amount: 500, soort: "inkomen" });
    const okto = ["2026-10-02", "2026-10-09", "2026-10-16", "2026-10-23", "2026-10-30"].map(loon);
    const novo = ["2026-11-06", "2026-11-13", "2026-11-20", "2026-11-27"].map(loon);
    const sep = ["2026-09-04", "2026-09-11", "2026-09-18", "2026-09-25"].map(loon);
    expect(extraLoonMaanden([...okto, ...novo, ...sep], [{ year: 2026, month: 9 }, okt, nov])).toBe(1);
    // Monthly pay: nothing to say.
    expect(extraLoonMaanden([loon("2026-10-25"), loon("2026-11-25")], [okt, nov])).toBe(0);
  });
});

describe("kwartaal en jaar", () => {
  it("gemiddeldeMaand skips months without any spending", () => {
    expect(gemiddeldeMaand({ a: [10, 0, 30], b: [0, 0, 6] }, [0, 1, 2])).toEqual({ a: 20, b: 3 });
    expect(gemiddeldeMaand({ a: [0] }, [0])).toEqual({});
  });
  it("prognoseVoorPeriode adds months behind, this month's forecast and normal months to come", () => {
    const potjes = [pot({ id: "a", monthly_limit: 100 }), pot({ id: "huur", kind: "vast", monthly_limit: 1000 }), pot({ id: "nieuw", monthly_limit: 50 })];
    const p = prognoseVoorPeriode(potjes, { a: 180, huur: 1000 }, { a: 90, huur: 1000 }, { a: 80, huur: 990 }, 1);
    expect(p).toEqual({ a: 350, huur: 3000, nieuw: 50 });
  });
});

describe("maanden die tellen", () => {
  it("actieveMaanden and gemiddeldActief skip months before the data starts", () => {
    const cijfers = [
      { maand: okt, inkomen: 0, uitgaven: 0, over: 0 },
      { maand: nov, inkomen: 100, uitgaven: 40, over: 60 },
      { maand: dec, inkomen: 0, uitgaven: 0, over: 0 },
    ];
    const actief = actieveMaanden(cijfers, { p: [0, 0, 5] });
    expect(actief).toEqual([false, true, true]);
    expect(gemiddeldActief([0, 100, 0], actief)).toBe(50);
    expect(gemiddeldActief([1], [false])).toBe(0);
  });
  it("vastVerandering leaves out a likely partial first month", () => {
    expect(vastVerandering([0, 200, 1000, 1050], [false, true, true, true])).toEqual({ van: 2, verschil: 50 });
    expect(vastVerandering([900, 950], [true, true])).toEqual({ van: 0, verschil: 50 });
    expect(vastVerandering([0, 900], [false, true])).toBeNull();
  });
});
