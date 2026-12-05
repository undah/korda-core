/**
 * The facts Korda AI may talk about, computed here, not by the model.
 *
 * Korda AI (functions/_shared/kordaAI.js) only puts these into words, so every
 * number it says comes from this file, or from a lookup (kordaZoek.js) that
 * sees exactly what this file sees. Two scopes:
 * - household (userId null): shared pots and shared accounts only, so an
 *   insight both partners see never reveals someone's private side;
 * - one person (userId): adds that person's own pots and accounts, for the
 *   questions they ask (only they see the answer).
 *
 * Nothing here is a route.
 */
import { db } from './budgetBank.js';
import { potStatus } from '../../src/features/budget/lib/budget.ts';
import {
  bufferMaanden,
  dubbeleAfschrijvingen,
  gereserveerdVoor,
  inkomenPerMaand,
  komtEraan,
  vasteLastenDezeMaand,
  veiligeRuimte,
} from '../../src/features/budget/lib/inzicht.ts';
import { aflosPlan, nodigVanaf, schuldStanden, soortTitel } from '../../src/features/budget/lib/schulden.ts';

const q = encodeURIComponent;
export const euro = (n) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(n);
const maandSleutel = (iso) => iso.slice(0, 7);

/** The columns of a payment that Korda AI works with (split parts with their amounts). */
export const TX_VELDEN = 'id,account_id,amount,counterparty,description,booked_on,soort,pot_id,splits:budget_tx_splits(pot_id,amount)';

export function vandaagNL() {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return d; // YYYY-MM-DD
}

/** The month n months before (negative: after) the month of `iso` (YYYY-MM or YYYY-MM-DD), as YYYY-MM. */
export function maandTerug(iso, n) {
  const [j, m] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(j, m - 1 - n, 1));
  return d.toISOString().slice(0, 7);
}

/**
 * Every row of a query, a page of 1000 at a time: Supabase hands out at most
 * 1000 per request, so one plain request quietly drops the rest. The query
 * must have a stable order. Stops at `max` rows, or when `budget.paginas`
 * runs out (each page is an outgoing request, and one call may only make so
 * many); the rows then carry `afgekapt: true`.
 */
export async function alleRijen(env, pad, { max = 20000, budget = null } = {}) {
  const rijen = [];
  for (let vanaf = 0; vanaf < max; vanaf += 1000) {
    if (budget) {
      if (budget.paginas <= 0) {
        rijen.afgekapt = true;
        return rijen;
      }
      budget.paginas -= 1;
    }
    const pagina = (await db(env, `${pad}&limit=1000&offset=${vanaf}`)) ?? [];
    rijen.push(...pagina);
    if (pagina.length < 1000) return rijen;
  }
  rijen.afgekapt = true;
  return rijen;
}

/** Day of the month the biggest income usually lands, from the months given; null when it's all over the place. */
function betaaldag(txs) {
  const grootste = new Map();
  for (const t of txs) {
    if (t.soort !== 'inkomen' || t.amount <= 0) continue;
    const m = maandSleutel(t.booked_on);
    if (!grootste.has(m) || t.amount > grootste.get(m).amount) grootste.set(m, t);
  }
  const dagen = [...grootste.values()].map((t) => Number(t.booked_on.slice(8, 10))).sort((a, b) => a - b);
  if (dagen.length < 2 || dagen[dagen.length - 1] - dagen[0] > 7) return null;
  return { dag: dagen[Math.floor(dagen.length / 2)], perMaand: grootste };
}

const schuldGetallen = (d) => ({
  ...d,
  original_amount: Number(d.original_amount),
  balance: Number(d.balance),
  monthly_payment: Number(d.monthly_payment),
  interest_rate: Number(d.interest_rate),
});

const maandTekst = (m) =>
  new Intl.DateTimeFormat('nl-NL', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(m.year, m.month - 1, 15)));

/** The debt lines of the fact sheet: one per debt (code s1..), the totals, and the payoff dates. */
export function schuldenTekst(standen, afgelost, nu) {
  if (!standen.length && !afgelost.length) return [];
  const plan = aflosPlan(standen, 0, nu);
  const deze = (s) => {
    switch (s.status) {
      case 'afgelost':
        return 'helemaal afgelost';
      case 'betaald':
        return 'termijn betaald';
      case 'deels':
        return `deels betaald, nog ${euro(s.nogTeBetalen)} te gaan`;
      case 'later':
        return `nog niets: de eerste termijn is op ${s.start} (over ${s.dagen} ${s.dagen === 1 ? 'dag' : 'dagen'})`;
      case 'te_laat':
        return `${s.dagen === 1 ? '1 dag' : `${s.dagen} dagen`} te laat, nog ${euro(s.nogTeBetalen)} te betalen (stond op de ${s.vervaldag}e)`;
      default:
        return `nog te betalen: ${euro(s.nogTeBetalen)} ${s.dagen === 0 ? 'vandaag' : s.dagen === 1 ? 'morgen' : `over ${s.dagen} dagen`} (de ${s.vervaldag}e)`;
    }
  };
  const regels = standen.map((s, i) => {
    const d = s.schuld;
    const klaar = plan.klaar[d.id];
    return [
      `s${i + 1} ${d.name} (${soortTitel(d.soort).toLowerCase()}${d.scope === 'shared' ? '' : ', persoonlijk'})`,
      `nog ${euro(s.rest)} open van ${euro(d.original_amount)} (${Math.round(s.afgelost * 100)}% afgelost)`,
      `${euro(d.monthly_payment)} per maand rond de ${d.day_of_month}e`,
      d.interest_rate > 0 ? `${String(d.interest_rate).replace('.', ',')}% rente per jaar` : 'geen rente',
      `deze maand: ${deze(s)}`,
      s.status === 'afgelost' ? null : klaar ? `klaar in ${maandTekst(klaar)}` : 'de termijn dekt de rente niet: zo komt hij nooit af',
    ]
      .filter(Boolean)
      .join(' · ');
  });
  const open = standen.filter((s) => s.status !== 'afgelost');
  const uit = [];
  if (standen.length) {
    uit.push('Schulden (uit Meer → Schulden; betalingen aan de schuldeiser herken ik zelf in de transacties):', ...regels);
  }
  if (open.length) {
    const rest = open.reduce((a, s) => a + s.rest, 0);
    const termijnen = open.reduce((a, s) => a + s.termijn, 0);
    const nog = open.reduce((a, s) => a + s.nogTeBetalen, 0);
    const wanneer = (extra) => {
      const p = extra ? aflosPlan(standen, extra, nu) : plan;
      return p.eind ? maandTekst(p.eind) : 'niet in zicht';
    };
    uit.push(
      `Schulden samen: nog ${euro(rest)} open; deze maand ${euro(termijnen)} aan termijnen, daarvan nog ${euro(nog)} te betalen. ` +
        `Schuldenvrij zoals nu: ${wanneer(0)}. Met elke maand extra aflossen vanaf volgende maand (het extra eerst naar de kleinste schuld, ` +
        `daarna schuift het door): € 50 extra → ${wanneer(50)}; € 100 extra → ${wanneer(100)}; € 200 extra → ${wanneer(200)}.`,
    );
  }
  if (afgelost.length) uit.push(`Afgeloste schulden: ${afgelost.map((d) => `${d.name} (${euro(d.original_amount)})`).join('; ')}.`);
  return uit;
}

/**
 * Returns { tekst, alias, transacties, txAlias, potten, ..., zicht }: tekst is
 * the fact sheet for the model, alias maps short pot codes (p1..) to pot ids,
 * transacties lists every payment of the last three months in view (newest
 * first, each with a code t1..) so a question like "how often did we get
 * pizza" can be answered from the payments themselves, txAlias maps those
 * codes back to the payments, and potten are the pots in view (for checking
 * what Korda AI proposes). `zicht` is what the lookups need to see the same
 * things and hand out codes from the same series.
 */
export async function verzamelFeiten(env, householdId, userId = null) {
  const vandaag = vandaagNL();
  const dezeMaand = maandSleutel(vandaag);
  const vanaf = `${maandTerug(vandaag, 3)}-01`;
  const vanafTrend = `${maandTerug(vandaag, 6)}-01`;
  const hh = `household_id=eq.${q(householdId)}`;

  const [huishouden, potjes, regels, tx, oudste, rekeningen, lasten, doelen, stortingen, wensen, schuldRijen, schuldBetalingen] = await Promise.all([
    db(env, `budget_households?id=eq.${q(householdId)}&select=savings_balance,savings_updated_at`).catch(() => null),
    db(env, `budget_pots?${hh}&select=id,name,emoji,monthly_limit,kind,scope,owner_id,groep,archived_at&order=sort_order`),
    alleRijen(env, `budget_tx_lines?${hh}&booked_on=gte.${vanafTrend}&select=pot_id,amount,booked_on&order=booked_on.desc,transaction_id,pot_id`),
    alleRijen(env, `budget_transactions?${hh}&booked_on=gte.${vanafTrend}&select=${TX_VELDEN}&order=booked_on.desc,id`),
    db(env, `budget_transactions?${hh}&select=booked_on&order=booked_on.asc&limit=1`),
    db(env, `budget_accounts?${hh}&select=id,owner_id,visibility`),
    db(
      env,
      `budget_recurring?${hh}&select=name,counterparty,amount,previous_amount,price_changed_at,cadence,day_of_month,month_of_year,pot_id,scope,owner_id,is_subscription`,
    ),
    db(env, `budget_goals?${hh}&archived_at=is.null&select=id,name,emoji,target,deadline,scope,owner_id`),
    db(env, `budget_goal_entries?${hh}&select=goal_id,amount`),
    db(env, `budget_wishes?${hh}&status=eq.wachten&select=name,price,wait_until,scope,owner_id&order=created_at`).catch(() => null),
    // Before budget_schulden.sql has run there are no debts.
    db(env, `budget_debts?${hh}&select=*&order=created_at`).catch(() => null),
    db(env, `budget_debt_payments?${hh}&select=*`).catch(() => null),
  ]);

  const zichtbaar = (x) => x.scope === 'shared' || (!!userId && x.owner_id === userId);
  // Archived pots still name and show their history; only active ones get a code to change.
  const allePots = (potjes ?? []).filter(zichtbaar);
  const pots = allePots.filter((p) => !p.archived_at);
  const potIds = new Set(pots.map((p) => p.id));
  const allePotIds = new Set(allePots.map((p) => p.id));
  const rek = new Map((rekeningen ?? []).map((r) => [r.id, r]));
  const eigenRekening = (t) => {
    const r = rek.get(t.account_id);
    return !!r && (r.visibility === 'shared' || (!!userId && r.owner_id === userId));
  };
  // A payment is in view when its account is shared (or yours), or it sits in a pot in view.
  const zichtbaarTx = (t) => eigenRekening(t) || allePotIds.has(t.pot_id) || (t.splits ?? []).some((s) => allePotIds.has(s.pot_id));
  const normaal = (t) => ({ ...t, amount: Number(t.amount), splits: [] });
  const txsTrend = tx.filter(zichtbaarTx).map(normaal);
  const txs = txsTrend.filter((t) => t.booked_on >= vanaf);
  const splitIds = new Set(tx.filter((t) => t.splits?.length).map((t) => t.id));
  // Splitting needs the whole payment in view: its account must be shared or yours.
  const splitsbaar = new Set(tx.filter(eigenRekening).map((t) => t.id));

  // Spending per pot per month, from the per-part lines (splits count per part).
  const perPotMaand = new Map();
  for (const l of regels) {
    if (!allePotIds.has(l.pot_id)) continue;
    const k = `${l.pot_id}|${maandSleutel(l.booked_on)}`;
    perPotMaand.set(k, (perPotMaand.get(k) ?? 0) - Number(l.amount));
  }
  const uit = (potId, maand) => perPotMaand.get(`${potId}|${maand}`) ?? 0;
  const vorigeMaanden = [1, 2, 3].map((n) => maandTerug(vandaag, n));
  // A month counts towards an average only when the data covers all of it:
  // an account linked mid-August makes August look cheap otherwise.
  const oudsteData = oudste?.[0]?.booked_on ?? vandaag;
  const volleMaanden = vorigeMaanden.filter((m) => oudsteData <= `${m}-01`);

  const [jaar, maand, dag] = vandaag.split('-').map(Number);
  const dagenInMaand = new Date(Date.UTC(jaar, maand, 0)).getUTCDate();
  const voortgang = dag / dagenInMaand;
  const weekdag = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(jaar, maand - 1, dag)));

  const alias = new Map(pots.map((p, i) => [`p${i + 1}`, p.id]));
  const potAlias = new Map(pots.map((p, i) => [p.id, `p${i + 1}`]));
  const regelsPot = [];
  for (const p of pots) {
    const limiet = Number(p.monthly_limit);
    const nu = uit(p.id, dezeMaand);
    const gem = volleMaanden.length ? volleMaanden.reduce((s, m) => s + uit(p.id, m), 0) / volleMaanden.length : null;
    const status = p.kind === 'vast' ? (nu > limiet ? 'over' : 'ok') : potStatus(nu, limiet);
    const verwacht = p.kind === 'vast' || voortgang < 0.15 ? null : nu / voortgang;
    // Months in a row the pot stayed within its limit (full months only).
    let reeks = 0;
    for (const m of volleMaanden) {
      if (uit(p.id, m) <= limiet && uit(p.id, m) > 0) reeks += 1;
      else break;
    }
    const over = p.kind !== 'vast' && nu < limiet ? `, nog ${euro(limiet - nu)} over` : '';
    regelsPot.push(
      [
        `${potAlias.get(p.id)} ${p.emoji} ${p.name}${p.kind === 'vast' ? ' (vaste lasten)' : ''}${p.scope === 'shared' ? '' : ' (persoonlijk)'}${p.groep ? ` [${p.groep}]` : ''}`,
        `limiet ${euro(limiet)}`,
        `deze maand ${euro(nu)} (${status === 'over' ? 'over de limiet' : status === 'bijna' ? 'bijna op' : 'binnen'}${over})`,
        gem !== null ? `gemiddeld ${euro(gem)} per maand (${volleMaanden.length} mnd)` : 'nog geen eerdere maand',
        verwacht !== null ? `op dit tempo eind van de maand ~${euro(verwacht)}` : null,
        reeks >= 2 ? `${reeks} maanden op rij binnen de limiet` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    );
  }

  const totaalLimiet = pots.reduce((s, p) => s + Number(p.monthly_limit), 0);
  const totaalNu = pots.reduce((s, p) => s + uit(p.id, dezeMaand), 0);
  const inkomen = inkomenPerMaand(txs).perMaand;
  const dezeMaandVanaf = `${dezeMaand}-01`;
  const nogIndelen = txs.filter((t) => !t.pot_id && !t.soort && t.booked_on >= dezeMaandVanaf).length;

  // Debts: where each stands this month, and when they're gone (as now, and with a bit extra).
  const schulden = (schuldRijen ?? []).filter(zichtbaar).map(schuldGetallen);
  const lopend = schulden.filter((d) => !d.archived_at);
  const vandaagDatum = new Date(Date.UTC(jaar, maand - 1, dag, 12));
  let schuldTx = [];
  if (lopend.length) {
    schuldTx = (
      await alleRijen(
        env,
        `budget_transactions?${hh}&booked_on=gte.${nodigVanaf(lopend, vandaagDatum)}&amount=lt.0&select=id,account_id,booked_on,amount,counterparty,pot_id&order=booked_on.desc,id`,
        { max: 10000 },
      )
    )
      .filter(eigenRekening)
      .map((t) => ({ ...t, amount: Number(t.amount) }));
  }
  const schuldStand = schuldStanden(
    lopend,
    schuldTx,
    (schuldBetalingen ?? []).map((b) => ({ ...b, amount: Number(b.amount) })),
    vandaagDatum,
  );
  const schuldAlias = new Map(schuldStand.map((s, i) => [`s${i + 1}`, s.schuld.id]));
  const schuldRegels = schuldenTekst(schuldStand, schulden.filter((d) => d.archived_at), vandaagDatum);

  // What's still free this month, the fixed costs and instalments still to come, and the buffer behind it.
  const lastenInZicht = (lasten ?? []).filter(zichtbaar).map((l) => ({
    ...l,
    amount: Number(l.amount),
    counterparty: l.counterparty ? l.counterparty.trim().toLowerCase() : null,
  }));
  const maandObj = { year: jaar, month: maand };
  const potjesGetal = pots.map((p) => ({ ...p, monthly_limit: Number(p.monthly_limit) }));
  const aankomend = komtEraan(
    vasteLastenDezeMaand(lastenInZicht, txs.filter((t) => t.booked_on >= dezeMaandVanaf), maandObj),
    schuldStand,
  );
  const ruimte = veiligeRuimte(
    potjesGetal,
    Object.fromEntries(pots.map((p) => [p.id, uit(p.id, dezeMaand)])),
    aankomend,
    maandObj,
    new Date(Date.UTC(jaar, maand - 1, dag, 12)),
  );
  const heeftFlexibel = potjesGetal.some((p) => p.kind !== 'vast' && p.monthly_limit > 0);
  const ruimteRegel = heeftFlexibel
    ? `Vrij te besteden: nog ${euro(ruimte.vrij)} in de flexibele potjes${
        ruimte.gereserveerd > 0 ? ` (daar is ${euro(ruimte.gereserveerd)} aan ${gereserveerdVoor(ruimte)} die er nog van afgaan al vanaf)` : ''
      }; nog ${ruimte.dagen} ${ruimte.dagen === 1 ? 'dag' : 'dagen'} inclusief vandaag, dus ongeveer ${euro(ruimte.perDag ?? 0)} per dag.`
    : null;
  const aankomendTotaal = aankomend.reduce((s, a) => s + a.bedrag, 0);
  const metSchuld = aankomend.some((a) => a.soort === 'schuld');
  const aankomendRegel = aankomend.length
    ? `${metSchuld ? 'Vaste lasten en aflossingen' : 'Vaste lasten'} die deze maand nog moeten komen (samen ${euro(aankomendTotaal)}): ${aankomend
        .slice(0, 12)
        .map((a) =>
          a.soort === 'schuld'
            ? `${a.naam} (aflossing schuld) ${euro(a.bedrag)} ${a.teLaat ? `op de ${a.vervaldag}e, te laat` : `rond de ${a.vervaldag}e`}`
            : `${a.naam} ${euro(a.bedrag)} rond de ${a.vervaldag}e`,
        )
        .join('; ')}${aankomend.length > 12 ? `; en ${aankomend.length - 12} meer` : ''}.`
    : null;

  const saldoRij = huishouden?.[0];
  let bufferRegel = null;
  if (saldoRij?.savings_balance != null) {
    const saldo = Number(saldoRij.savings_balance);
    const buffer = bufferMaanden(saldo, potjesGetal, lastenInZicht);
    bufferRegel = `Spaarsaldo (buffer, zelf ingevuld${saldoRij.savings_updated_at ? ` op ${saldoRij.savings_updated_at.slice(0, 10)}` : ''}): ${euro(saldo)}${
      buffer.maanden !== null ? `, genoeg voor ongeveer ${buffer.maanden.toFixed(1).replace('.', ',')} maanden vaste lasten (${euro(buffer.perMaand)} per maand)` : ''
    }.`;
  }

  const loon = betaaldag(txsTrend);
  const loonRegel = loon
    ? `Het grootste inkomen komt meestal rond de ${loon.dag}e binnen; deze maand ${
        loon.perMaand.has(dezeMaand) ? `al binnen op ${loon.perMaand.get(dezeMaand).booked_on}` : 'nog niet binnen'
      }.`
    : null;

  // The last six months side by side, and this one so far.
  const inkomenPer = new Map();
  const losPer = new Map();
  for (const t of txsTrend) {
    const m = maandSleutel(t.booked_on);
    if (t.soort === 'inkomen' && t.amount > 0) inkomenPer.set(m, (inkomenPer.get(m) ?? 0) + t.amount);
    else if (!t.soort && !t.pot_id && !splitIds.has(t.id) && t.amount < 0) losPer.set(m, (losPer.get(m) ?? 0) - t.amount);
  }
  const uitPer = new Map();
  for (const [k, v] of perPotMaand) {
    const m = k.split('|')[1];
    uitPer.set(m, (uitPer.get(m) ?? 0) + v);
  }
  const trend = [6, 5, 4, 3, 2, 1, 0]
    .map((n) => maandTerug(vandaag, n))
    .filter((m) => maandSleutel(oudsteData) <= m)
    .map((m) => {
      const deel = m === dezeMaand ? ' (tot nu toe)' : oudsteData > `${m}-01` ? ` (onvolledig: gegevens vanaf ${oudsteData})` : '';
      const los = losPer.get(m) ?? 0;
      return `${m}${deel}: inkomen ${euro(inkomenPer.get(m) ?? 0)}, uitgegeven in potjes ${euro(uitPer.get(m) ?? 0)}${los ? `, nog niet ingedeeld ${euro(los)} eraf` : ''}`;
    });

  const groot = txs
    .filter((t) => t.amount < 0 && !t.soort && t.booked_on >= dezeMaandVanaf)
    .sort((a, b) => a.amount - b.amount)
    .slice(0, 3)
    .map((t) => `${t.counterparty ?? t.description ?? 'onbekend'} ${euro(-t.amount)} (${t.booked_on})`);

  const dubbel = dubbeleAfschrijvingen(txs.filter((t) => t.booked_on >= maandTerug(vandaag, 1))).map(
    (d) => `${d.a.counterparty ?? d.a.description}: 2 × ${euro(-d.a.amount)} (${d.a.booked_on} en ${d.b.booked_on})`,
  );

  const sinds60 = new Date(Date.now() - 60 * 86400000).toISOString();
  const prijzen = lastenInZicht
    .filter((l) => l.previous_amount && l.price_changed_at >= sinds60)
    .map((l) => `${l.name}: van ${euro(Number(l.previous_amount))} naar ${euro(l.amount)} per ${l.cadence}`);
  const abonnementen = lastenInZicht.filter((l) => l.is_subscription);

  const gespaard = new Map();
  for (const e of stortingen ?? []) gespaard.set(e.goal_id, (gespaard.get(e.goal_id) ?? 0) + Number(e.amount));
  const doelenInZicht = (doelen ?? []).filter(zichtbaar);
  const doelAlias = new Map(doelenInZicht.map((d, i) => [`g${i + 1}`, d.id]));
  const doelRegels = doelenInZicht.map(
    (d, i) =>
      `g${i + 1} ${d.emoji} ${d.name}: ${euro(gespaard.get(d.id) ?? 0)} gespaard van ${euro(Number(d.target))}${d.deadline ? `, uiterlijk ${d.deadline}` : ''}${d.scope === 'shared' ? '' : ' (persoonlijk)'}`,
  );

  const nu = Date.now();
  const wensRegels = (wensen ?? [])
    .filter(zichtbaar)
    .slice(0, 10)
    .map(
      (w) =>
        `${w.name}${w.price != null ? ` ${euro(Number(w.price))}` : ''} (${
          new Date(w.wait_until).getTime() > nu ? `bedenktijd tot ${w.wait_until.slice(0, 10)}` : 'bedenktijd voorbij'
        }${w.scope === 'shared' ? '' : ', persoonlijk'})`,
    );



  const tekst = [
    `Vandaag: ${weekdag} ${vandaag} (dag ${dag} van ${dagenInMaand}, ${Math.round(voortgang * 100)}% van de maand).`,
    `Potjes${userId ? '' : ' (alleen gedeelde)'}:`,
    ...regelsPot,
    `Totaal: budget ${euro(totaalLimiet)}, deze maand uitgegeven ${euro(totaalNu)}.`,
    ruimteRegel,
    aankomendRegel,
    inkomen > 0 ? `Inkomen: gemiddeld ${euro(inkomen)} per maand (gemarkeerd inkomen${userId ? '' : ' op gedeelde rekeningen'}).` : 'Inkomen: nog niet gemarkeerd.',
    loonRegel,
    bufferRegel,
    trend.length ? `Per maand (inkomen = gemarkeerd inkomen):\n${trend.join('\n')}` : null,
    groot.length ? `Grootste uitgaven deze maand: ${groot.join('; ')}.` : null,
    dubbel.length ? `Mogelijk dubbel afgeschreven: ${dubbel.join('; ')}.` : null,
    prijzen.length ? `Prijsverhogingen (laatste 60 dagen): ${prijzen.join('; ')}.` : null,
    abonnementen.length ? `Abonnementen: ${abonnementen.map((a) => `${a.name} ${euro(a.amount)}/${a.cadence}`).join('; ')}.` : null,
    doelRegels.length ? `Spaardoelen: ${doelRegels.join('; ')}.` : null,
    wensRegels.length ? `Wensenlijst: ${wensRegels.join('; ')}.` : null,
    ...schuldRegels,
    nogIndelen ? `Nog niet ingedeeld deze maand: ${nogIndelen} betalingen.` : null,
  ]
    .filter(Boolean)
    .join('\n');

  // Every payment in view, one line each. Pot names only for pots in view; a
  // split payment says so (its parts are in the pot totals above).
  const potNaam = new Map(allePots.map((p) => [p.id, p.archived_at ? `${p.name} (gearchiveerd)` : p.name]));
  const lijst = [...txs].sort((a, b) => b.booked_on.localeCompare(a.booked_on)).slice(0, 1000);
  const txAlias = new Map(lijst.map((t, i) => [`t${i + 1}`, t]));
  const txCode = new Map(lijst.map((t, i) => [t.id, `t${i + 1}`]));

  /**
   * The code for a payment: the one it has in the list, or a new one when a
   * lookup turns up an older payment, so the change tools accept it too.
   * `t` as it comes from the database (with its split parts).
   */
  function codeVoor(t) {
    const bekend = txCode.get(t.id);
    if (bekend) return bekend;
    const code = `t${txCode.size + 1}`;
    txCode.set(t.id, code);
    txAlias.set(code, normaal(t));
    if (t.splits?.length) splitIds.add(t.id);
    if (eigenRekening(t)) splitsbaar.add(t.id);
    return code;
  }

  /** One line for a payment: code · date · amount · counterparty (description) · where it sits. */
  function regelVan(t) {
    const code = codeVoor(t);
    const bedrag = Number(t.amount);
    const waar =
      t.soort === 'inkomen'
        ? 'inkomen'
        : t.soort === 'overboeking'
          ? 'overboeking'
          : splitIds.has(t.id)
            ? 'verdeeld over potjes'
            : (potNaam.get(t.pot_id) ?? 'nog niet ingedeeld');
    const naam = t.counterparty ?? (t.description ? t.description.slice(0, 60) : 'onbekend');
    const extra = t.counterparty && t.description && t.description !== t.counterparty ? ` (${t.description.slice(0, 50)})` : '';
    return `${code} · ${t.booked_on} · ${bedrag < 0 ? '-' : '+'}${euro(Math.abs(bedrag))} · ${naam}${extra} · ${waar}`;
  }

  const transacties = lijst.map(regelVan).join('\n');

  /**
   * Every sorted payment (in a pot, split, or marked income/transfer) this
   * person may take back out, over all history, not just the last three
   * months. Optional: only these pots, only between these dates.
   */
  async function zoekIngedeeld({ potten: alleen = null, vanaf: van = null, tot = null } = {}) {
    const rijen = await alleRijen(
      env,
      `budget_transactions?${hh}` +
        (van ? `&booked_on=gte.${van}` : '') +
        (tot ? `&booked_on=lte.${tot}` : '') +
        `&select=id,account_id,amount,counterparty,description,booked_on,soort,pot_id,splits:budget_tx_splits(pot_id)` +
        `&order=booked_on.desc,id`,
    );
    return rijen
      .map((t) => ({ ...t, amount: Number(t.amount), gesplitst: (t.splits ?? []).length > 0 }))
      .filter((t) => t.pot_id || t.soort || t.gesplitst)
      .filter(zichtbaarTx)
      // Same as one by one: a pot you can't see, or a split on an account you don't fully see, stays.
      .filter((t) => (t.pot_id ? potIds.has(t.pot_id) : true) && (t.gesplitst ? eigenRekening(t) : true))
      .filter((t) => !alleen || alleen.has(t.pot_id) || (t.splits ?? []).some((s) => alleen.has(s.pot_id)));
  }

  return {
    tekst,
    alias,
    transacties,
    txAlias,
    potten: pots,
    splitIds,
    splitsbaar,
    doelAlias,
    doelen: doelenInZicht,
    schuldAlias,
    schulden: schuldStand,
    gespaard,
    zoekIngedeeld,
    zicht: { householdId, userId, allePots, allePotIds, alias, potAlias, zichtbaarTx, regelVan, oudsteData, vandaag },
  };
}
