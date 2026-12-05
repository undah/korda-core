// src/pages/budget/pc/BudgetTransactiesPC.tsx — the month's payments as a table on a PC: filter,
// search, select a range and sort it in one go, or go through them with the keyboard while the
// detail panel on the right shows my suggestion and what that counterparty usually costs.
import { useEffect, useMemo, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useOutletContext, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeftRight, Download, Inbox, Plus, Search, Sparkles, Split, Wallet, X } from "lucide-react";
import { useBedragen } from "@/features/budget/components/Bedrag";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { TxPaneel } from "@/features/budget/components/pc/TxPaneel";
import { UitgaveSheet } from "@/features/budget/components/UitgaveSheet";
import { Kaart, MaandKiezer, foutTekst } from "@/features/budget/components/ui";
import { usePotjes } from "@/features/budget/hooks/useBudget";
import {
  normaliseerTegenpartij,
  useOnthoudRegel,
  useRegels,
  useRekeningen,
  useTransacties,
  useZetPotje,
  useZetSoort,
} from "@/features/budget/hooks/useBudgetData";
import { huidigeMaand, maandNaam, parseBedrag } from "@/features/budget/lib/budget";
import { voorstelVoor, type Voorstel } from "@/features/budget/lib/inzicht";
import {
  GEZAMENLIJK,
  LEEG_FILTER,
  filterTransacties,
  isOpen,
  leesMaand,
  maandParam,
  naarCsv,
  perMaandBij,
  reeks,
  samenvatting,
  type TxFilter,
} from "@/features/budget/lib/transacties";
import type { BudgetMonth, BudgetPot, TxMetDelen } from "@/features/budget/types";

const korteDag = (iso: string) =>
  new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short" }).format(new Date(iso)).replace(".", "");

export default function BudgetTransactiesPC() {
  const { huishouden } = useOutletContext<BudgetOutletContext>();
  const hhId = huishouden.household.id;
  const { euro } = useBedragen();
  const [params, setParams] = useSearchParams();
  const [maand, setMaand] = useState<BudgetMonth>(() => leesMaand(params.get("maand")) ?? huidigeMaand());
  const [filter, setFilter] = useState<TxFilter>(LEEG_FILTER);
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [gekozen, setGekozen] = useState<Set<string>>(() => new Set());
  const [anker, setAnker] = useState<string | null>(null);
  const [actief, setActief] = useState<string | null>(() => params.get("tx"));
  const [splitsVoor, setSplitsVoor] = useState<string | null>(null);
  const [toevoegen, setToevoegen] = useState(false);
  const [bulkBezig, setBulkBezig] = useState(false);

  const { data: transacties = [], isLoading } = useTransacties(hhId, maand);
  // Six months up to this one, for "bij deze tegenpartij"; only once a row is open.
  const { data: halfJaar = [] } = useTransacties(actief ? hhId : undefined, maand, 6);
  const { data: potjes = [] } = usePotjes(hhId);
  const { data: regels = [] } = useRegels(hhId);
  const { data: rekeningen = [] } = useRekeningen(hhId);
  const zetPotje = useZetPotje();
  const zetSoort = useZetSoort();
  const onthoudRegel = useOnthoudRegel();

  // A link from the search (?maand=2026-11&tx=…) opens that month with the row open.
  useEffect(() => {
    const m = leesMaand(params.get("maand"));
    const tx = params.get("tx");
    if (!m && !tx) return;
    if (m) setMaand(m);
    if (tx) {
      setActief(tx);
      setFilter(LEEG_FILTER);
      setMin("");
      setMax("");
    }
    setGekozen(new Set());
    setParams({}, { replace: true });
  }, [params, setParams]);

  const zichtbaar = useMemo(() => new Set(potjes.map((p) => p.id)), [potjes]);
  const potVan = (id: string | null) => potjes.find((p) => p.id === id);
  const voorstelVan = (t: TxMetDelen): Voorstel | null => (isOpen(t) ? voorstelVoor(t, regels, zichtbaar) : null);

  const volFilter = useMemo<TxFilter>(
    () => ({ ...filter, min: min.trim() ? parseBedrag(min) : null, max: max.trim() ? parseBedrag(max) : null }),
    [filter, min, max],
  );
  const rijen = useMemo(() => filterTransacties(transacties, volFilter), [transacties, volFilter]);
  const ids = useMemo(() => rijen.map((t) => t.id), [rijen]);
  const som = useMemo(() => samenvatting(rijen), [rijen]);
  const maandSom = useMemo(() => samenvatting(transacties), [transacties]);
  const selectie = useMemo(() => transacties.filter((t) => gekozen.has(t.id)), [transacties, gekozen]);
  const selectieTotaal = selectie.reduce((s, t) => s + t.amount, 0);
  const filterAan =
    filter.teSorteren || filter.alleenUitgaven || !!filter.potId || !!filter.accountId || !!filter.persoon || !!min || !!max;

  const open = actief ? (transacties.find((t) => t.id === actief) ?? null) : null;
  const openVoorstel = open ? voorstelVan(open) : null;
  const bij = useMemo(
    () => (open?.counterparty && open.amount < 0 && !open.soort ? perMaandBij(halfJaar, open.counterparty, maand) : []),
    [open, halfJaar, maand],
  );
  const eerderInPot = useMemo(() => {
    if (!open?.counterparty || !openVoorstel?.potId) return 0;
    const naam = normaliseerTegenpartij(open.counterparty);
    return halfJaar.filter(
      (t) => t.id !== open.id && t.pot_id === openVoorstel.potId && normaliseerTegenpartij(t.counterparty) === naam,
    ).length;
  }, [open, openVoorstel, halfJaar]);

  const kiesMaand = (m: BudgetMonth) => {
    setMaand(m);
    setGekozen(new Set());
    setActief(null);
  };

  /** The row after this one, so sorting with the keyboard flows on. */
  const volgende = (id: string) => {
    const i = ids.indexOf(id);
    return ids[i + 1] ?? ids[i - 1] ?? null;
  };

  const zetIn = async (t: TxMetDelen, pot: BudgetPot) => {
    try {
      await zetPotje.mutateAsync({ txId: t.id, potId: pot.id, wisSoort: !!t.soort });
      toast.success(`${pot.emoji} ${pot.name} ✓`);
    } catch (err) {
      toast.error(foutTekst(err));
    }
  };

  /** Confirm my suggestion, as the phone's check button does. */
  const bevestig = async (t: TxMetDelen, vs: Voorstel, onthoud = true) => {
    try {
      let eerdere = 0;
      if (vs.potId) {
        await zetPotje.mutateAsync({ txId: t.id, potId: vs.potId });
        if (onthoud && t.counterparty)
          eerdere = await onthoudRegel.mutateAsync({ householdId: hhId, tegenpartij: t.counterparty, potId: vs.potId });
        toast.success(`${potVan(vs.potId)?.name ?? "Potje"} ✓${eerdere ? `, plus ${eerdere} eerdere` : ""}`);
      } else if (vs.soort) {
        await zetSoort.mutateAsync({ txId: t.id, soort: vs.soort });
        if (onthoud && t.counterparty)
          eerdere = await onthoudRegel.mutateAsync({ householdId: hhId, tegenpartij: t.counterparty, soort: vs.soort });
        toast.success(`${vs.soort === "inkomen" ? "Inkomen" : "Overboeking"} ✓${eerdere ? `, plus ${eerdere} eerdere` : ""}`);
      }
    } catch (err) {
      toast.error(foutTekst(err));
    }
  };

  // Keyboard: J/K move, 1–9 pick a pot, Enter confirms my suggestion, Esc closes the panel.
  // Re-bound every render so it always sees the current rows.
  useEffect(() => {
    const opToets = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || toevoegen) return;
      const doel = e.target as HTMLElement | null;
      if (doel?.closest("textarea, select, [contenteditable='true'], [role='dialog']")) return;
      if (doel instanceof HTMLInputElement && doel.type !== "checkbox") return;
      const k = e.key.toLowerCase();
      if (k === "j" || k === "k") {
        if (!ids.length) return;
        e.preventDefault();
        const i = actief ? ids.indexOf(actief) : -1;
        const nieuw = k === "j" ? ids[Math.min(i + 1, ids.length - 1)] : ids[Math.max(i - 1, 0)];
        setActief(nieuw);
        setSplitsVoor(null);
      } else if (e.key === "Escape" && actief) {
        setActief(null);
      } else if (/^[1-9]$/.test(e.key) && open) {
        const pot = potjes[Number(e.key) - 1];
        if (!pot) return;
        e.preventDefault();
        setActief(volgende(open.id));
        void zetIn(open, pot);
      } else if (e.key === "Enter" && open && openVoorstel && !(doel instanceof HTMLButtonElement || doel instanceof HTMLAnchorElement)) {
        e.preventDefault();
        setActief(volgende(open.id));
        void bevestig(open, openVoorstel);
      }
    };
    window.addEventListener("keydown", opToets);
    return () => window.removeEventListener("keydown", opToets);
  });

  // Also once the rows arrive: a link from the search opens the panel before they're loaded.
  const rijGeladen = !!open;
  useEffect(() => {
    if (actief && rijGeladen) document.getElementById(`tx-rij-${actief}`)?.scrollIntoView({ block: "nearest" });
  }, [actief, rijGeladen]);

  const wissel = (id: string, shift: boolean) => {
    setGekozen((oud) => {
      const nieuw = new Set(oud);
      const aan = !oud.has(id);
      const welke = shift && anker ? reeks(ids, anker, id) : [id];
      for (const x of welke) {
        if (aan) nieuw.add(x);
        else nieuw.delete(x);
      }
      return nieuw;
    });
    setAnker(id);
  };
  const allesGekozen = rijen.length > 0 && rijen.every((t) => gekozen.has(t.id));

  const bulk = async (wat: string, doe: (t: TxMetDelen) => Promise<unknown>) => {
    setBulkBezig(true);
    try {
      await Promise.all(selectie.map(doe));
      toast.success(`${selectie.length} ${selectie.length === 1 ? "transactie" : "transacties"} ${wat}`);
      setGekozen(new Set());
    } catch (err) {
      toast.error(foutTekst(err));
    } finally {
      setBulkBezig(false);
    }
  };

  const exporteer = () => {
    const blob = new Blob([naarCsv(rijen, (id) => potVan(id)?.name)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kordabudget-transacties-${maandParam(maand)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const zetFilter = (deel: Partial<TxFilter>) => setFilter((f) => ({ ...f, ...deel }));
  const heeftGezamenlijk = rekeningen.some((r) => r.is_joint);

  return (
    <div className="mx-auto w-full max-w-[90rem] px-8 pb-14 pt-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">Transacties</p>
          <h1 className="mt-0.5 text-[1.75rem] font-semibold capitalize leading-tight tracking-tight">{maandNaam(maand)}</h1>
          <p className="mt-1 text-sm text-kb-ink2">
            {transacties.length} {transacties.length === 1 ? "transactie" : "transacties"}
            {maandSom.open > 0 && ` · ${maandSom.open} te sorteren`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-kb-line bg-kb-surface">
            <MaandKiezer maand={maand} onChange={kiesMaand} />
          </div>
          <button
            type="button"
            onClick={exporteer}
            disabled={!rijen.length}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-kb-line-strong bg-kb-surface px-4 text-sm font-medium hover:bg-kb-sunk disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Exporteer CSV
          </button>
          <button
            type="button"
            onClick={() => setToevoegen(true)}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-kb-accent px-4 text-sm font-medium text-white transition-colors hover:bg-kb-accent-ink"
          >
            <Plus className="h-4 w-4" /> Handmatige uitgave
          </button>
        </div>
      </header>

      {/* Filters */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <label className="flex h-9 min-w-[17rem] flex-1 items-center gap-2 rounded-full border border-kb-line-strong bg-kb-surface px-3 text-sm focus-within:border-kb-accent sm:flex-none">
          <Search className="h-4 w-4 shrink-0 text-kb-ink2" aria-hidden="true" />
          <input
            type="search"
            value={filter.zoek}
            onChange={(e) => zetFilter({ zoek: e.target.value })}
            placeholder="Tegenpartij, omschrijving of bedrag"
            aria-label="Zoek in deze maand"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-kb-ink3"
          />
        </label>
        <Chip aan={filter.teSorteren} onClick={() => zetFilter({ teSorteren: !filter.teSorteren })}>
          <Inbox className="h-3.5 w-3.5" /> Te sorteren{maandSom.open ? ` (${maandSom.open})` : ""}
        </Chip>
        <KeuzeChip
          label="Potje"
          waarde={filter.potId}
          onChange={(v) => zetFilter({ potId: v })}
          opties={[
            { id: "", naam: "Alle potjes" },
            { id: "geen", naam: "Zonder potje" },
            ...potjes.map((p) => ({ id: p.id, naam: `${p.emoji} ${p.name}` })),
          ]}
        />
        <KeuzeChip
          label="Rekening"
          waarde={filter.accountId}
          onChange={(v) => zetFilter({ accountId: v })}
          opties={[{ id: "", naam: "Alle rekeningen" }, ...rekeningen.map((r) => ({ id: r.id, naam: r.name }))]}
        />
        <KeuzeChip
          label="Wie betaalde"
          waarde={filter.persoon}
          onChange={(v) => zetFilter({ persoon: v })}
          opties={[
            { id: "", naam: "Iedereen" },
            ...huishouden.members.map((m) => ({ id: m.user_id, naam: m.display_name })),
            ...(heeftGezamenlijk ? [{ id: GEZAMENLIJK, naam: "Gezamenlijke rekening" }] : []),
          ]}
        />
        <div
          className={`flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm ${
            min || max ? "border-kb-ink bg-kb-ink text-white" : "border-kb-line-strong bg-kb-surface"
          }`}
        >
          <span>Bedrag €</span>
          <input
            inputMode="decimal"
            value={min}
            onChange={(e) => setMin(e.target.value)}
            placeholder="van"
            aria-label="Bedrag vanaf"
            className="w-14 rounded bg-transparent text-center outline-none placeholder:text-current placeholder:opacity-60"
          />
          <span aria-hidden="true">–</span>
          <input
            inputMode="decimal"
            value={max}
            onChange={(e) => setMax(e.target.value)}
            placeholder="tot"
            aria-label="Bedrag tot en met"
            className="w-14 rounded bg-transparent text-center outline-none placeholder:text-current placeholder:opacity-60"
          />
        </div>
        <Chip aan={filter.alleenUitgaven} onClick={() => zetFilter({ alleenUitgaven: !filter.alleenUitgaven })}>
          Alleen uitgaven
        </Chip>
        {filterAan && (
          <button
            type="button"
            onClick={() => {
              setFilter((f) => ({ ...LEEG_FILTER, zoek: f.zoek }));
              setMin("");
              setMax("");
            }}
            className="px-2 text-sm font-medium text-kb-accent-ink hover:underline"
          >
            Wis filters
          </button>
        )}
      </div>

      {/* Summary of what's shown */}
      <section aria-label="Samenvatting" className="mt-4 grid grid-cols-4 gap-3">
        <Tegel label="Uit">{euro(som.uit)}</Tegel>
        <Tegel label="In">
          <span className="text-kb-good-ink">{euro(som.in)}</span>
        </Tegel>
        <Tegel label="Te sorteren">
          {som.open ? (
            <span className="inline-flex items-center gap-1.5 text-kb-warn-ink">
              <Inbox className="h-4 w-4" aria-hidden="true" />
              {som.open} · {euro(som.openBedrag)}
            </span>
          ) : (
            <span className="text-kb-ink2">Niets</span>
          )}
        </Tegel>
        <Tegel label={selectie.length ? `Selectie (${selectie.length})` : "Selectie"}>
          {selectie.length ? (
            `${selectieTotaal < 0 ? "−" : "+"} ${euro(Math.abs(selectieTotaal))}`
          ) : (
            <span className="text-kb-ink2">—</span>
          )}
        </Tegel>
      </section>

      <div className="mt-5 flex items-start gap-5">
        <Kaart className="min-w-0 flex-1">
          <div className="overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-11" />
                <col className="w-[4.75rem]" />
                <col />
                <col className={`w-[9rem] ${open ? "hidden min-[1400px]:table-column" : ""}`} />
                <col className="w-[10.5rem]" />
                <col className="w-[7.5rem]" />
              </colgroup>
              <thead>
                <tr className="border-b border-kb-line text-left text-xs font-semibold text-kb-ink2">
                  <th className="py-2.5 pl-4 pr-2">
                    <input
                      type="checkbox"
                      checked={allesGekozen}
                      onChange={() => setGekozen(allesGekozen ? new Set() : new Set(ids))}
                      aria-label="Alles selecteren"
                      className="h-4 w-4 accent-kb-accent"
                    />
                  </th>
                  <th className="px-2 py-2.5">Datum</th>
                  <th className="px-2 py-2.5">Tegenpartij</th>
                  <th className={`px-2 py-2.5 ${open ? "hidden min-[1400px]:table-cell" : ""}`}>Rekening</th>
                  <th className="px-2 py-2.5">Potje</th>
                  <th className="py-2.5 pl-2 pr-4 text-right">Bedrag</th>
                </tr>
              </thead>
              <tbody>
                {rijen.map((t) => {
                  const isActief = t.id === actief;
                  const aan = gekozen.has(t.id);
                  return (
                    <tr
                      key={t.id}
                      id={`tx-rij-${t.id}`}
                      onMouseDown={(e) => {
                        // Shift-click selects a range; keep the browser from selecting text too.
                        if (e.shiftKey) e.preventDefault();
                      }}
                      onClick={(e) => {
                        if (e.shiftKey || e.ctrlKey || e.metaKey) return wissel(t.id, e.shiftKey);
                        setActief(t.id);
                        setSplitsVoor(null);
                      }}
                      className={`cursor-pointer border-b border-kb-line/70 last:border-0 ${
                        isActief ? "bg-kb-accent-soft" : aan ? "bg-kb-accent-soft/50" : "hover:bg-kb-sunk/60"
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={aan}
                          onChange={() => {}}
                          onClick={(e) => wissel(t.id, e.shiftKey)}
                          aria-label={`Selecteer ${t.counterparty ?? t.description ?? "transactie"}`}
                          className="h-4 w-4 accent-kb-accent"
                        />
                      </td>
                      <td className="px-2 py-2.5 tabular-nums text-kb-ink2">{korteDag(t.booked_on)}</td>
                      <td className="min-w-0 px-2 py-2.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            if (e.shiftKey || e.ctrlKey || e.metaKey) return;
                            e.stopPropagation();
                            setActief(t.id);
                            setSplitsVoor(null);
                          }}
                          aria-current={isActief ? "true" : undefined}
                          className="block w-full truncate text-left font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
                        >
                          {t.counterparty ?? t.description ?? "Onbekend"}
                        </button>
                        <span className="block truncate text-xs text-kb-ink3">
                          {t.in_behandeling && "In behandeling · "}
                          {open && t.account && <span className="min-[1400px]:hidden">{t.account.name} · </span>}
                          {t.note ?? (t.description !== t.counterparty ? t.description : null) ?? ""}
                        </span>
                      </td>
                      <td className={`truncate px-2 py-2.5 text-kb-ink2 ${open ? "hidden min-[1400px]:table-cell" : ""}`}>
                        {t.account?.name ?? "—"}
                      </td>
                      <td className="px-2 py-2.5">
                        <PotPil t={t} potjes={potjes} voorstel={voorstelVan(t)} />
                      </td>
                      <td className={`py-2.5 pl-2 pr-4 text-right font-medium tabular-nums ${t.amount > 0 ? "text-kb-good-ink" : ""}`}>
                        {t.amount > 0 ? "+" : "−"} {euro(Math.abs(t.amount))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!isLoading && rijen.length === 0 && (
              <div className="px-6 py-14 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-kb-accent-soft text-kb-accent-ink">
                  <Inbox className="h-5 w-5" />
                </div>
                <p className="mt-4 font-medium">
                  {transacties.length === 0
                    ? "Nog niets deze maand"
                    : filter.teSorteren && !filter.zoek && maandSom.open === 0
                      ? "Alles is ingedeeld"
                      : "Niets dat bij deze filters past"}
                </p>
              </div>
            )}
          </div>
          <div className="border-t border-kb-line px-4 py-2.5 text-xs text-kb-ink2">
            <p>
              {rijen.length} van {transacties.length} · Shift-klik voor een reeks · <Toets>J</Toets>/<Toets>K</Toets> om te
              bladeren · <Toets>1</Toets>–<Toets>9</Toets> zet in een potje · <Toets>Enter</Toets> bevestigt mijn voorstel ·{" "}
              <Toets>Esc</Toets> sluit
            </p>
            {potjes.length > 0 && (
              <p className="mt-1 truncate text-kb-ink3">
                {potjes
                  .slice(0, 9)
                  .map((p, i) => `${i + 1} ${p.emoji} ${p.name}`)
                  .join("  ·  ")}
              </p>
            )}
          </div>
          {/* Under the table and sticky, so rows never jump when it appears. */}
          {selectie.length > 0 && (
            <div className="sticky bottom-4 z-10 mx-3 mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-kb-ink px-4 py-2.5 text-sm text-white shadow-[0_12px_32px_-12px_rgba(23,24,28,0.6)]">
              <span className="font-semibold">
                {selectie.length} geselecteerd · {selectieTotaal < 0 ? "−" : "+"} {euro(Math.abs(selectieTotaal))}
              </span>
              <span className="flex-1" />
              <select
                aria-label="Geselecteerde in een potje zetten"
                value=""
                disabled={bulkBezig}
                onChange={(e) => {
                  const pot = potVan(e.target.value);
                  if (pot)
                    void bulk(`in ${pot.name}`, (t) => zetPotje.mutateAsync({ txId: t.id, potId: pot.id, wisSoort: !!t.soort }));
                }}
                className="h-8 rounded-lg border-0 bg-kb-accent px-2 text-sm text-white outline-none"
              >
                <option value="">Potje kiezen…</option>
                {potjes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.emoji} {p.name}
                  </option>
                ))}
              </select>
              <BulkKnop
                disabled={bulkBezig || selectie.length !== 1 || selectie[0].amount >= 0 || !selectie[0].account}
                title={selectie.length !== 1 ? "Splitsen gaat per transactie" : undefined}
                onClick={() => {
                  setActief(selectie[0].id);
                  setSplitsVoor(selectie[0].id);
                }}
              >
                <Split className="h-3.5 w-3.5" /> Splitsen
              </BulkKnop>
              <BulkKnop
                disabled={bulkBezig}
                onClick={() => bulk("als overboeking", (t) => zetSoort.mutateAsync({ txId: t.id, soort: "overboeking" }))}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" /> Overboeking
              </BulkKnop>
              <BulkKnop
                disabled={bulkBezig || selectie.some((t) => t.amount <= 0)}
                title={selectie.some((t) => t.amount <= 0) ? "Alleen geld dat binnenkwam kan inkomen zijn" : undefined}
                onClick={() => bulk("als inkomen", (t) => zetSoort.mutateAsync({ txId: t.id, soort: "inkomen" }))}
              >
                <Wallet className="h-3.5 w-3.5" /> Inkomen
              </BulkKnop>
              <button
                type="button"
                aria-label="Selectie wissen"
                onClick={() => setGekozen(new Set())}
                className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

        </Kaart>

        {open && (
          <aside
            aria-label="Transactie"
            className="sticky top-6 max-h-[calc(100vh-3rem)] w-[22rem] shrink-0 overflow-y-auto rounded-2xl border border-kb-line bg-kb-surface"
          >
            <TxPaneel
              tx={open}
              potjes={potjes}
              voorstel={openVoorstel}
              householdId={hhId}
              bij={bij}
              eerderInPot={eerderInPot}
              startSplitsen={splitsVoor === open.id}
              bezig={zetPotje.isPending || zetSoort.isPending}
              onBevestig={(onthoud) => openVoorstel && bevestig(open, openVoorstel, onthoud)}
              onSluit={() => setActief(null)}
            />
          </aside>
        )}
      </div>

      <UitgaveSheet open={toevoegen} onOpenChange={setToevoegen} householdId={hhId} potjes={potjes} />
    </div>
  );
}

function Toets({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-kb-line-strong bg-kb-surface px-1 font-sans text-[0.68rem] font-medium text-kb-ink">
      {children}
    </kbd>
  );
}

function Tegel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Kaart className="px-4 py-3">
      <p className="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">{label}</p>
      <p className="mt-1 truncate text-xl font-semibold tabular-nums tracking-tight">{children}</p>
    </Kaart>
  );
}

const chipStijl = (aan: boolean) =>
  `inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors ${
    aan ? "border-kb-ink bg-kb-ink text-white" : "border-kb-line-strong bg-kb-surface text-kb-ink hover:bg-kb-sunk"
  }`;

function Chip({ aan, onClick, children }: { aan: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={aan} onClick={onClick} className={chipStijl(aan)}>
      {children}
    </button>
  );
}

function KeuzeChip({
  label,
  waarde,
  opties,
  onChange,
}: {
  label: string;
  waarde: string | null;
  opties: Array<{ id: string; naam: string }>;
  onChange: (v: string | null) => void;
}) {
  return (
    <select
      aria-label={label}
      value={waarde ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
      className={`${chipStijl(!!waarde)} max-w-[13rem] cursor-pointer pr-2 outline-none focus-visible:ring-2 focus-visible:ring-kb-accent`}
    >
      {opties.map((o) => (
        <option key={o.id} value={o.id} className="bg-kb-surface text-kb-ink">
          {o.naam}
        </option>
      ))}
    </select>
  );
}

function BulkKnop({
  children,
  ...rest
}: { children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/30 px-2.5 text-sm hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
      {...rest}
    >
      {children}
    </button>
  );
}

/** Where a payment went; a suggestion shows as "? Pot 92%" in the warn style, with icon and label. */
function PotPil({ t, potjes, voorstel }: { t: TxMetDelen; potjes: BudgetPot[]; voorstel: Voorstel | null }) {
  const pil = "inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-xs";
  if (t.splits.length)
    return (
      <span className={`${pil} bg-kb-sunk text-kb-ink`}>
        <Split className="h-3 w-3 shrink-0" /> {t.splits.length} potjes
      </span>
    );
  if (t.soort === "inkomen")
    return (
      <span className={`${pil} bg-kb-sunk text-kb-good-ink`}>
        <Wallet className="h-3 w-3 shrink-0" /> Inkomen
      </span>
    );
  if (t.soort === "overboeking")
    return (
      <span className={`${pil} border border-dashed border-kb-line-strong text-kb-ink2`}>
        <ArrowLeftRight className="h-3 w-3 shrink-0" /> Overboeking
      </span>
    );
  const pot = potjes.find((p) => p.id === t.pot_id);
  if (pot)
    return (
      <span className={`${pil} bg-kb-sunk text-kb-ink`}>
        <span aria-hidden="true">{pot.emoji}</span>
        <span className="truncate">{pot.name}</span>
      </span>
    );
  if (voorstel) {
    const vPot = potjes.find((p) => p.id === voorstel.potId);
    const naam = vPot?.name ?? (voorstel.soort === "overboeking" ? "Overboeking" : "Inkomen");
    const zeker = voorstel.bron === "claude" ? `${Math.round((voorstel.zeker ?? 0) * 100)}%` : "regel";
    return (
      <span
        className={`${pil} bg-kb-warn-soft font-medium text-kb-warn-ink`}
        title={voorstel.bron === "claude" ? "Mijn voorstel: druk Enter om te bevestigen" : "Volgens je regel: druk Enter om te bevestigen"}
      >
        <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="sr-only">Voorstel:</span>
        <span className="truncate">? {naam}</span>
        <span className="shrink-0 tabular-nums">{zeker}</span>
      </span>
    );
  }
  return (
    <span className={`${pil} bg-kb-warn-soft font-medium text-kb-warn-ink`}>
      <Inbox className="h-3 w-3 shrink-0" aria-hidden="true" /> Nog indelen
    </span>
  );
}
