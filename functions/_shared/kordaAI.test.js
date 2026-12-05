// @vitest-environment node
// Korda AI end to end, with the database and the Claude API replaced by fakes:
// the fact sheet, the lookups, the tool loop, proposal memory and the cost ledger.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({ rondes: [], verzoeken: [] }));

vi.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {}
  class RateLimitError extends APIError {}
  class AuthenticationError extends APIError {}
  /** A stream that replays one scripted response: its text as deltas, then the whole message. */
  function nepStream(bericht) {
    return {
      async *[Symbol.asyncIterator]() {
        for (const b of bericht.content) {
          if (b.type === 'text') yield { type: 'content_block_delta', delta: { type: 'text_delta', text: b.text } };
        }
      },
      finalMessage: async () => bericht,
      abort() {},
    };
  }
  class Anthropic {
    constructor() {
      this.beta = {
        messages: {
          stream: (body) => {
            sdk.verzoeken.push(structuredClone(body));
            const volgende = sdk.rondes.shift();
            return nepStream(typeof volgende === 'function' ? volgende(body) : volgende);
          },
        },
      };
    }
  }
  Anthropic.APIError = APIError;
  Anthropic.RateLimitError = RateLimitError;
  Anthropic.AuthenticationError = AuthenticationError;
  return { default: Anthropic };
});

const { beantwoordStream, bouwGesprek, naFallback } = await import('./kordaAI.js');
const { verzamelFeiten } = await import('./budgetFeiten.js');
const { voerZoekUit } = await import('./kordaZoek.js');
const { maakVoorstel } = await import('./kordaActies.js');

const env = { ANTHROPIC_API_KEY: 'test', SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'geheim' };
const nbsp = (s) => s.replace(/ /g, ' ');

const POTTEN = [
  { id: 'pot-bood', name: 'Boodschappen', emoji: '🛒', monthly_limit: '600', kind: 'flexibel', scope: 'shared', owner_id: null, groep: 'nodig', archived_at: null },
  { id: 'pot-huur', name: 'Huur', emoji: '🏠', monthly_limit: '1200', kind: 'vast', scope: 'shared', owner_id: null, groep: 'nodig', archived_at: null },
  { id: 'pot-pizza', name: 'Pizza', emoji: '🍕', monthly_limit: '50', kind: 'flexibel', scope: 'shared', owner_id: null, groep: 'wil', archived_at: '2026-01-01T00:00:00Z' },
];
const tx = (id, booked_on, amount, counterparty, extra = {}) => ({
  id,
  account_id: 'acc1',
  amount: String(amount),
  counterparty,
  description: null,
  booked_on,
  soort: null,
  pot_id: null,
  splits: [],
  ...extra,
});
const RECENT = [
  tx('tx1', '2026-12-05', -80, 'Albert Heijn', { pot_id: 'pot-bood' }),
  tx('tx4', '2026-11-28', -1200, 'Woonstichting', { pot_id: 'pot-huur' }),
  tx('tx2', '2026-11-24', 3000, 'Werkgever BV', { soort: 'inkomen' }),
  tx('tx3', '2026-10-24', 3000, 'Werkgever BV', { soort: 'inkomen' }),
];
const REGELS = [
  { pot_id: 'pot-bood', amount: '-80', booked_on: '2026-12-05' },
  { pot_id: 'pot-huur', amount: '-1200', booked_on: '2026-11-28' },
  { pot_id: 'pot-bood', amount: '-100', booked_on: '2026-10-03' },
  { pot_id: 'pot-pizza', amount: '-20', booked_on: '2026-10-05' },
];
const OUDE_PIZZA = tx('tx-oud', '2025-03-14', -23.5, "Domino's Pizza", { description: 'Utrecht' });

let geschreven;
let urls;
/** Debts in the fake database; empty unless a test sets them. */
let schuldData = { debts: [], tx: [] };

function nepDatabase() {
  return vi.fn(async (url, init = {}) => {
    const u = decodeURIComponent(String(url));
    urls.push(u);
    const pad = u.split('/rest/v1/')[1];
    const json = (data, status = 200) => new Response(data === null ? '' : JSON.stringify(data), { status });
    if (init.method === 'POST') {
      geschreven.push({ pad, body: JSON.parse(init.body) });
      return json(null, 201);
    }
    if (pad.startsWith('budget_households')) return json([{ savings_balance: '5000', savings_updated_at: '2026-11-20T10:00:00Z' }]);
    if (pad.startsWith('budget_pots')) return json(POTTEN);
    if (pad.startsWith('budget_tx_lines')) return json(REGELS);
    if (pad.startsWith('budget_debts')) return json(schuldData.debts);
    if (pad.startsWith('budget_debt_payments')) return json([]);
    if (pad.startsWith('budget_transactions')) {
      if (pad.includes('amount=lt.0') && !pad.includes('or=(')) return json(schuldData.tx);
      if (pad.includes('order=booked_on.asc')) return json([{ booked_on: '2025-01-02' }]);
      if (pad.includes('or=(')) return json([OUDE_PIZZA]);
      return json(RECENT);
    }
    if (pad.startsWith('budget_accounts')) return json([{ id: 'acc1', owner_id: 'u1', visibility: 'shared' }]);
    if (pad.startsWith('budget_recurring')) {
      return json([
        {
          name: 'Huur',
          counterparty: 'woonstichting',
          amount: '1200',
          previous_amount: null,
          price_changed_at: null,
          cadence: 'maand',
          day_of_month: 28,
          month_of_year: null,
          pot_id: 'pot-huur',
          scope: 'shared',
          owner_id: null,
          is_subscription: false,
        },
      ]);
    }
    return json([]);
  });
}

/** Everything the stream sends, as parsed lines. */
async function lees(stroom) {
  const tekst = await new Response(stroom).text();
  return tekst
    .split('\n')
    .filter(Boolean)
    .map((r) => JSON.parse(r));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
  geschreven = [];
  urls = [];
  schuldData = { debts: [], tx: [] };
  sdk.rondes = [];
  sdk.verzoeken = [];
  vi.stubGlobal('fetch', nepDatabase());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('het feitenblad', () => {
  it('weet wat er vrij is, wat er nog komt, wanneer het loon komt en hoe de maanden liepen', async () => {
    const { tekst } = await verzamelFeiten(env, 'hh1', 'u1');
    const t = nbsp(tekst);
    expect(t).toContain('Vandaag: donderdag 2026-12-10');
    // 600 − 80 in Boodschappen; rent is a fixed pot, so it isn't taken from the free room. 22 days left.
    expect(t).toContain('Vrij te besteden: nog € 520,00 in de flexibele potjes; nog 22 dagen inclusief vandaag, dus ongeveer € 23,64 per dag.');
    expect(t).toContain('Huur € 1.200,00 rond de 28e');
    expect(t).toContain('Het grootste inkomen komt meestal rond de 24e binnen; deze maand nog niet binnen.');
    expect(t).toContain('Spaarsaldo (buffer, zelf ingevuld op 2026-11-20): € 5.000,00, genoeg voor ongeveer 4,2 maanden vaste lasten');
    expect(t).toContain('2026-11: inkomen € 3.000,00, uitgegeven in potjes € 1.200,00');
    // An archived pot still counts in the months it was used.
    expect(t).toContain('2026-10: inkomen € 3.000,00, uitgegeven in potjes € 120,00');
    expect(t).toContain('2026-12 (tot nu toe)');
    expect(t).toContain('p1 🛒 Boodschappen [nodig]');
    expect(t).toContain('nog € 520,00 over');
  });

  it('haalt betalingen per 1000 op, zodat er boven de 1000 niets wegvalt', async () => {
    const vol = Array.from({ length: 1000 }, (_, i) => tx(`v${i}`, '2026-12-01', -1, 'Winkel'));
    const nep = nepDatabase();
    const db = vi.fn(async (url, init) => {
      const u = decodeURIComponent(String(url));
      if (u.includes('budget_transactions') && u.includes('order=booked_on.desc') && u.includes('offset=0')) return new Response(JSON.stringify(vol));
      return nep(url, init);
    });
    vi.stubGlobal('fetch', db);
    const { txAlias } = await verzamelFeiten(env, 'hh1', 'u1');
    expect(urls.some((u) => u.includes('budget_transactions') && u.includes('offset=1000'))).toBe(true);
    expect(txAlias.size).toBe(1000); // the list itself stays capped at 1000 lines
  });
});

describe('schulden', () => {
  const schuld = (o) => ({
    household_id: 'hh1',
    soort: 'regeling',
    balance_date: '2026-11-30',
    interest_rate: '0',
    scope: 'shared',
    owner_id: null,
    archived_at: null,
    ...o,
  });
  beforeEach(() => {
    schuldData = {
      debts: [
        schuld({ id: 'bel', name: 'Belastingdienst', counterparty: 'belastingdienst', original_amount: '2000', balance: '1300', monthly_payment: '100', day_of_month: 1 }),
        schuld({ id: 'tel', name: 'Telefoon', soort: 'krediet', counterparty: 'odido', original_amount: '720', balance: '405', monthly_payment: '45', day_of_month: 15 }),
        schuld({ id: 'geheim', name: 'Lening van u2', counterparty: 'bank', original_amount: '900', balance: '900', monthly_payment: '90', day_of_month: 20, scope: 'personal', owner_id: 'u2' }),
        schuld({ id: 'duo', name: 'DUO', original_amount: '4200', balance: '0', monthly_payment: '80', day_of_month: 20, archived_at: '2026-06-01T00:00:00Z' }),
      ],
      tx: [tx('txo', '2026-12-08', -45, 'Odido Netherlands')],
    };
  });

  it('staan in het feitenblad, met stand, deze maand en wanneer ze weg zijn', async () => {
    const { tekst, schuldAlias } = await verzamelFeiten(env, 'hh1', 'u1');
    const t = nbsp(tekst);
    expect(t).toContain('s1 Belastingdienst (betalingsregeling) · nog € 1.300,00 open van € 2.000,00 (35% afgelost)');
    expect(t).toContain('deze maand: 9 dagen te laat, nog € 100,00 te betalen (stond op de 1e)');
    expect(t).toContain('s2 Telefoon (krediet) · nog € 360,00 open');
    expect(t).toContain('deze maand: termijn betaald');
    expect(t).toContain('Schuldenvrij zoals nu: december 2027');
    expect(t).toContain('Afgeloste schulden: DUO (€ 4.200,00).');
    // Someone else's personal debt stays theirs.
    expect(t).not.toContain('Lening van u2');
    expect([...schuldAlias.keys()]).toEqual(['s1', 's2']);
  });

  it('tellen mee in wat er nog komt en wat er vrij is, behalve als ze al een vaste last zijn', async () => {
    // Paid to the landlord: that's the rent, already a fixed cost.
    schuldData.debts.push(
      schuld({ id: 'huur', name: 'Huurachterstand', counterparty: 'woonstichting', original_amount: '600', balance: '600', monthly_payment: '150', day_of_month: 28 }),
    );
    const { tekst } = await verzamelFeiten(env, 'hh1', 'u1');
    const t = nbsp(tekst);
    // 520 free in Boodschappen, minus the late €100 to the Belastingdienst; Telefoon is paid.
    expect(t).toContain(
      'Vrij te besteden: nog € 420,00 in de flexibele potjes (daar is € 100,00 aan aflossingen die er nog van afgaan al vanaf); nog 22 dagen inclusief vandaag, dus ongeveer € 19,09 per dag.',
    );
    expect(t).toContain(
      'Vaste lasten en aflossingen die deze maand nog moeten komen (samen € 1.300,00): Belastingdienst (aflossing schuld) € 100,00 op de 1e, te laat; Huur € 1.200,00 rond de 28e.',
    );
  });

  it('een schuld die pas later begint is niet te laat en telt nog niet mee', async () => {
    schuldData.debts[0] = { ...schuldData.debts[0], first_due_on: '2027-01-01' };
    const feiten = await verzamelFeiten(env, 'hh1', 'u1');
    const t = nbsp(feiten.tekst);
    expect(t).toContain('deze maand: nog niets: de eerste termijn is op 2027-01-01 (over 22 dagen)');
    expect(t).not.toContain('aflossing schuld');
    const { acties, notities } = await maakVoorstel([{ name: 'schuld_betaald', input: { schuld: 's1' } }], { ...feiten, userId: 'u1' });
    expect(acties).toEqual([]);
    expect(notities).toEqual(['Belastingdienst begint pas op 2027-01-01; deze maand staat er niets open.']);
  });

  it('Korda AI kan een termijn op betaald zetten, maar niet een die al betaald is', async () => {
    const feiten = await verzamelFeiten(env, 'hh1', 'u1');
    const { acties, notities } = await maakVoorstel(
      [
        { name: 'schuld_betaald', input: { schuld: 's1' } },
        { name: 'schuld_betaald', input: { schuld: 's2' } },
        { name: 'schuld_betaald', input: { schuld: 's9' } },
      ],
      { ...feiten, userId: 'u1' },
    );
    expect(acties).toEqual([
      expect.objectContaining({ type: 'schuld_betaald', schuldId: 'bel', bedrag: 100 }),
    ]);
    expect(notities).toEqual(['De termijn van Telefoon staat deze maand al op betaald.', 'Schuld s9 ken ik niet.']);
  });
});

describe('opzoeken', () => {
  it('zet maanden naast elkaar, met gearchiveerde potjes erbij', async () => {
    const { zicht } = await verzamelFeiten(env, 'hh1', 'u1');
    const r = await voerZoekUit(env, { name: 'maandoverzicht', input: { vanaf: '2026-10', tot: '2026-11' } }, zicht, { paginas: 10 });
    const t = nbsp(r.tekst);
    expect(t).toContain('2026-10: inkomen € 3.000,00 · uitgegeven € 120,00 (p1 🛒 Boodschappen € 100,00; 🍕 Pizza (gearchiveerd) € 20,00)');
    expect(t).toContain('2026-11: inkomen € 3.000,00 · uitgegeven € 1.200,00 (p2 🏠 Huur € 1.200,00)');
    expect(t).toContain('Samen over 2 maanden: inkomen € 6.000,00, uitgegeven € 1.320,00');
  });

  it('zoekt op woorden in de database en geeft oude betalingen een code', async () => {
    const feiten = await verzamelFeiten(env, 'hh1', 'u1');
    const r = await voerZoekUit(env, { name: 'zoek_betalingen', input: { zoek: ['Domino"s);drop', 'x'] } }, feiten.zicht, { paginas: 10 });
    const filter = urls.find((u) => u.includes('or=('));
    // Only safe characters reach the filter; one-letter words are dropped.
    expect(filter).toContain('or=(counterparty.ilike."*domino s drop*",description.ilike."*domino s drop*")');
    expect(nbsp(r.tekst)).toContain("1 betaling gevonden");
    expect(r.tekst).toMatch(/t5 · 2025-03-14 · -€\s23,50 · Domino's Pizza \(Utrecht\) · nog niet ingedeeld/);
    expect(feiten.txAlias.get('t5').id).toBe('tx-oud');
  });

  it('meldt een onbekend potje als fout in plaats van iets te verzinnen', async () => {
    const { zicht } = await verzamelFeiten(env, 'hh1', 'u1');
    const r = await voerZoekUit(env, { name: 'zoek_betalingen', input: { potjes: ['p9'] } }, zicht, { paginas: 10 });
    expect(r.fout).toContain('p9');
  });
});

describe('het gesprek', () => {
  it('vertelt wat er met een voorstel gebeurde, als KordaBudget, na het volgende bericht', () => {
    const g = bouwGesprek(
      [
        { rol: 'jij', tekst: 'Maak een potje voor pizza' },
        { rol: 'ai', tekst: 'Ik maak een potje.', voorstel: { acties: ['Nieuw potje 🍕 Pizza'], notities: [], status: 'gedaan', uitkomst: [] } },
        { rol: 'jij', tekst: 'Top' },
        { rol: 'ai', tekst: 'Zal ik Jumbo ook indelen?', voorstel: { acties: ['3 betalingen naar 🛒'], notities: ['1 kon ik niet vinden.'], status: 'open', uitkomst: [] } },
      ],
      'Ja graag',
    );
    expect(g.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'system', 'assistant', 'user', 'system']);
    expect(g[3].content).toContain('Nieuw potje 🍕 Pizza');
    expect(g[3].content).toContain('uitgevoerd');
    expect(g[6].content).toContain('nog niet bevestigd');
    expect(g[6].content).toContain('1 kon ik niet vinden.');
    expect(g[5].content).toBe('Ja graag');
  });

  it('laat bij een lang gesprek de oudste beurten vallen', () => {
    const lang = Array.from({ length: 30 }, (_, i) => ({ rol: i % 2 ? 'ai' : 'jij', tekst: `${i} ${'x'.repeat(1900)}` }));
    const g = bouwGesprek(lang, 'Nieuw');
    const tekens = g.reduce((s, m) => s + m.content.length, 0);
    expect(tekens).toBeLessThan(17000);
    expect(g[0].role).toBe('user');
    expect(g.at(-2).content.startsWith('29 ')).toBe(true);
  });

  it('stuurt na een wissel van model alleen tekst van voor de wissel terug', () => {
    const inhoud = [
      { type: 'thinking', thinking: '' },
      { type: 'text', text: 'Eerst' },
      { type: 'tool_use', id: 'a', name: 'deel_in', input: {} },
      { type: 'fallback', from: { model: 'x' }, to: { model: 'y' } },
      { type: 'tool_use', id: 'b', name: 'zoek_betalingen', input: {} },
    ];
    const { terug, nieuw } = naFallback(inhoud);
    expect(terug.map((b) => b.type)).toEqual(['text', 'fallback', 'tool_use']);
    expect(nieuw.map((b) => b.id)).toEqual(['b']);
  });
});

describe('een vraag beantwoorden', () => {
  it('zoekt op, stelt een wijziging voor met een oude betaling en houdt de kosten bij', async () => {
    sdk.rondes = [
      {
        model: 'claude-opus-5-5',
        stop_reason: 'tool_use',
        content: [{ type: 'tool_use', id: 'tu1', name: 'zoek_betalingen', input: { zoek: ['domino'], richting: 'uit' } }],
        usage: { input_tokens: 1000, output_tokens: 100, cache_creation_input_tokens: 5000, cache_read_input_tokens: 0 },
      },
      (body) => {
        const resultaat = body.messages.at(-1).content[0].content;
        const code = resultaat.match(/(t\d+) · 2025-03-14/)[1];
        return {
          model: 'claude-opus-5-5',
          stop_reason: 'tool_use',
          content: [
            { type: 'text', text: "Ik zie één keer Domino's, in maart 2025. Ik zet hem bij Boodschappen." },
            { type: 'tool_use', id: 'tu2', name: 'deel_in', input: { transacties: [code], potje: 'p1', onthoud: false } },
          ],
          usage: { input_tokens: 200, output_tokens: 300, cache_creation_input_tokens: 1000, cache_read_input_tokens: 5000 },
        };
      },
    ];
    const regels = await lees(await beantwoordStream(env, 'hh1', 'u1', 'Hoe vaak pizza vorig jaar?', []));

    expect(regels[0]).toEqual({ bezig: 'Even opzoeken in jullie betalingen…' });
    expect(regels.filter((r) => r.t).map((r) => r.t).join('')).toContain("Domino's");
    const voorstel = regels.find((r) => r.voorstel)?.voorstel;
    expect(voorstel.acties).toHaveLength(1);
    expect(voorstel.acties[0]).toMatchObject({ type: 'deel_in', txIds: ['tx-oud'], potId: 'pot-bood' });
    expect(regels.at(-1)).toEqual({ klaar: true });

    // The first request: medium effort, lookups and change tools, the conversation cached.
    const [eerste, tweede] = sdk.verzoeken;
    expect(eerste.output_config).toEqual({ effort: 'medium' });
    expect(eerste.cache_control).toEqual({ type: 'ephemeral' });
    expect(eerste.tools.map((t) => t.name)).toEqual(expect.arrayContaining(['zoek_betalingen', 'maandoverzicht', 'deel_in']));
    // The second carries the call and its result.
    expect(tweede.messages.at(-2).role).toBe('assistant');
    expect(tweede.messages.at(-2).content[0]).toMatchObject({ type: 'tool_use', id: 'tu1', name: 'zoek_betalingen' });
    expect(tweede.messages.at(-1).content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'tu1' });

    // One row for the whole question, both rounds added up.
    const rij = geschreven.find((g) => g.pad === 'budget_ai_gebruik')?.body;
    expect(rij).toMatchObject({
      household_id: 'hh1',
      user_id: 'u1',
      soort: 'vraag',
      model: 'claude-opus-5-5',
      aanroepen: 2,
      input_tokens: 1200,
      cache_write_tokens: 6000,
      cache_read_tokens: 5000,
      output_tokens: 400,
    });
    // 1200 × $4 + 6000 × $5 + 5000 × $0.20 + 400 × $20, per million.
    expect(rij.kosten_usd).toBeCloseTo(0.0438, 6);
  });

  it('begint na het opzoeken een nieuwe alinea', async () => {
    sdk.rondes = [
      {
        model: 'claude-opus-5-5',
        stop_reason: 'tool_use',
        content: [
          { type: 'text', text: 'Even kijken.' },
          { type: 'tool_use', id: 'tu1', name: 'maandoverzicht', input: { vanaf: '2026-10' } },
        ],
        usage: { input_tokens: 10, output_tokens: 10 },
      },
      { model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Oktober was zuiniger.' }], usage: { input_tokens: 10, output_tokens: 10 } },
    ];
    const regels = await lees(await beantwoordStream(env, 'hh1', 'u1', 'Oktober of november?', []));
    expect(regels.filter((r) => r.t).map((r) => r.t).join('')).toBe('Even kijken.\n\nOktober was zuiniger.');
  });

  it('moet na vijf rondes opzoeken antwoord geven', async () => {
    const zoek = (n) => ({
      model: 'claude-opus-5-5',
      stop_reason: 'tool_use',
      content: [{ type: 'tool_use', id: `tu${n}`, name: 'zoek_betalingen', input: { zoek: ['jumbo'] } }],
      usage: { input_tokens: 1, output_tokens: 1 },
    });
    sdk.rondes = [zoek(1), zoek(2), zoek(3), zoek(4), zoek(5), { model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Klaar.' }], usage: {} }];
    const regels = await lees(await beantwoordStream(env, 'hh1', 'u1', 'Jumbo?', []));
    expect(sdk.verzoeken).toHaveLength(6);
    expect(sdk.verzoeken[4].tool_choice).toBeUndefined();
    expect(sdk.verzoeken[5].tool_choice).toEqual({ type: 'none' });
    expect(regels.at(-1)).toEqual({ klaar: true });
  });

  it('meldt een weigering', async () => {
    sdk.rondes = [{ model: 'claude-opus-5-5', stop_reason: 'refusal', content: [], usage: { input_tokens: 5, output_tokens: 0 } }];
    const regels = await lees(await beantwoordStream(env, 'hh1', 'u1', 'Iets', []));
    expect(regels.at(-1)).toEqual({ fout: 'Korda AI kon hier geen antwoord op geven' });
  });
});
