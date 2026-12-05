// @vitest-environment node
// The debt notifications, with the database and Web Push replaced by fakes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nep = vi.hoisted(() => ({ data: {}, verstuurd: [] }));

vi.mock('./budgetBank.js', () => ({
  db: vi.fn(async (_env, pad, init = {}) => {
    if (init.method === 'POST' || init.method === 'DELETE') return null;
    const tabel = pad.split('?')[0];
    if (tabel === 'budget_transactions') return pad.includes('amount=lt.0') ? nep.data.schuldTx : [];
    if (tabel === 'budget_members') return pad.includes('user_id=in') ? [{ household_id: 'hh1', user_id: 'u1' }] : [{ user_id: 'u1' }];
    return nep.data[tabel] ?? [];
  }),
}));
vi.mock('./webpush.js', () => ({
  stuurPush: vi.fn(async (_env, _abo, bericht) => {
    nep.verstuurd.push(bericht);
    return 'ok';
  }),
}));
vi.mock('./kordaAI.js', () => ({ maakInzichten: vi.fn(async () => null) }));

const { meldingen } = await import('./budgetMeldingen.js');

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
const env = { VAPID_PRIVATE_KEY: 'x' };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // Thursday 3 December 2026, 19:00 in the Netherlands: evening.
  vi.setSystemTime(new Date('2026-12-03T18:00:00Z'));
  nep.verstuurd = [];
  nep.data = {
    budget_push_abonnementen: [{ id: 'abo1', user_id: 'u1', endpoint: 'https://push.test', p256dh: 'p', auth: 'a' }],
    budget_households: [{ created_at: '2026-12-01T00:00:00Z' }],
    budget_debts: [
      schuld({ id: 'bel', name: 'Belastingdienst', counterparty: 'belastingdienst', original_amount: '2000', balance: '1300', monthly_payment: '100', day_of_month: 1 }),
      schuld({ id: 'tel', name: 'Telefoon', counterparty: 'odido', original_amount: '720', balance: '405', monthly_payment: '45', day_of_month: 4 }),
      schuld({ id: 'len', name: 'Lening', counterparty: 'lender bv', original_amount: '6000', balance: '240', monthly_payment: '240', day_of_month: 2 }),
    ],
    schuldTx: [{ id: 'tx1', booked_on: '2026-12-02', amount: '-240', counterparty: 'Lender BV' }],
  };
});
afterEach(() => vi.useRealTimers());

describe('meldingen over schulden', () => {
  it('twee dagen te laat, morgen aan de beurt, en afgelost', async () => {
    await meldingen(env);
    expect(nep.verstuurd.map((b) => b.title.replace(/ /g, ' '))).toEqual([
      'Belastingdienst is 2 dagen te laat',
      '🎉 Lening is afgelost!',
      'Morgen: termijn Telefoon (€ 45,00)',
    ]);
    expect(nep.verstuurd.every((b) => b.url === '/budget/schulden')).toBe(true);
  });

  it('één dag is nog niet te laat, en een schuld die ook een vaste last is krijgt geen tweede herinnering', async () => {
    vi.setSystemTime(new Date('2026-12-02T18:00:00Z'));
    nep.data.budget_recurring = [{ id: 'r1', name: 'Odido', counterparty: 'odido', amount: '45', cadence: 'maand', day_of_month: 3, scope: 'shared', owner_id: null }];
    nep.data.budget_debts = nep.data.budget_debts.map((d) => (d.id === 'tel' ? { ...d, day_of_month: 3 } : d));
    nep.data.schuldTx = [];
    await meldingen(env);
    const titels = nep.verstuurd.map((b) => b.title);
    expect(titels.some((t) => t.includes('te laat'))).toBe(false);
    expect(titels.some((t) => t.includes('termijn Telefoon'))).toBe(false);
    // The fixed cost's own reminder still comes.
    expect(titels.some((t) => t.startsWith('Morgen: Odido'))).toBe(true);
  });

  it('herinnert pas aan de eerste termijn, niet aan een maand ervoor', async () => {
    // 31 December, evening: tomorrow is the 1st.
    vi.setSystemTime(new Date('2026-12-31T18:00:00Z'));
    nep.data.schuldTx = [];
    const titels = async (start) => {
      nep.verstuurd = [];
      nep.data.budget_debts = [
        schuld({ id: 'bel', name: 'Belastingdienst', counterparty: 'belastingdienst', original_amount: '2000', balance: '1300', monthly_payment: '100', day_of_month: 1, first_due_on: start }),
      ];
      await meldingen(env);
      return nep.verstuurd.map((m) => m.title.replace(/ /g, ' '));
    };
    expect(await titels('2027-02-01')).toEqual([]);
    expect(await titels('2027-01-01')).toEqual(['Morgen: termijn Belastingdienst (€ 100,00)']);
  });

  it('niets zolang budget_schulden.sql nog niet gedraaid is', async () => {
    nep.data.budget_debts = undefined;
    await meldingen(env);
    expect(nep.verstuurd).toHaveLength(0);
  });
});
