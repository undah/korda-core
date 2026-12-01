/**
 * What Korda AI costs, written down per job in budget_ai_gebruik: one row for
 * a question (however many lookups it took), a set of insights, or a batch of
 * sorting suggestions. The usage screen (Meer → Korda AI-gebruik) reads it.
 *
 * The price is worked out here, at the rate of the moment, and stored with the
 * row, so a later price change doesn't rewrite history. It's an estimate: the
 * invoice from Anthropic is what counts.
 *
 * Writing it down never gets in the way: when it fails, the answer still goes out.
 *
 * Nothing here is a route.
 */
import { db } from './budgetBank.js';

/**
 * USD per million tokens. Cache writes are the 5-minute kind (1.25× input);
 * cache reads 0.05× input on Opus 5.5, 0.1× on the others. The fallback
 * models are here because a declined request is answered by one of them.
 */
const PRIJZEN = {
  'claude-opus-5-5': { in: 4, schrijf: 5, lees: 0.2, uit: 20 },
  'claude-opus-5': { in: 5, schrijf: 6.25, lees: 0.5, uit: 25 },
  'claude-opus-4-8': { in: 5, schrijf: 6.25, lees: 0.5, uit: 25 },
  'claude-sonnet-5-5': { in: 2, schrijf: 2.5, lees: 0.1, uit: 10 },
  'claude-sonnet-5': { in: 2, schrijf: 2.5, lees: 0.2, uit: 10 },
  'claude-haiku-5-5': { in: 0.1, schrijf: 0.125, lees: 0.01, uit: 0.5 },
};
// Longest first, so claude-opus-5-5 isn't taken for claude-opus-5.
const MODELLEN = Object.keys(PRIJZEN).sort((a, b) => b.length - a.length);

export function prijsVoor(model) {
  const sleutel = MODELLEN.find((m) => String(model ?? '').startsWith(m));
  return PRIJZEN[sleutel ?? 'claude-opus-5-5'];
}

export function nieuweTeller() {
  return { aanroepen: 0, model: null, input: 0, schrijf: 0, lees: 0, uit: 0, kosten: 0 };
}

/** Add one API response (its `usage`) to the tally. */
export function tel(teller, antwoord) {
  const u = antwoord?.usage;
  if (!u) return teller;
  const p = prijsVoor(antwoord.model);
  const input = u.input_tokens ?? 0;
  const schrijf = u.cache_creation_input_tokens ?? 0;
  const lees = u.cache_read_input_tokens ?? 0;
  const uit = u.output_tokens ?? 0;
  teller.aanroepen += 1;
  teller.model = antwoord.model ?? teller.model;
  teller.input += input;
  teller.schrijf += schrijf;
  teller.lees += lees;
  teller.uit += uit;
  teller.kosten += (input * p.in + schrijf * p.schrijf + lees * p.lees + uit * p.uit) / 1e6;
  return teller;
}

/** Store the tally as one row. soort: 'vraag' | 'inzichten' | 'indelen'. */
export async function schrijfGebruik(env, { householdId, userId = null, soort }, teller) {
  if (!teller.aanroepen || !householdId) return;
  try {
    await db(env, 'budget_ai_gebruik', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        household_id: householdId,
        user_id: userId,
        soort,
        model: teller.model ?? 'onbekend',
        aanroepen: teller.aanroepen,
        input_tokens: teller.input,
        cache_write_tokens: teller.schrijf,
        cache_read_tokens: teller.lees,
        output_tokens: teller.uit,
        kosten_usd: Math.round(teller.kosten * 1e6) / 1e6,
      }),
    });
  } catch (e) {
    // Before budget_ai_gebruik.sql has run there's nowhere to write; the answer matters more.
    console.warn('Korda AI-gebruik niet bijgehouden:', e?.message ?? e);
  }
}
