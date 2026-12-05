import { describe, expect, it } from "vitest";
import {
  GEZAMENLIJK,
  LEEG_FILTER,
  filterTransacties,
  leesMaand,
  maandParam,
  naarCsv,
  pastBijZoek,
  perMaandBij,
  reeks,
  samenvatting,
} from "./transacties";
import type { TxMetDelen } from "../types";

let n = 0;
const tx = (o: Partial<TxMetDelen>): TxMetDelen =>
  ({
    id: `t${++n}`,
    booked_on: "2026-12-01",
    amount: -10,
    counterparty: "Albert Heijn",
    description: null,
    note: null,
    pot_id: null,
    soort: null,
    splits: [],
    account: { id: "a1", owner_id: "u1", provider: "enable_banking", is_joint: false, name: "Privé G" },
    ...o,
  }) as TxMetDelen;

const split = (pot_id: string, amount: number) => ({ id: pot_id, transaction_id: "x", household_id: "h", pot_id, amount });

describe("pastBijZoek", () => {
  const t = tx({ counterparty: "Thuisbezorgd.nl", description: "Bestelling 123", note: "verjaardag Sanne", amount: -31.5 });
  it("matches counterparty, description and note, case-insensitively", () => {
    expect(pastBijZoek(t, "thuis")).toBe(true);
    expect(pastBijZoek(t, "BESTELLING")).toBe(true);
    expect(pastBijZoek(t, "sanne")).toBe(true);
    expect(pastBijZoek(t, "jumbo")).toBe(false);
  });
  it("matches amounts typed the Dutch or English way", () => {
    expect(pastBijZoek(t, "31,5")).toBe(true);
    expect(pastBijZoek(t, "€ 31.50")).toBe(true);
    expect(pastBijZoek(t, "-31")).toBe(true);
    expect(pastBijZoek(t, "32")).toBe(false);
  });
  it("lets everything through on empty text", () => {
    expect(pastBijZoek(t, "  ")).toBe(true);
  });
});

describe("filterTransacties", () => {
  const open = tx({ amount: -20 });
  const ingedeeld = tx({ pot_id: "p1", amount: -80 });
  const gesplitst = tx({ splits: [split("p1", -5), split("p2", -5)] });
  const inkomen = tx({ soort: "inkomen", amount: 900, account: { id: "a2", owner_id: "u2", provider: "x", is_joint: true, name: "Gezamenlijk" } });
  const alle = [open, ingedeeld, gesplitst, inkomen];

  it("keeps everything with the empty filter", () => {
    expect(filterTransacties(alle, LEEG_FILTER)).toHaveLength(4);
  });
  it("narrows to what still needs sorting", () => {
    expect(filterTransacties(alle, { ...LEEG_FILTER, teSorteren: true })).toEqual([open]);
  });
  it("finds a pot in whole payments and in splits; 'geen' means no pot", () => {
    expect(filterTransacties(alle, { ...LEEG_FILTER, potId: "p1" })).toEqual([ingedeeld, gesplitst]);
    expect(filterTransacties(alle, { ...LEEG_FILTER, potId: "p2" })).toEqual([gesplitst]);
    expect(filterTransacties(alle, { ...LEEG_FILTER, potId: "geen" })).toEqual([open, inkomen]);
  });
  it("filters by account and by who paid, joint accounts apart", () => {
    expect(filterTransacties(alle, { ...LEEG_FILTER, accountId: "a2" })).toEqual([inkomen]);
    expect(filterTransacties(alle, { ...LEEG_FILTER, persoon: GEZAMENLIJK })).toEqual([inkomen]);
    expect(filterTransacties(alle, { ...LEEG_FILTER, persoon: "u1" })).toHaveLength(3);
  });
  it("bounds the size of the amount, sign ignored", () => {
    expect(filterTransacties(alle, { ...LEEG_FILTER, min: 15, max: 100 })).toEqual([open, ingedeeld]);
  });
  it("only spending leaves out income and marked payments", () => {
    expect(filterTransacties(alle, { ...LEEG_FILTER, alleenUitgaven: true })).toEqual([open, ingedeeld, gesplitst]);
  });
});

describe("samenvatting", () => {
  it("counts out, in and still-to-sort; transfers are neither", () => {
    const s = samenvatting([
      tx({ amount: -20 }),
      tx({ amount: -30.1, pot_id: "p1" }),
      tx({ amount: 500, soort: "inkomen" }),
      tx({ amount: -200, soort: "overboeking" }),
    ]);
    expect(s).toEqual({ uit: 50.1, in: 500, open: 1, openBedrag: 20 });
  });
});

describe("reeks", () => {
  const ids = ["a", "b", "c", "d"];
  it("takes the rows between, in either direction", () => {
    expect(reeks(ids, "b", "d")).toEqual(["b", "c", "d"]);
    expect(reeks(ids, "d", "b")).toEqual(["b", "c", "d"]);
  });
  it("falls back to the clicked row when the anchor is gone", () => {
    expect(reeks(ids, "x", "c")).toEqual(["c"]);
  });
});

describe("naarCsv", () => {
  it("writes Dutch Excel CSV: semicolons, decimal comma, quoted where needed", () => {
    const csv = naarCsv(
      [
        tx({ booked_on: "2026-12-18", counterparty: 'Bol.com "cadeau"', amount: -54.99, pot_id: "p1", note: "a; b" }),
        tx({ booked_on: "2026-12-17", counterparty: "Werkgever", amount: 870, soort: "inkomen" }),
        tx({ booked_on: "2026-12-16", counterparty: "HEMA", amount: -10, splits: [split("p1", -6), split("p2", -4)] }),
      ],
      (id) => ({ p1: "Cadeaus", p2: "Huis" })[id],
    );
    const regels = csv.replace("﻿", "").trim().split("\r\n");
    expect(csv.startsWith("﻿")).toBe(true);
    expect(regels[0]).toBe("Datum;Tegenpartij;Omschrijving;Rekening;Potje;Bedrag;Notitie");
    expect(regels[1]).toBe('2026-12-18;"Bol.com ""cadeau""";;Privé G;Cadeaus;-54,99;"a; b"');
    expect(regels[2]).toBe("2026-12-17;Werkgever;;Privé G;Inkomen;870,00;");
    expect(regels[3]).toBe("2026-12-16;HEMA;;Privé G;Cadeaus 6,00 + Huis 4,00;-10,00;");
  });
});

describe("perMaandBij", () => {
  it("sums spending at one counterparty per month, oldest first", () => {
    const r = perMaandBij(
      [
        tx({ booked_on: "2026-12-03", counterparty: "Thuisbezorgd.nl", amount: -20 }),
        tx({ booked_on: "2026-12-10", counterparty: "thuisbezorgd.nl ", amount: -11.5 }),
        tx({ booked_on: "2026-10-01", counterparty: "Thuisbezorgd.nl", amount: -48 }),
        tx({ booked_on: "2026-10-02", counterparty: "Thuisbezorgd.nl", amount: 15 }),
        tx({ booked_on: "2026-05-02", counterparty: "Thuisbezorgd.nl", amount: -99 }),
        tx({ booked_on: "2026-12-02", counterparty: "Jumbo", amount: -5 }),
      ],
      "Thuisbezorgd.nl",
      { year: 2026, month: 12 },
    );
    expect(r.map((m) => m.maand.month)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(r.map((m) => m.bedrag)).toEqual([0, 0, 0, 48, 0, 31.5]);
    expect(r[5].aantal).toBe(2);
  });
});

describe("maand in de URL", () => {
  it("round-trips and rejects nonsense", () => {
    expect(maandParam({ year: 2026, month: 3 })).toBe("2026-03");
    expect(leesMaand("2026-11")).toEqual({ year: 2026, month: 11 });
    expect(leesMaand("2026-13")).toBeNull();
    expect(leesMaand("nov")).toBeNull();
    expect(leesMaand(null)).toBeNull();
  });
});
