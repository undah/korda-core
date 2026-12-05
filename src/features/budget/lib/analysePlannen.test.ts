import { describe, expect, it } from "vitest";
import {
  betaaldPerMaand,
  doelProjectie,
  doelVerloop,
  koppelStatus,
  renteInPlan,
  sneeuwbalOpties,
  type GedeeldeRegel,
} from "./analysePlannen";
import { aflosPlan, schuldStanden } from "./schulden";
import type { BudgetDebt } from "../types";

const NU = new Date(2026, 11, 5, 12); // 5 december 2026, midday
// Local times (no Z), so the month a booking lands in doesn't depend on the test machine.
const boek = (created_at: string, amount: number) => ({ created_at, amount });

describe("doelVerloop", () => {
  it("adds up per month from the start to this month", () => {
    const v = doelVerloop(
      [boek("2026-09-10T10:00:00", 100), boek("2026-10-02T10:00:00", 50), boek("2026-12-01T09:00:00", -20)],
      "2026-09-01T08:00:00",
      NU,
    );
    expect(v.map((r) => `${r.maand.month}:${r.saldo}`)).toEqual(["9:100", "10:150", "11:150", "12:130"]);
  });

  it("starts at an entry older than the goal itself", () => {
    const v = doelVerloop([boek("2026-10-31T23:30:00", 40)], "2026-11-15T08:00:00", NU);
    expect(v[0]).toEqual({ maand: { year: 2026, month: 10 }, saldo: 40 });
    expect(v).toHaveLength(3);
  });

  it("keeps at most `max` months, folding the rest into the first", () => {
    const v = doelVerloop([boek("2025-01-10T10:00:00", 500), boek("2026-11-10T10:00:00", 25)], "2025-01-01T08:00:00", NU, 3);
    expect(v.map((r) => `${r.maand.month}:${r.saldo}`)).toEqual(["10:500", "11:525", "12:525"]);
  });

  it("is one month for a goal made today", () => {
    expect(doelVerloop([], "2026-12-05T08:00:00", NU)).toEqual([{ maand: { year: 2026, month: 12 }, saldo: 0 }]);
  });
});

describe("doelProjectie", () => {
  const doel = (o: Partial<Parameters<typeof doelProjectie>[0]>) => ({
    target: 1000,
    saldo: 400,
    deadline: null,
    created_at: "2026-06-01T08:00:00",
    entries: [boek("2026-09-05T10:00:00", 100), boek("2026-10-05T10:00:00", 100), boek("2026-11-05T10:00:00", 100), boek("2026-06-05T10:00:00", 100)],
    ...o,
  });

  it("is on schedule when the last three months keep up with what the deadline needs", () => {
    const p = doelProjectie(doel({ deadline: "2027-06-30" }), NU);
    expect(p.maanden).toBe(6);
    expect(p.nodigPerMaand).toBe(100);
    expect(p.tempo).toBe(100);
    expect(p.status).toBe("op_schema");
    expect(p.verwachtKlaar).toEqual({ year: 2027, month: 6 });
  });

  it("falls behind when it needs more than goes in", () => {
    const p = doelProjectie(doel({ deadline: "2027-03-01" }), NU);
    expect(p.nodigPerMaand).toBe(200);
    expect(p.status).toBe("achter");
  });

  it("doesn't count this month's half-done saving in the tempo", () => {
    const p = doelProjectie(doel({ entries: [...doel({}).entries, boek("2026-12-02T10:00:00", 600)] }), NU);
    expect(p.tempo).toBe(100);
  });

  it("averages only over the months since a young goal started", () => {
    const p = doelProjectie(doel({ created_at: "2026-11-01T08:00:00", entries: [boek("2026-11-05T10:00:00", 300)] }), NU);
    expect(p.tempo).toBe(300);
    expect(p.status).toBe("zonder_datum");
    expect(p.verwachtKlaar).toEqual({ year: 2027, month: 2 });
  });

  it("uses this month for a goal made this month", () => {
    const p = doelProjectie(doel({ created_at: "2026-12-01T08:00:00", entries: [boek("2026-12-01T10:00:00", 50)] }), NU);
    expect(p.tempo).toBe(50);
  });

  it("knows reached, this month, gone and stalled", () => {
    expect(doelProjectie(doel({ saldo: 1000 }), NU).status).toBe("gehaald");
    expect(doelProjectie(doel({ deadline: "2026-12-31" }), NU).status).toBe("deze_maand");
    expect(doelProjectie(doel({ deadline: "2026-10-31" }), NU).status).toBe("voorbij");
    const stil = doelProjectie(doel({ entries: [boek("2026-06-05T10:00:00", 400)] }), NU);
    expect(stil.status).toBe("stil");
    expect(stil.verwachtKlaar).toBeNull();
  });
});

describe("betaaldPerMaand", () => {
  const r = (booked_on: string, amount: number, account_id: string, pot_id: string | null = "gedeeld"): GedeeldeRegel => ({
    booked_on,
    amount,
    account_id,
    pot_id,
  });
  const maanden = [
    { year: 2026, month: 11 },
    { year: 2026, month: 12 },
  ];
  const eigenaar = new Map([
    ["acc-anna", "anna"],
    ["acc-bram", "bram"],
  ]);

  it("splits shared spending per month and per payer, leaving joint, private and other months out", () => {
    const rijen = betaaldPerMaand(
      [
        r("2026-11-03", -40, "acc-anna"),
        r("2026-11-20", -60.5, "acc-bram"),
        r("2026-11-21", 10, "acc-bram"), // a refund lowers what Bram paid
        r("2026-12-01", -25, "acc-anna"),
        r("2026-12-02", -100, "acc-joint"), // joint account: nobody's
        r("2026-12-03", -30, "acc-anna", "prive"), // personal pot
        r("2026-12-04", -30, "acc-anna", null),
        r("2026-10-30", -999, "acc-anna"), // before the range
      ],
      new Set(["gedeeld"]),
      eigenaar,
      maanden,
    );
    expect(rijen[0]).toEqual({ maand: maanden[0], perPersoon: { anna: 40, bram: 50.5 }, totaal: 90.5 });
    expect(rijen[1]).toEqual({ maand: maanden[1], perPersoon: { anna: 25 }, totaal: 25 });
  });
});

describe("schulden: rente en sneeuwbal", () => {
  const schuld = (o: Partial<BudgetDebt>): BudgetDebt => ({
    id: "s",
    household_id: "hh",
    name: "Schuld",
    soort: "lening",
    counterparty: null,
    original_amount: 1200,
    balance: 1200,
    balance_date: "2026-11-30",
    monthly_payment: 100,
    day_of_month: 28,
    interest_rate: 0,
    scope: "shared",
    owner_id: null,
    archived_at: null,
    created_at: "2026-11-30T10:00:00Z",
    ...o,
  });

  it("pays no interest on a plan without it", () => {
    const standen = schuldStanden([schuld({})], [], [], NU);
    expect(renteInPlan(aflosPlan(standen, 0, NU), standen)).toBe(0);
  });

  it("adds up the interest month by month", () => {
    // 1200 at 12% a year, 1% a month, 100 a month: about 1200 + interest paid back.
    const standen = schuldStanden([schuld({ interest_rate: 12 })], [], [], NU);
    const plan = aflosPlan(standen, 0, NU);
    const rente = renteInPlan(plan, standen);
    // Payments = principal + interest: twelve full instalments plus the remainder in the last month.
    const betaald = 1200 + rente;
    expect(rente).toBeGreaterThan(70);
    expect(rente).toBeLessThan(90);
    expect(Math.ceil(betaald / 100)).toBe(plan.maanden.length);
  });

  it("compares extra per month against the plan as it is now", () => {
    const standen = schuldStanden(
      [schuld({ id: "a", balance: 300, original_amount: 300, monthly_payment: 50 }), schuld({ id: "b", balance: 2000, original_amount: 2000, interest_rate: 10 })],
      [],
      [],
      NU,
    );
    const [nu, plus100] = sneeuwbalOpties(standen, [0, 100], NU);
    expect(nu.eerder).toBe(0);
    expect(nu.bespaard).toBe(0);
    expect(plus100.eerder).toBeGreaterThan(0);
    expect(plus100.rente).toBeLessThan(nu.rente);
    expect(plus100.bespaard).toBeCloseTo(nu.rente - plus100.rente, 2);
  });

  it("says nothing about sooner when the plan never ends", () => {
    const standen = schuldStanden([schuld({ balance: 20000, original_amount: 20000, interest_rate: 6, monthly_payment: 100 })], [], [], NU);
    const [nu, plus50] = sneeuwbalOpties(standen, [0, 50], NU);
    expect(nu.plan.eind).toBeNull();
    expect(nu.eerder).toBeNull();
    expect(plus50.plan.eind).not.toBeNull();
    expect(plus50.eerder).toBeNull();
    expect(plus50.bespaard).toBe(0);
  });
});

describe("koppelStatus", () => {
  const rek = { link_id: "l1", consent_valid_until: "2027-05-01T00:00:00Z", sync_error: null };

  it("is fine with a link, no error and consent far off", () => {
    expect(koppelStatus(rek, undefined, true, NU)).toEqual({ soort: "ok", geldigTot: "2027-05-01T00:00:00Z", melding: null });
  });

  it("prefers your own consent over the account's summary", () => {
    const s = koppelStatus(rek, { valid_until: "2026-12-10T12:00:00", sync_error: null }, true, NU);
    expect(s.soort).toBe("verloopt");
    expect(s.melding).toBe("Je toestemming verloopt over 5 dagen");
  });

  it("reports a lost link before an error, and an error before expiry", () => {
    expect(koppelStatus({ ...rek, link_id: null }, undefined, true, NU).soort).toBe("los");
    expect(koppelStatus({ ...rek, sync_error: "Bank niet bereikbaar" }, undefined, true, NU)).toMatchObject({
      soort: "fout",
      melding: "Bank niet bereikbaar",
    });
  });

  it("only looks at your own link for someone else's account", () => {
    expect(koppelStatus(rek, undefined, false, NU).soort).toBe("via_ander");
    expect(koppelStatus({ ...rek, sync_error: "kapot" }, { valid_until: "2027-05-01T00:00:00Z", sync_error: null }, false, NU).soort).toBe("ok");
    expect(koppelStatus(rek, { valid_until: "2026-12-06T13:00:00", sync_error: null }, false, NU).melding).toBe(
      "Jouw toestemming verloopt over 2 dagen",
    );
  });
});
