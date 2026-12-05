// src/features/budget/components/TxSheet.tsx — one transaction: pot, split, note, remember
import { useBedragen } from "./Bedrag";
import { Blad } from "./Blad";
import { TxFormulier } from "./TxFormulier";
import type { BudgetPot, TxMetDelen } from "../types";

const lang = (iso: string) =>
  new Intl.DateTimeFormat("nl-NL", { weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));

export function TxSheet({
  tx,
  potjes,
  voorstel,
  doorClaude = false,
  householdId,
  onSluit,
}: {
  tx: TxMetDelen | null;
  potjes: BudgetPot[];
  /** Pot suggested by a learned rule, or by Claude. */
  voorstel: string | null;
  /** The suggestion is Claude's, not a rule the household made. */
  doorClaude?: boolean;
  householdId: string;
  onSluit: () => void;
}) {
  const { euro } = useBedragen();
  const totaal = tx ? Math.abs(tx.amount) : 0;

  return (
    <Blad
      open={!!tx}
      onOpenChange={(o) => !o && onSluit()}
      titel={tx?.counterparty ?? tx?.description ?? "Transactie"}
      beschrijving={tx ? <span className="first-letter:uppercase">{lang(tx.booked_on)}</span> : undefined}
    >
      {tx && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-kb-sunk px-4 py-3">
            <p className={`text-3xl font-semibold tracking-tight ${tx.amount > 0 ? "text-kb-good-ink" : ""}`}>
              {tx.amount > 0 ? "+" : "−"}
              {euro(totaal)}
            </p>
            {tx.description && tx.description !== tx.counterparty && (
              <p className="mt-1 text-xs text-kb-ink2">{tx.description}</p>
            )}
            {tx.account && <p className="mt-1 text-xs text-kb-ink2">Van {tx.account.name}</p>}
            {tx.in_behandeling && (
              <p className="mt-1 text-xs text-kb-ink2">
                In behandeling bij de bank: het bedrag kan nog veranderen. Je indeling blijft staan als hij geboekt wordt.
              </p>
            )}
          </div>

          <TxFormulier
            key={`${tx.id}:${voorstel ?? ""}`}
            tx={tx}
            potjes={potjes}
            voorstel={voorstel}
            doorClaude={doorClaude}
            householdId={householdId}
            onKlaar={onSluit}
          />
        </div>
      )}
    </Blad>
  );
}
