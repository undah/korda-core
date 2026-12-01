/**
 * Korda AI's lookups: read-only questions it may ask the database while it
 * answers, for what the fact sheet doesn't hold (older months, one shop over a
 * whole year, two months side by side).
 *
 * They run on the server straight away and change nothing, so unlike the
 * tools in kordaActies.js there is no card to confirm. They see exactly what
 * the fact sheet sees (budgetFeiten.js decides, through `zicht`), and every
 * payment they show gets a code (t…) from the same series as the list, so the
 * change tools accept it too.
 *
 * Nothing here is a route.
 */
import { TX_VELDEN, alleRijen, euro, maandTerug } from './budgetFeiten.js';

const q = encodeURIComponent;
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const MAAND = /^\d{4}-\d{2}$/;
/** Payments shown one by one; the totals always cover all of them. */
const MAX_REGELS = 120;
const MAX_MAANDEN = 24;

export const ZOEK_TOOLS = [
  {
    name: 'zoek_betalingen',
    description:
      'Zoek betalingen op over de hele geschiedenis, niet alleen de laatste drie maanden. Alleen lezen: dit verandert niets en loopt meteen, zonder bevestiging. ' +
      'Geeft het aantal en het totaal, per maand en per tegenpartij, en de betalingen zelf met codes (t…) die je bij de andere tools kunt gebruiken.',
    input_schema: {
      type: 'object',
      properties: {
        zoek: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Woorden om in tegenpartij en omschrijving te zoeken, zoals ze op een bankafschrift staan ("domino", "thuisbezorgd", "albert heijn"). Een betaling telt mee als één van de woorden erin staat. Leeg: alle betalingen.',
        },
        potjes: { type: 'array', items: { type: 'string' }, description: 'Alleen betalingen in deze potjes (codes zoals p3). Leeg: alle.' },
        richting: { type: 'string', enum: ['uit', 'in', 'beide'], description: 'uit: afschrijvingen, in: bijschrijvingen. Standaard beide.' },
        alleen_niet_ingedeeld: { type: 'boolean', description: 'Alleen betalingen die nog in geen potje staan.' },
        vanaf: { type: 'string', description: 'Vanaf deze datum (JJJJ-MM-DD). Leeg: vanaf het begin.' },
        tot: { type: 'string', description: 'Tot en met deze datum (JJJJ-MM-DD). Leeg: tot vandaag.' },
        min_bedrag: { type: 'number', description: 'Alleen betalingen van minstens dit bedrag in euro.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'maandoverzicht',
    description:
      'Totalen per maand over een periode naar keuze, ook verder terug dan zes maanden: gemarkeerd inkomen, uitgaven per potje en wat nog niet is ingedeeld. ' +
      'Alleen lezen: dit verandert niets en loopt meteen. Handig om maanden of jaren te vergelijken (bijvoorbeeld oktober met oktober vorig jaar). Hooguit 24 maanden per keer.',
    input_schema: {
      type: 'object',
      properties: {
        vanaf: { type: 'string', description: 'Eerste maand (JJJJ-MM).' },
        tot: { type: 'string', description: 'Laatste maand (JJJJ-MM). Leeg: deze maand.' },
        potjes: { type: 'array', items: { type: 'string' }, description: 'Alleen deze potjes (codes zoals p3). Leeg: alle.' },
      },
      required: ['vanaf'],
      additionalProperties: false,
    },
  },
];

export const LEES = new Set(ZOEK_TOOLS.map((t) => t.name));

/** What the person sees while a lookup runs. */
export const BEZIG = {
  zoek_betalingen: 'Even opzoeken in jullie betalingen…',
  maandoverzicht: 'Even de maanden naast elkaar zetten…',
};

/** Search words that are safe inside a database filter: letters, digits and a few signs. */
function termen(v) {
  return (Array.isArray(v) ? v : [])
    .map((s) =>
      String(s ?? '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N} &'.-]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40),
    )
    .filter((s) => s.length >= 2)
    .slice(0, 8);
}

/** Pot codes (p3) to pot ids; codes that don't exist are returned apart. */
function potjesVan(codes, z) {
  const lijst = Array.isArray(codes) ? codes.map((c) => String(c ?? '').trim()).filter(Boolean) : [];
  const ids = new Set();
  const onbekend = [];
  for (const c of lijst) {
    const id = z.alias.get(c);
    if (id) ids.add(id);
    else onbekend.push(c);
  }
  return { ids: lijst.length ? ids : null, onbekend };
}

function potLabel(p, z) {
  const code = z.potAlias.get(p.id);
  return `${code ? `${code} ` : ''}${p.emoji} ${p.name}${p.archived_at ? ' (gearchiveerd)' : ''}`;
}

const keer = (n) => `${n}×`;

async function zoekBetalingen(env, i, z, budget) {
  const zoek = termen(i.zoek);
  const vanaf = DATUM.test(String(i.vanaf ?? '')) ? i.vanaf : null;
  const tot = DATUM.test(String(i.tot ?? '')) ? i.tot : null;
  const richting = i.richting === 'uit' || i.richting === 'in' ? i.richting : 'beide';
  const min = Number(i.min_bedrag) > 0 ? Number(i.min_bedrag) : 0;
  const { ids: potten, onbekend } = potjesVan(i.potjes, z);
  if (onbekend.length) return { fout: `Potje ${onbekend.join(', ')} ken ik niet; gebruik de codes uit de feiten (p1, p2, …).` };

  let pad = `budget_transactions?household_id=eq.${q(z.householdId)}`;
  if (vanaf) pad += `&booked_on=gte.${vanaf}`;
  if (tot) pad += `&booked_on=lte.${tot}`;
  if (richting === 'uit') pad += '&amount=lt.0';
  if (richting === 'in') pad += '&amount=gt.0';
  if (i.alleen_niet_ingedeeld) pad += '&pot_id=is.null&soort=is.null';
  if (zoek.length) {
    const delen = zoek.flatMap((w) => [`counterparty.ilike."*${w}*"`, `description.ilike."*${w}*"`]);
    pad += `&or=${q(`(${delen.join(',')})`)}`;
  }
  pad += `&select=${TX_VELDEN}&order=booked_on.desc,id`;
  const rijen = await alleRijen(env, pad, { budget });

  // In a pot filter, a split payment counts with its part in those pots only.
  const deelIn = (t) => {
    if (!potten) return Number(t.amount);
    if (potten.has(t.pot_id)) return Number(t.amount);
    return (t.splits ?? []).filter((s) => potten.has(s.pot_id)).reduce((s, d) => s + Number(d.amount), 0);
  };
  const treffers = rijen
    .filter(z.zichtbaarTx)
    .filter((t) => !potten || potten.has(t.pot_id) || (t.splits ?? []).some((s) => potten.has(s.pot_id)))
    .filter((t) => !i.alleen_niet_ingedeeld || !(t.splits ?? []).length)
    .filter((t) => Math.abs(Number(t.amount)) >= min);

  const wat = [
    zoek.length ? `met ${zoek.map((w) => `"${w}"`).join(' of ')}` : null,
    potten ? `in ${[...potten].map((id) => potLabel(z.allePots.find((p) => p.id === id), z)).join(', ')}` : null,
    vanaf || tot ? `${vanaf ? `vanaf ${vanaf}` : ''}${vanaf && tot ? ' ' : ''}${tot ? `tot en met ${tot}` : ''}` : null,
  ]
    .filter(Boolean)
    .join(', ');
  if (!treffers.length) {
    return { tekst: `Geen betalingen gevonden${wat ? ` ${wat}` : ''}. Probeer eventueel andere zoekwoorden, zoals de naam die op het bankafschrift staat.` };
  }

  let eraf = 0;
  let erbij = 0;
  const perMaand = new Map();
  const perTp = new Map();
  for (const t of treffers) {
    const b = deelIn(t);
    if (b < 0) eraf -= b;
    else erbij += b;
    const m = t.booked_on.slice(0, 7);
    const pm = perMaand.get(m) ?? { eraf: 0, erbij: 0, n: 0 };
    if (b < 0) pm.eraf -= b;
    else pm.erbij += b;
    pm.n += 1;
    perMaand.set(m, pm);
    const naam = t.counterparty ?? t.description?.slice(0, 40) ?? 'onbekend';
    const pt = perTp.get(naam) ?? { som: 0, n: 0 };
    pt.som += b;
    pt.n += 1;
    perTp.set(naam, pt);
  }
  const bedragen = (x) => [x.eraf ? `${euro(x.eraf)} eraf` : null, x.erbij ? `${euro(x.erbij)} erbij` : null].filter(Boolean).join(', ') || euro(0);
  const maanden = [...perMaand.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  const tps = [...perTp.entries()].sort((a, b) => Math.abs(b[1].som) - Math.abs(a[1].som));

  const regels = [
    `${treffers.length} ${treffers.length === 1 ? 'betaling' : 'betalingen'} gevonden${wat ? ` ${wat}` : ''} (${treffers.at(-1).booked_on} t/m ${treffers[0].booked_on}): ${bedragen({ eraf, erbij })}.`,
    potten && treffers.some((t) => (t.splits ?? []).length) ? 'Bij betalingen die over potjes verdeeld zijn, telt in de totalen alleen het deel in die potjes.' : null,
    `Per maand (nieuwste eerst): ${maanden
      .slice(0, 36)
      .map(([m, x]) => `${m} ${bedragen(x)} (${keer(x.n)})`)
      .join('; ')}${maanden.length > 36 ? '; …' : ''}.`,
    tps.length > 1
      ? `Per tegenpartij (grootste eerst): ${tps
          .slice(0, 10)
          .map(([naam, x]) => `${naam} ${x.som < 0 ? '-' : '+'}${euro(Math.abs(x.som))} (${keer(x.n)})`)
          .join('; ')}${tps.length > 10 ? `; en ${tps.length - 10} andere` : ''}.`
      : null,
    'Betalingen (nieuwste eerst; code · datum · bedrag · tegenpartij (omschrijving) · potje):',
    ...treffers.slice(0, MAX_REGELS).map(z.regelVan),
    treffers.length > MAX_REGELS ? `(nog ${treffers.length - MAX_REGELS} oudere niet één voor één getoond; ze tellen wel mee in de totalen)` : null,
    rijen.afgekapt
      ? `Let op: ik kon in één keer niet verder terug dan ${rijen.at(-1)?.booked_on}; wat daarvoor ligt zit hier niet in. Kies een kortere periode of preciezere zoekwoorden.`
      : null,
  ];
  return { tekst: regels.filter(Boolean).join('\n') };
}

async function maandoverzicht(env, i, z, budget) {
  const nu = z.vandaag.slice(0, 7);
  let tot = MAAND.test(String(i.tot ?? '')) ? i.tot : nu;
  if (tot > nu) tot = nu;
  let vanaf = MAAND.test(String(i.vanaf ?? '')) ? i.vanaf : maandTerug(tot, 5);
  if (vanaf > tot) [vanaf, tot] = [tot, vanaf];
  const maanden = [];
  for (let m = tot; m >= vanaf && maanden.length < MAX_MAANDEN; m = maandTerug(m, 1)) maanden.unshift(m);
  const ingekort = maanden[0] > vanaf;
  const { ids: potten, onbekend } = potjesVan(i.potjes, z);
  if (onbekend.length) return { fout: `Potje ${onbekend.join(', ')} ken ik niet; gebruik de codes uit de feiten (p1, p2, …).` };

  const bereik = `household_id=eq.${q(z.householdId)}&booked_on=gte.${maanden[0]}-01&booked_on=lt.${maandTerug(tot, -1)}-01`;
  const [regels, tx] = await Promise.all([
    alleRijen(env, `budget_tx_lines?${bereik}&select=pot_id,amount,booked_on&order=booked_on.desc,transaction_id,pot_id`, { budget }),
    alleRijen(env, `budget_transactions?${bereik}&select=id,account_id,amount,booked_on,soort,pot_id,splits:budget_tx_splits(pot_id)&order=booked_on.desc,id`, {
      budget,
    }),
  ]);

  const potIn = (id) => z.allePotIds.has(id) && (!potten || potten.has(id));
  const perMaand = new Map(maanden.map((m) => [m, { inkomen: 0, los: 0, pot: new Map() }]));
  for (const l of regels) {
    const m = perMaand.get(l.booked_on.slice(0, 7));
    if (!m || !potIn(l.pot_id)) continue;
    m.pot.set(l.pot_id, (m.pot.get(l.pot_id) ?? 0) - Number(l.amount));
  }
  for (const t of tx) {
    const m = perMaand.get(t.booked_on.slice(0, 7));
    if (!m || !z.zichtbaarTx(t)) continue;
    const bedrag = Number(t.amount);
    if (t.soort === 'inkomen' && bedrag > 0) m.inkomen += bedrag;
    else if (!t.soort && !t.pot_id && !(t.splits ?? []).length && bedrag < 0) m.los -= bedrag;
  }

  const naam = (id) => {
    const p = z.allePots.find((x) => x.id === id);
    return p ? potLabel(p, z) : 'onbekend potje';
  };
  const totaalPot = new Map();
  let totaalInkomen = 0;
  let totaalUit = 0;
  const regelsUit = [];
  for (const m of maanden) {
    const x = perMaand.get(m);
    const potjes = [...x.pot.entries()].filter(([, v]) => Math.abs(v) >= 0.005).sort((a, b) => b[1] - a[1]);
    const uit = potjes.reduce((s, [, v]) => s + v, 0);
    totaalInkomen += x.inkomen;
    totaalUit += uit;
    for (const [id, v] of potjes) totaalPot.set(id, (totaalPot.get(id) ?? 0) + v);
    const deel = m === nu ? ' (tot nu toe)' : z.oudsteData > `${m}-01` ? (z.oudsteData.slice(0, 7) > m ? ' (geen gegevens)' : ' (onvolledig)') : '';
    const lijst = potjes.slice(0, 8).map(([id, v]) => `${naam(id)} ${euro(v)}`);
    if (potjes.length > 8) lijst.push(`${potjes.length - 8} andere ${euro(potjes.slice(8).reduce((s, [, v]) => s + v, 0))}`);
    regelsUit.push(
      `${m}${deel}: ${potten ? '' : `inkomen ${euro(x.inkomen)} · `}uitgegeven ${euro(uit)}${lijst.length ? ` (${lijst.join('; ')})` : ''}${
        !potten && x.los ? ` · nog niet ingedeeld ${euro(x.los)} eraf` : ''
      }`,
    );
  }
  const perPot = [...totaalPot.entries()].sort((a, b) => b[1] - a[1]);
  return {
    tekst: [
      `Per maand${potten ? ` voor ${[...potten].map(naam).join(', ')}` : ''} (inkomen = gemarkeerd inkomen; uitgegeven = in potjes):`,
      ...regelsUit,
      maanden.length > 1
        ? `Samen over ${maanden.length} maanden: ${potten ? '' : `inkomen ${euro(totaalInkomen)}, `}uitgegeven ${euro(totaalUit)}${
            perPot.length > 1 ? `; per potje: ${perPot.map(([id, v]) => `${naam(id)} ${euro(v)}`).join('; ')}` : ''
          }.`
        : null,
      ingekort ? `Let op: alleen de laatste ${MAX_MAANDEN} maanden (vanaf ${maanden[0]}); vraag eerdere maanden apart op.` : null,
      regels.afgekapt || tx.afgekapt ? 'Let op: niet alles kon in één keer worden opgehaald; de oudste maanden zijn mogelijk onvolledig. Kies een kortere periode.' : null,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

/**
 * Run one lookup. Returns { tekst } for the model, or { fout } when it
 * couldn't (said back to the model as an error, so it can try otherwise).
 * `budget` is shared by all lookups of one question: { paginas }.
 */
export async function voerZoekUit(env, call, z, budget) {
  try {
    if (call.name === 'zoek_betalingen') return await zoekBetalingen(env, call.input ?? {}, z, budget);
    if (call.name === 'maandoverzicht') return await maandoverzicht(env, call.input ?? {}, z, budget);
    return { fout: `Onbekende opzoeking ${call.name}.` };
  } catch (e) {
    return { fout: `Opzoeken lukte niet: ${String(e?.message ?? e).slice(0, 200)}` };
  }
}
