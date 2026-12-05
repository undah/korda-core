// src/features/budget/components/pc/TxPaneel.tsx — one transaction, beside the PC table:
// my suggestion to confirm, the same form as the phone sheet, and what this counterparty
// cost you over six months.
import { useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { useBedragen } from "../Bedrag";
import { TxFormulier } from "../TxFormulier";
import { IcoonKnop } from "../ui";
import { korteMaand } from "../../lib/budget";
import type { Voorstel } from "../../lib/inzicht";
import { isOpen } from "../../lib/transacties";
import type { BudgetMonth, BudgetPot, TxMetDelen } from "../../types";

const datumLang = (iso: string) =>
  new Intl.DateTimeFormat("nl-NL", { weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));

export type MaandBij = { maand: BudgetMonth; bedrag: number; aantal: number };

export function TxPaneel({
  tx,
  potjes,
  voorstel,
  householdId,
  bij,
  eerderInPot,
  startSplitsen,
  bezig,
  onBevestig,
  onSluit,
}: {
  tx: TxMetDelen;
  potjes: BudgetPot[];
  voorstel: Voorstel | null;
  householdId: string;
  /** Spending at this counterparty, six months, oldest first (empty: no chart). */
  bij: MaandBij[];
  /** Earlier payments here that went in the suggested pot. */
  eerderInPot: number;
  startSplitsen: boolean;
  bezig: boolean;
  /** Confirm my suggestion; `onthoud` = "voortaan altijd". */
  onBevestig: (onthoud: boolean) => void;
  onSluit: () => void;
}) {
  const { euro } = useBedragen();
  const [onthoud, setOnthoud] = useState(true);
  const formulier = useRef<HTMLDivElement>(null);
  const open = isOpen(tx);
  const potVan = (id: string | null) => potjes.find((p) => p.id === id);
  const voorstelPot = potVan(voorstel?.potId ?? null);
  const voorstelNaam = voorstelPot ? `${voorstelPot.emoji} ${voorstelPot.name}` : voorstel?.soort === "overboeking" ? "overboeking" : "inkomen";

  return (
    <div className="space-y-5 px-5 py-5">
      <div>
        <div className="flex items-start justify-between gap-3">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">Transactie</p>
          <IcoonKnop aria-label="Sluiten (Esc)" title="Sluiten (Esc)" onClick={onSluit} className="-mr-2 -mt-2 h-8 w-8">
            <X className="h-4 w-4" />
          </IcoonKnop>
        </div>
        <p className="mt-1 break-words text-lg font-semibold leading-snug tracking-tight">
          {tx.counterparty ?? tx.description ?? "Onbekend"}
        </p>
        <p className={`mt-0.5 text-[1.75rem] font-semibold tabular-nums tracking-tight ${tx.amount > 0 ? "text-kb-good-ink" : ""}`}>
          {tx.amount > 0 ? "+" : "−"}
          {euro(Math.abs(tx.amount))}
        </p>
        <p className="mt-1 text-xs text-kb-ink2">
          <span className="inline-block first-letter:uppercase">{datumLang(tx.booked_on)}</span>
          {tx.account && ` · ${tx.account.name}`}
        </p>
        {tx.description && tx.description !== tx.counterparty && (
          <p className="mt-1 break-words text-xs text-kb-ink2">{tx.description}</p>
        )}
        {tx.in_behandeling && (
          <p className="mt-1 text-xs text-kb-ink2">In behandeling bij de bank: het bedrag kan nog veranderen.</p>
        )}
      </div>

      {open && voorstel && (
        <div className="rounded-xl bg-kb-accent-soft px-4 py-3">
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm">
            <Sparkles className="h-3.5 w-3.5 text-kb-accent-ink" aria-hidden="true" />
            <span className="font-semibold text-kb-accent-ink">Ik denk: {voorstelNaam}</span>
            <span className="text-kb-ink2">
              · {voorstel.bron === "regel" ? "volgens je regel" : `${Math.round((voorstel.zeker ?? 0) * 100)}% zeker`}
            </span>
          </p>
          {voorstelPot && eerderInPot > 0 && (
            <p className="mt-1 text-xs text-kb-ink2">
              {eerderInPot === 1
                ? `De vorige betaling hier stond ook in ${voorstelPot.name}.`
                : `De vorige ${eerderInPot} betalingen hier stonden ook in ${voorstelPot.name}.`}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={bezig}
              onClick={() => onBevestig(onthoud)}
              className="rounded-lg bg-kb-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-kb-accent-ink disabled:opacity-50"
            >
              Klopt <span className="ml-1 text-xs text-white/75">Enter</span>
            </button>
            <button
              type="button"
              onClick={() => formulier.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="rounded-lg border border-kb-line-strong bg-kb-surface px-3 py-1.5 text-sm hover:bg-kb-sunk"
            >
              Ander potje
            </button>
          </div>
          {tx.counterparty && (
            <label className="mt-3 flex items-center gap-2 text-xs text-kb-ink2">
              <input
                type="checkbox"
                checked={onthoud}
                onChange={(e) => setOnthoud(e.target.checked)}
                className="h-4 w-4 accent-kb-accent"
              />
              {tx.counterparty} voortaan altijd {voorstelPot ? `in ${voorstelPot.name}` : `als ${voorstelNaam}`}
            </label>
          )}
        </div>
      )}

      {bij.some((m) => m.bedrag > 0) && <TegenpartijGrafiek naam={tx.counterparty ?? ""} bij={bij} />}

      <div ref={formulier} className="scroll-mt-4 space-y-5 border-t border-kb-line pt-5">
        <p className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">Indelen</p>
        <TxFormulier
          key={`${tx.id}:${tx.pot_id}:${tx.soort}:${tx.splits.length}:${tx.note}:${voorstel?.potId ?? ""}:${startSplitsen}`}
          tx={tx}
          potjes={potjes}
          voorstel={voorstel?.potId ?? null}
          doorClaude={voorstel?.bron === "claude"}
          householdId={householdId}
          startSplitsen={startSplitsen}
          onKlaar={() => {}}
        />
      </div>
    </div>
  );
}

/** Six bars, this month dark; plus one line on how this month compares. */
function TegenpartijGrafiek({ naam, bij }: { naam: string; bij: MaandBij[] }) {
  const { euro, euroRond, verborgen } = useBedragen();
  const max = Math.max(...bij.map((m) => m.bedrag), 1);
  const nu = bij[bij.length - 1];
  // "Normal" is the average of the earlier months that had spending here: a
  // one-off visit shouldn't make every later one look like more than usual.
  const eerder = bij.slice(0, -1).filter((m) => m.bedrag > 0);
  const gemEerder = eerder.length ? eerder.reduce((s, m) => s + m.bedrag, 0) / eerder.length : 0;
  const verhouding = gemEerder > 0 ? nu.bedrag / gemEerder : null;

  const inzicht =
    nu.aantal === 0
      ? gemEerder > 0
        ? `Deze maand nog niets hier; in de maanden ervoor gemiddeld ${euro(gemEerder)}.`
        : null
      : [
          `${nu.aantal} keer in ${korteMaand(nu.maand)}, gemiddeld ${euro(nu.bedrag / nu.aantal)} per keer.`,
          verhouding === null
            ? "De vijf maanden ervoor niets hier."
            : verhouding >= 1.25
              ? `Meer dan normaal: in de maanden ervoor gemiddeld ${euro(gemEerder)}.`
              : verhouding <= 0.75
                ? `Minder dan normaal: in de maanden ervoor gemiddeld ${euro(gemEerder)}.`
                : "Ongeveer zoals normaal.",
        ].join(" ");

  const B = 34;
  const STAP = 49;
  const HOOG = 64;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">Bij deze tegenpartij</p>
        <span className="text-xs text-kb-ink2">6 maanden</span>
      </div>
      <svg
        viewBox="0 0 300 108"
        role="img"
        aria-label={`Uitgaven bij ${naam} per maand: ${bij.map((m) => `${korteMaand(m.maand)} ${euroRond(m.bedrag)}`).join(", ")}`}
        className="mt-2 h-auto w-full"
      >
        {bij.map((m, i) => {
          const h = m.bedrag > 0 ? Math.max(3, (m.bedrag / max) * HOOG) : 0;
          const x = 8 + i * STAP;
          const laatste = i === bij.length - 1;
          return (
            <g key={i}>
              {m.bedrag > 0 ? (
                <rect x={x} y={86 - h} width={B} height={h} rx={4} className={laatste ? "fill-kb-accent" : "fill-kb-accent/30"} />
              ) : (
                <rect x={x} y={84} width={B} height={2} rx={1} className="fill-kb-line-strong" />
              )}
              {!verborgen && m.bedrag > 0 && (
                <text x={x + B / 2} y={80 - h} textAnchor="middle" className="fill-kb-ink text-[10px]">
                  {euroRond(m.bedrag).replace(/\s/g, "")}
                </text>
              )}
              <text x={x + B / 2} y={102} textAnchor="middle" className="fill-kb-ink2 text-[10px]">
                {korteMaand(m.maand)}
              </text>
            </g>
          );
        })}
      </svg>
      {inzicht && <p className="mt-1 text-xs text-kb-ink2">{inzicht}</p>}
    </div>
  );
}
