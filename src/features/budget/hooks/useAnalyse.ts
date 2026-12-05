// src/features/budget/hooks/useAnalyse.ts — a year or two of money in and out, for the PC's
// Analyse page and the quarter and year view of the overview. Reads the same tables as
// useTransacties and useUitgavenRegels, but only the columns the sums need, and page by
// page: a household easily has more lines in a year than one request returns.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabaseClient";
import type { UitgaveRegel } from "../lib/analyse";
import { maandGrenzen, verschuifMaand } from "../lib/budget";
import type { BudgetMonth, TxMetDelen } from "../types";
import { allePaginas } from "./paginas";

const num = (v: unknown) => Number(v ?? 0);

function grenzen(tot: BudgetMonth, maanden: number) {
  return { van: maandGrenzen(verschuifMaand(tot, -(maanden - 1))).van, einde: maandGrenzen(tot).tot };
}

/** Pot spending lines for `maanden` months ending at `tot` (splits count per part). */
export function useAnalyseRegels(householdId: string | undefined, tot: BudgetMonth, maanden: number) {
  const { van, einde } = grenzen(tot, maanden);
  return useQuery({
    queryKey: ["budget_lines_lang", householdId, van, einde],
    enabled: !!householdId && maanden > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<UitgaveRegel[]> => {
      const rijen = await allePaginas(() =>
        supabase
          .from("budget_tx_lines")
          .select("pot_id, amount, booked_on, transaction_id")
          .eq("household_id", householdId!)
          .gte("booked_on", van)
          .lt("booked_on", einde)
          .not("pot_id", "is", null)
          .order("booked_on")
          .order("transaction_id")
          .order("pot_id"),
      );
      return rijen.map((t) => ({ pot_id: t.pot_id!, amount: num(t.amount), booked_on: t.booked_on }));
    },
  });
}

/**
 * The transactions the user can see in `maanden` months ending at `tot`, with
 * just what the sums need: no splits or account (both left empty).
 */
export function useAnalyseTransacties(householdId: string | undefined, tot: BudgetMonth, maanden: number) {
  const { van, einde } = grenzen(tot, maanden);
  return useQuery({
    queryKey: ["budget_tx_lang", householdId, van, einde],
    enabled: !!householdId && maanden > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<TxMetDelen[]> => {
      const rijen = await allePaginas(() =>
        supabase
          .from("budget_transactions")
          .select("id, booked_on, amount, counterparty, description, soort, pot_id")
          .eq("household_id", householdId!)
          .gte("booked_on", van)
          .lt("booked_on", einde)
          .order("booked_on")
          .order("id"),
      );
      return rijen.map((t) => ({ ...t, amount: num(t.amount), splits: [], account: null }) as unknown as TxMetDelen);
    },
  });
}
