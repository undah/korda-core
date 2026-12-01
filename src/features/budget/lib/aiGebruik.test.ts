import { describe, expect, it } from "vitest";
import { cacheBesparing, dollar, vanafVorigeMaand, vatGebruikSamen, type AIGebruikDag } from "./aiGebruik";

const dag = (d: string, soort: AIGebruikDag["soort"], kosten: number, keer = 1): AIGebruikDag => ({
  dag: d,
  soort,
  keer,
  aanroepen: keer,
  input_tokens: 100,
  cache_write_tokens: 0,
  cache_read_tokens: 1000,
  output_tokens: 50,
  kosten_usd: kosten,
});

describe("Korda AI-gebruik optellen", () => {
  const nu = new Date(2026, 11, 10, 12); // 10 December 2026

  it("splitst deze maand, vorige maand en per soort", () => {
    const s = vatGebruikSamen(
      [
        dag("2026-11-03", "vraag", 0.5, 4),
        dag("2026-12-01", "inzichten", 0.02),
        dag("2026-12-09", "vraag", 0.1, 2),
        dag("2026-12-10", "vraag", 0.05, 1),
        dag("2026-12-10", "indelen", 0.01),
        dag("2026-10-01", "vraag", 9), // before last month: not counted
      ],
      nu,
    );
    expect(s.dezeMaand.kosten).toBeCloseTo(0.18);
    expect(s.vorigeMaand.kosten).toBeCloseTo(0.5);
    expect(s.perSoort.vraag.keer).toBe(3);
    expect(s.perVraag).toBeCloseTo(0.05);
    expect(s.dezeMaand.lees).toBe(4000);
  });

  it("geeft 30 dagen terug, eindigend vandaag, ook zonder gebruik", () => {
    const s = vatGebruikSamen([dag("2026-12-10", "vraag", 0.05), dag("2026-12-10", "indelen", 0.01)], nu);
    expect(s.laatste30).toHaveLength(30);
    expect(s.laatste30[0].dag).toBe("2026-11-11");
    expect(s.laatste30[29].dag).toBe("2026-12-10");
    expect(s.laatste30[29].kosten).toBeCloseTo(0.06);
    expect(s.laatste30[28].kosten).toBe(0);
    expect(s.perVraag).toBeCloseTo(0.05);
  });

  it("heeft geen gemiddelde per vraag zonder vragen", () => {
    expect(vatGebruikSamen([], nu).perVraag).toBeNull();
  });

  it("weet vanaf welke dag het moet ophalen", () => {
    expect(vanafVorigeMaand(nu)).toBe("2026-11-01");
    expect(vanafVorigeMaand(new Date(2026, 0, 15))).toBe("2025-12-01");
  });

  it("rekent de besparing van de cache uit", () => {
    // A million read from the cache instead of fresh input saves $3.80; writing 100k costs $0.10 extra.
    expect(cacheBesparing({ keer: 1, aanroepen: 1, input: 0, schrijf: 100_000, lees: 1_000_000, uit: 0, kosten: 0 })).toBeCloseTo(3.7);
  });

  it("toont kleine bedragen tot op een tiende cent", () => {
    expect(dollar(0.0438).replace(/\s/g, " ")).toBe("US$ 0,044");
    expect(dollar(12.5).replace(/\s/g, " ")).toBe("US$ 12,50");
  });
});
