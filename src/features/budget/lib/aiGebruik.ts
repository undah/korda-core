// src/features/budget/lib/aiGebruik.ts — Korda AI usage, added up for Meer → Korda AI-gebruik.
// No React, no Supabase: plain data in, totals out.

export type AISoort = "vraag" | "inzichten" | "indelen";

/** One row of budget_ai_gebruik_per_dag: one kind of job on one day (Dutch time). */
export type AIGebruikDag = {
  dag: string;
  soort: AISoort;
  keer: number;
  aanroepen: number;
  input_tokens: number;
  cache_write_tokens: number;
  cache_read_tokens: number;
  output_tokens: number;
  kosten_usd: number;
};

/** One job from budget_ai_gebruik. */
export type AIGebruikRij = {
  id: number;
  at: string;
  soort: AISoort;
  model: string;
  aanroepen: number;
  input_tokens: number;
  cache_write_tokens: number;
  cache_read_tokens: number;
  output_tokens: number;
  kosten_usd: number;
  user_id: string | null;
};

export type AITotaal = { keer: number; aanroepen: number; input: number; schrijf: number; lees: number; uit: number; kosten: number };

export const AI_SOORT: Record<AISoort, { naam: string; een: string; uitleg: string }> = {
  vraag: { naam: "Vragen", een: "Vraag", uitleg: "Wat jullie Korda AI vragen, met alles wat het daarvoor opzoekt" },
  inzichten: { naam: "Inzichten", een: "Inzichten", uitleg: "Wat opvalt: zondagavond, de 1e van de maand en bij Ververs" },
  indelen: { naam: "Indelen", een: "Indeelronde", uitleg: "Voorstellen voor nieuwe betalingen, op de achtergrond" },
};

const leeg = (): AITotaal => ({ keer: 0, aanroepen: 0, input: 0, schrijf: 0, lees: 0, uit: 0, kosten: 0 });

function telOp(t: AITotaal, d: AIGebruikDag): AITotaal {
  t.keer += Number(d.keer) || 0;
  t.aanroepen += Number(d.aanroepen) || 0;
  t.input += Number(d.input_tokens) || 0;
  t.schrijf += Number(d.cache_write_tokens) || 0;
  t.lees += Number(d.cache_read_tokens) || 0;
  t.uit += Number(d.output_tokens) || 0;
  t.kosten += Number(d.kosten_usd) || 0;
  return t;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const dagSleutel = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** First day of the month before `nu`: how far back the screen needs data. */
export function vanafVorigeMaand(nu = new Date()): string {
  return dagSleutel(new Date(nu.getFullYear(), nu.getMonth() - 1, 1));
}

/**
 * This month and last month, this month per kind, and the last 30 days one by
 * one (days without use as zero, so the chart has no gaps).
 */
export function vatGebruikSamen(dagen: AIGebruikDag[], nu = new Date()) {
  const maand = dagSleutel(nu).slice(0, 7);
  const vorige = vanafVorigeMaand(nu).slice(0, 7);
  const dezeMaand = leeg();
  const vorigeMaand = leeg();
  const perSoort: Record<AISoort, AITotaal> = { vraag: leeg(), inzichten: leeg(), indelen: leeg() };
  const perDag = new Map<string, AITotaal>();
  for (const d of dagen) {
    const m = d.dag.slice(0, 7);
    if (m === maand) {
      telOp(dezeMaand, d);
      if (perSoort[d.soort]) telOp(perSoort[d.soort], d);
    } else if (m === vorige) telOp(vorigeMaand, d);
    perDag.set(d.dag, telOp(perDag.get(d.dag) ?? leeg(), d));
  }
  const laatste30 = Array.from({ length: 30 }, (_, i) => {
    const dag = dagSleutel(new Date(nu.getFullYear(), nu.getMonth(), nu.getDate() - 29 + i));
    return { dag, ...(perDag.get(dag) ?? leeg()) };
  });
  const vragen = perSoort.vraag;
  return { dezeMaand, vorigeMaand, perSoort, laatste30, perVraag: vragen.keer ? vragen.kosten / vragen.keer : null };
}

/**
 * Roughly what the prompt cache saved: cache reads at full input price minus
 * what they cost, minus the extra for writing. At Opus 5.5 prices ($4 input,
 * $0.20 read, $5 write per million), the model Korda AI runs on.
 */
export function cacheBesparing(t: AITotaal): number {
  return (t.lees * (4 - 0.2) - t.schrijf * (5 - 4)) / 1e6;
}

/** Dollars, with a tenth of a cent for the small amounts a single question costs. */
export function dollar(n: number): string {
  const klein = n !== 0 && Math.abs(n) < 1;
  return new Intl.NumberFormat("nl-NL", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: klein ? 3 : 2,
    maximumFractionDigits: klein ? 3 : 2,
  }).format(n);
}

/** Token counts the short way: 950, 12,3K, 1,2 mln. */
export function tokens(n: number): string {
  return new Intl.NumberFormat("nl-NL", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}
