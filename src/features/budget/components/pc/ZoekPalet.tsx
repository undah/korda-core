// src/features/budget/components/pc/ZoekPalet.tsx — Ctrl K on a PC: find a payment from the
// last twelve months, or jump to a page. A payment opens on the transactions page in its month,
// with its detail panel open (?maand=…&tx=…).
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeftRight, CornerDownLeft, Search, type LucideIcon } from "lucide-react";
import { useBedragen } from "../Bedrag";
import { useTransacties } from "../../hooks/useBudgetData";
import { huidigeMaand } from "../../lib/budget";
import { pastBijZoek } from "../../lib/transacties";
import type { TxMetDelen } from "../../types";

export type PaginaIngang = { to: string; label: string; icon: LucideIcon };

type Treffer = { soort: "tx"; t: TxMetDelen } | { soort: "pagina"; p: PaginaIngang };

const MAX_TX = 8;
const datum = (iso: string) =>
  new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

export function ZoekPalet({
  open,
  onOpenChange,
  householdId,
  paginas,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  householdId: string;
  paginas: PaginaIngang[];
}) {
  const navigate = useNavigate();
  const { euro } = useBedragen();
  const [zoek, setZoek] = useState("");
  const [index, setIndex] = useState(0);
  const lijst = useRef<HTMLUListElement>(null);
  // Twelve months, fetched only while the palette is open.
  const { data: jaar = [], isLoading } = useTransacties(open ? householdId : undefined, huidigeMaand(), 12);

  useEffect(() => {
    if (open) {
      setZoek("");
      setIndex(0);
    }
  }, [open]);

  const treffers = useMemo<Treffer[]>(() => {
    const z = zoek.trim().toLowerCase();
    const pag = paginas.filter((p) => !z || p.label.toLowerCase().includes(z)).map((p) => ({ soort: "pagina" as const, p }));
    if (z.length < 2) return pag;
    const tx = jaar
      .filter((t) => pastBijZoek(t, zoek))
      .slice(0, MAX_TX)
      .map((t) => ({ soort: "tx" as const, t }));
    return [...pag, ...tx];
  }, [zoek, jaar, paginas]);

  useEffect(() => setIndex(0), [zoek]);
  useEffect(() => {
    lijst.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const kies = (tr: Treffer) => {
    onOpenChange(false);
    if (tr.soort === "pagina") navigate(tr.p.to);
    else navigate(`/budget/transacties?maand=${tr.t.booked_on.slice(0, 7)}&tx=${tr.t.id}`);
  };

  const aantalTx = treffers.filter((t) => t.soort === "tx").length;
  const eerstePagina = treffers.findIndex((t) => t.soort === "pagina");
  const eersteTx = treffers.findIndex((t) => t.soort === "tx");

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-kb-ink/25" />
        <Dialog.Content
          aria-describedby={undefined}
          className="kb-root fixed left-1/2 top-[12vh] z-50 flex max-h-[70vh] w-[36rem] max-w-[92vw] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-kb-line bg-kb-surface text-kb-ink shadow-[0_24px_64px_-24px_rgba(23,24,28,0.45)] outline-none"
        >
          <Dialog.Title className="sr-only">Zoeken</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-kb-line px-4">
            <Search className="h-4 w-4 shrink-0 text-kb-ink2" aria-hidden="true" />
            <input
              autoFocus
              value={zoek}
              onChange={(e) => setZoek(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setIndex((i) => Math.min(i + 1, treffers.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setIndex((i) => Math.max(i - 1, 0));
                } else if (e.key === "Enter" && treffers[index]) {
                  e.preventDefault();
                  kies(treffers[index]);
                }
              }}
              placeholder="Zoek een betaling, bedrag of pagina…"
              aria-label="Zoek een betaling, bedrag of pagina"
              role="combobox"
              aria-expanded="true"
              aria-controls="kb-zoek-lijst"
              aria-activedescendant={treffers[index] ? `kb-zoek-${index}` : undefined}
              className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-kb-ink3"
            />
            <kbd className="rounded border border-kb-line-strong px-1.5 text-[0.68rem] text-kb-ink2">Esc</kbd>
          </div>

          <ul id="kb-zoek-lijst" ref={lijst} role="listbox" aria-label="Resultaten" className="overflow-y-auto p-2">
            {treffers.map((tr, i) => (
              <li key={tr.soort === "tx" ? tr.t.id : tr.p.to} role="presentation">
                {i === eerstePagina && <Kop>Ga naar</Kop>}
                {i === eersteTx && <Kop>Betalingen, laatste 12 maanden</Kop>}
                <button
                  type="button"
                  id={`kb-zoek-${i}`}
                  role="option"
                  aria-selected={i === index}
                  data-index={i}
                  tabIndex={-1}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => kies(tr)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${
                    i === index ? "bg-kb-accent-soft text-kb-accent-ink" : "text-kb-ink"
                  }`}
                >
                  {tr.soort === "pagina" ? (
                    <>
                      <tr.p.icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span className="flex-1">{tr.p.label}</span>
                    </>
                  ) : (
                    <>
                      <ArrowLeftRight className="h-4 w-4 shrink-0 text-kb-ink3" strokeWidth={1.75} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{tr.t.counterparty ?? tr.t.description ?? "Onbekend"}</span>
                        <span className="block truncate text-xs text-kb-ink2">
                          {datum(tr.t.booked_on)}
                          {tr.t.account && ` · ${tr.t.account.name}`}
                          {tr.t.note && ` · ${tr.t.note}`}
                        </span>
                      </span>
                      <span className={`shrink-0 tabular-nums ${tr.t.amount > 0 ? "text-kb-good-ink" : ""}`}>
                        {tr.t.amount > 0 ? "+" : "−"} {euro(Math.abs(tr.t.amount))}
                      </span>
                    </>
                  )}
                  {i === index && <CornerDownLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>

          {zoek.trim().length >= 2 && aantalTx === 0 && (
            <p className="px-5 pb-4 text-sm text-kb-ink2">
              {isLoading ? "Even zoeken…" : "Geen betalingen gevonden in de laatste 12 maanden."}
            </p>
          )}
          {zoek.trim().length < 2 && (
            <p className="border-t border-kb-line px-5 py-2.5 text-xs text-kb-ink2">
              Typ een tegenpartij, omschrijving of bedrag om betalingen te zoeken.
            </p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Kop({ children }: { children: string }) {
  return (
    <p className="px-3 pb-1 pt-2 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-kb-ink3">{children}</p>
  );
}
