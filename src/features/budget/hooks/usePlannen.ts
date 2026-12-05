// src/features/budget/hooks/usePlannen.ts — data only the PC planning screens need.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabaseClient";
import { betaaldPerMaand, type GedeeldeRegel } from "../lib/analysePlannen";
import { maandGrenzen, verschuifMaand } from "../lib/budget";
import type { BudgetMonth } from "../types";

const num = (v: unknown) => Number(v ?? 0);

async function ok<T>(q: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw error;
  return data;
}

/**
 * Shared-pot spending per month and per paying person, for the `aantal` months
 * ending at `tot` (oldest first). Same rules as the running balance on Verrekenen.
 */
export function useGedeeldPerMaand(householdId: string | undefined, tot: BudgetMonth, aantal = 6) {
  const eerste = verschuifMaand(tot, -(aantal - 1));
  const { van } = maandGrenzen(eerste);
  const { tot: einde } = maandGrenzen(tot);
  return useQuery({
    queryKey: ["budget_shared_paid_months", householdId, van, einde],
    enabled: !!householdId,
    queryFn: async () => {
      const [regels, potjes, rekeningen] = await Promise.all([
        ok(
          supabase
            .from("budget_tx_lines")
            .select("pot_id, amount, account_id, booked_on")
            .eq("household_id", householdId!)
            .gte("booked_on", van)
            .lt("booked_on", einde)
            .not("pot_id", "is", null),
        ),
        ok(supabase.from("budget_pots").select("id, scope").eq("household_id", householdId!)),
        // A partner's private account is invisible in the accounts table; who paid still counts.
        ok(supabase.rpc("budget_account_owners", { p_household: householdId! })),
      ]);
      const gedeeld = new Set((potjes ?? []).filter((p) => p.scope === "shared").map((p) => p.id));
      const eigenaar = new Map(
        ((rekeningen ?? []) as Array<{ account_id: string; owner_id: string; is_joint: boolean }>)
          .filter((r) => !r.is_joint)
          .map((r) => [r.account_id, r.owner_id] as const),
      );
      const maanden = Array.from({ length: aantal }, (_, i) => verschuifMaand(eerste, i));
      const lijst: GedeeldeRegel[] = (regels ?? []).map((r) => ({
        pot_id: r.pot_id,
        amount: num(r.amount),
        account_id: r.account_id,
        booked_on: r.booked_on,
      }));
      return betaaldPerMaand(lijst, gedeeld, eigenaar, maanden);
    },
  });
}
