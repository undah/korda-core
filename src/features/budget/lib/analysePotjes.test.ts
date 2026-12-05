import { describe, expect, it } from "vitest";
import {
  groepeerPotjes,
  lastenPerMaand,
  maandStand,
  perWeekdag,
  potJaarCijfers,
  potjesTotalen,
  prijsWijziging,
  reeksVoorPot,
  regelsVanPot,
  tegenpartijenInPot,
  vasteLastenTotalen,
  vervalKalender,
  vervalStand,
} from "./analysePotjes";
import type { VasteLastStatus } from "./inzicht";
import type { BudgetPot, BudgetRecurring, TxMetDelen } from "../types";

const pot = (o: Partial<BudgetPot>): BudgetPot =>
  ({ id: "p1", name: "x", monthly_limit: 100, scope: "shared", kind: "flexibel", groep: null, ...o }) as BudgetPot;
const last = (o: Partial<BudgetRecurring>): BudgetRecurring =>
  ({
    id: "l1",
    name: "Huur",
    amount: 1000,
    previous_amount: null,
    cadence: "maand",
    day_of_month: 1,
    month_of_year: null,
    is_subscription: false,
    ...o,
  }) as BudgetRecurring;
const st = (o: Partial<VasteLastStatus>): VasteLastStatus => ({
  last: last({}),
  dezeMaand: true,
  betaald: null,
  vervaldag: 1,
  nieuwePrijs: null,
  ...o,
});
const tx = (o: Partial<TxMetDelen> & { deel: number }) =>
  ({ id: Math.random().toString(36), booked_on: "2026-12-01", amount: o.deel, counterparty: "x", description: null, splits: [], ...o }) as TxMetDelen & {
    deel: number;
  };

const nov = { year: 2026, month: 11 };
const dec = { year: 2026, month: 12 };
const jan = { year: 2027, month: 1 };

describe("reeksVoorPot / regelsVanPot", () => {
  it("takes one pot out of the history and the lines, 0 where it had nothing", () => {
    const h = [
      { maand: nov, perPot: { p1: 40, p2: 9 } },
      { maand: dec, perPot: { p2: 5 } },
    ];
    expect(reeksVoorPot(h, "p1")).toEqual([
      { maand: nov, bedrag: 40 },
      { maand: dec, bedrag: 0 },
    ]);
    const regels = [
      { pot_id: "p1", amount: -1, booked_on: "2026-12-01" },
      { pot_id: "p2", amount: -2, booked_on: "2026-12-01" },
    ];
    expect(regelsVanPot(regels, "p2")).toEqual([regels[1]]);
  });
});

describe("groepeerPotjes", () => {
  it("puts shared first, leaves out an empty group and adds up limits", () => {
    const g = groepeerPotjes([pot({ id: "a", scope: "personal", monthly_limit: 20 }), pot({ id: "b", monthly_limit: 30.5 })]);
    expect(g.map((x) => [x.id, x.limiet])).toEqual([
      ["shared", 30.5],
      ["personal", 20],
    ]);
    expect(groepeerPotjes([pot({})]).map((x) => x.id)).toEqual(["shared"]);
  });
});

describe("potjesTotalen", () => {
  it("splits flexible and fixed, per group, and what the suggestions would change", () => {
    const t = potjesTotalen(
      [
        pot({ id: "a", monthly_limit: 500, groep: "nodig" }),
        pot({ id: "b", monthly_limit: 1200, kind: "vast", groep: "nodig" }),
        pot({ id: "c", monthly_limit: 100 }),
      ],
      { a: 450, c: 150 },
    );
    expect(t).toMatchObject({ limiet: 1800, flexibel: 600, vast: 1200, naVoorstellen: 1800, verschilVoorstellen: 0 });
    expect(t.perGroep).toEqual({ nodig: 1700, wil: 0, sparen: 0, zonder: 100 });
    expect(potjesTotalen([pot({ id: "a" })], { a: 130 }).verschilVoorstellen).toBe(30);
  });
});

describe("potJaarCijfers", () => {
  it("leaves the month looked at out and only counts months the pot was used", () => {
    const reeks = [0, 80, 120, 0, 100, 999].map((bedrag, i) => ({ maand: { year: 2026, month: i + 1 }, bedrag }));
    const c = potJaarCijfers(reeks, 100);
    expect(c.gemiddeld).toBe(100);
    expect(c.vorige).toBe(100);
    expect(c.hoogste?.bedrag).toBe(120);
    expect(c.laagste?.bedrag).toBe(80);
    expect(c.maandenGebruikt).toBe(3);
    expect(c.keerOver).toBe(1);
  });

  it("has no average without earlier use", () => {
    const c = potJaarCijfers([{ maand: dec, bedrag: 50 }], 100);
    expect(c).toMatchObject({ gemiddeld: null, hoogste: null, laagste: null, vorige: 0, keerOver: 0 });
  });
});

describe("tegenpartijenInPot", () => {
  it("adds up the part in this pot per counterparty, refunds lower it", () => {
    const l = tegenpartijenInPot([
      tx({ counterparty: "Albert Heijn", deel: -30 }),
      tx({ counterparty: "albert  heijn ", deel: -20 }),
      tx({ counterparty: "Albert Heijn", deel: 5 }),
      tx({ counterparty: "Jumbo", deel: -60 }),
      tx({ counterparty: "Retour", deel: 10 }),
    ]);
    expect(l).toEqual([
      { naam: "Jumbo", aantal: 1, bedrag: 60, gemiddeld: 60 },
      { naam: "Albert Heijn", aantal: 2, bedrag: 45, gemiddeld: 22.5 },
    ]);
  });
});

describe("perWeekdag", () => {
  it("puts Monday first", () => {
    // 2026-12-07 is a Monday, 2026-12-13 a Sunday.
    const w = perWeekdag([
      { pot_id: "p", amount: -10, booked_on: "2026-12-07" },
      { pot_id: "p", amount: -5, booked_on: "2026-12-13" },
      { pot_id: "p", amount: 2, booked_on: "2026-12-13" },
    ]);
    expect(w).toEqual([10, 0, 0, 0, 0, 0, 3]);
  });
});

describe("vervalStand", () => {
  const nu = new Date(2026, 11, 10);
  it("paid, coming, late (more than 3 days past) and not due", () => {
    expect(vervalStand(st({ betaald: tx({ deel: -1000 }) }), dec, nu)).toBe("betaald");
    expect(vervalStand(st({ vervaldag: 7 }), dec, nu)).toBe("komt");
    expect(vervalStand(st({ vervaldag: 6 }), dec, nu)).toBe("laat");
    expect(vervalStand(st({ vervaldag: 28 }), dec, nu)).toBe("komt");
    expect(vervalStand(st({ dezeMaand: false }), dec, nu)).toBe("geen");
  });
  it("a month that's over says not seen, a future one says coming", () => {
    expect(vervalStand(st({}), nov, nu)).toBe("niet_gezien");
    expect(vervalStand(st({}), jan, nu)).toBe("komt");
  });
});

describe("vervalKalender / maandStand", () => {
  const nu = new Date(2026, 10, 20);
  const statussen = [
    st({ last: last({ id: "a", amount: 1000 }), vervaldag: 1, betaald: tx({ deel: -1010, amount: -1010 }) }),
    st({ last: last({ id: "b", amount: 15 }), vervaldag: 30 }),
    st({ last: last({ id: "c", amount: 40 }), vervaldag: 10 }),
    st({ last: last({ id: "d", amount: 99 }), dezeMaand: false }),
  ];
  it("puts each item on its day, leaving out what isn't due", () => {
    const k = vervalKalender(statussen, nov);
    expect(k).toHaveLength(30);
    expect(k[0].map((s) => s.last.id)).toEqual(["a"]);
    expect(k[29].map((s) => s.last.id)).toEqual(["b"]);
    expect(k.flat()).toHaveLength(3);
  });
  it("counts what went out and what's still open", () => {
    expect(maandStand(statussen, nov, nu)).toEqual({ betaald: 1010, betaaldAantal: 1, open: 55, openAantal: 2, laat: 1 });
  });
});

describe("lastenPerMaand", () => {
  it("monthly ones every month, yearly ones in their month", () => {
    const r = lastenPerMaand([last({ amount: 10 }), last({ id: "j", cadence: "jaar", month_of_year: 1, amount: 120 })], dec, 3);
    expect(r.map((x) => x.bedrag)).toEqual([10, 130, 10]);
    expect(r[1].maand).toEqual(jan);
    expect(r[1].jaarlijks.map((l) => l.id)).toEqual(["j"]);
  });
});

describe("prijsWijziging / vasteLastenTotalen", () => {
  it("works out the change per year, null without one", () => {
    expect(prijsWijziging(last({ amount: 12, previous_amount: 10 }))).toEqual({ oud: 10, nieuw: 12, perJaar: 24, procent: 0.2 });
    expect(prijsWijziging(last({ amount: 100, previous_amount: 120, cadence: "jaar" }))?.perJaar).toBe(-20);
    expect(prijsWijziging(last({}))).toBeNull();
  });
  it("adds up per month, per year and subscriptions", () => {
    const t = vasteLastenTotalen([
      last({ amount: 1000 }),
      last({ amount: 12, previous_amount: 10, is_subscription: true }),
      last({ amount: 120, cadence: "jaar", is_subscription: true }),
    ]);
    expect(t).toEqual({ maand: 1022, jaar: 12264, aboJaar: 264, aboAantal: 2, prijsStijgingJaar: 24 });
  });
});
