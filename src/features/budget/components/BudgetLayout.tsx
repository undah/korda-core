// src/features/budget/components/BudgetLayout.tsx — KordaBudget's shell: the phone app with its
// bottom bar, or on a PC its own frame (pc/BudgetPCShell). Data and set-up are shared.
import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { ArrowLeftRight, Home, Loader2, Menu, PiggyBank, Target } from "lucide-react";
import { useAuth } from "@/auth/AuthProvider";
import { useMijnHuishoudens, type Huishouden } from "../hooks/useBudget";
import { useBankBijwerken, useClaudeVoorstellen, useInzichten, useRekeningen } from "../hooks/useBudgetData";
import { KordaAIKnop, gezienSleutel } from "./KordaAI";
import { useHoudPushBij } from "../lib/meldingen";
import { useEigenDocument } from "../lib/eigenDocument";
import { useIsPC } from "../lib/scherm";
import { BedragProvider, OogKnop } from "./Bedrag";
import { BudgetOnboarding } from "./BudgetOnboarding";
import { HuishoudenKiezer } from "./HuishoudenKiezer";
import { BudgetPCShell } from "./pc/BudgetPCShell";

const NAV = [
  { to: "/budget/overzicht", label: "Overzicht", icon: Home },
  { to: "/budget/potjes", label: "Potjes", icon: PiggyBank },
  { to: "/budget/transacties", label: "Transacties", icon: ArrowLeftRight },
  { to: "/budget/doelen", label: "Doelen", icon: Target },
  { to: "/budget/meer", label: "Meer", icon: Menu },
] as const;

export type BudgetOutletContext = {
  /** The household currently shown. */
  huishouden: Huishouden;
  huishoudens: Huishouden[];
  kies: (householdId: string) => void;
};

const PAPIER = "#f4f3ee";

/** Which household is open, remembered per user on this device. */
function useActiefHuishouden(huishoudens: Huishouden[] | undefined) {
  const { user } = useAuth();
  const sleutel = `kb-actief:${user?.id}`;
  const [gekozen, setGekozen] = useState<string | null>(() => {
    try {
      return localStorage.getItem(sleutel);
    } catch {
      return null;
    }
  });
  const kies = useCallback(
    (id: string) => {
      setGekozen(id);
      try {
        localStorage.setItem(sleutel, id);
      } catch {
        // Not persisted in private mode; the choice still holds for this session.
      }
    },
    [sleutel],
  );
  // A deleted or left household falls back to the first one still there.
  const actief =
    huishoudens?.find((h) => h.household.id === gekozen) ?? huishoudens?.[0] ?? null;
  return { actief, kies };
}

/**
 * Fetch new bank transactions when the app opens and whenever it comes back to
 * the foreground (switching back from the ING app, unlocking the phone). The
 * server skips accounts synced in the last few minutes, so this stays cheap.
 */
function AutoBijwerken({ householdId }: { householdId: string }) {
  useHoudPushBij();
  const { data: rekeningen } = useRekeningen(householdId);
  const { mutate } = useBankBijwerken();
  const { mutate: vraagClaude } = useClaudeVoorstellen();
  const gekoppeld = !!rekeningen?.some((r) => r.provider === "enable_banking" && r.link_id);
  useEffect(() => {
    if (!gekoppeld) return;
    let laatste = 0;
    const werkBij = () => {
      if (document.visibilityState !== "visible" || Date.now() - laatste < 60_000) return;
      laatste = Date.now();
      // After the sync, Claude looks at what came in (it skips what it has seen).
      mutate({ householdId, alleenOud: true }, { onSettled: () => vraagClaude(householdId) });
    };
    werkBij();
    document.addEventListener("visibilitychange", werkBij);
    window.addEventListener("focus", werkBij);
    return () => {
      document.removeEventListener("visibilitychange", werkBij);
      window.removeEventListener("focus", werkBij);
    };
  }, [gekoppeld, householdId, mutate, vraagClaude]);
  return null;
}

/** Whether Korda AI has insights the user hasn't opened yet (the dot on its button). */
function useKordaAINieuw(householdId: string) {
  const { data: inzichten } = useInzichten(householdId);
  let gezien: string | null = null;
  try {
    gezien = localStorage.getItem(gezienSleutel(householdId));
  } catch {
    // No storage: no dot.
  }
  return !!inzichten && (!gezien || gezien < inzichten.created_at);
}

/** Korda AI's floating button on the phone; on a PC it sits in the side menu. */
function KordaAIIngang({ householdId }: { householdId: string }) {
  return <KordaAIKnop nieuw={useKordaAINieuw(householdId)} />;
}

/**
 * Each page is its own download (App.tsx loads them lazily). Fetch all of
 * KordaBudget's pages once the app is idle, so switching tabs never waits on a
 * download and never shows the blank loading frame.
 */
function useLaadPaginasVooruit(pc: boolean) {
  useEffect(() => {
    const laad = () =>
      void Promise.all([
      ...(pc
        ? [
            import("../../../pages/budget/pc/BudgetAnalysePC"),
            import("../../../pages/budget/pc/BudgetDoelenPC"),
            import("../../../pages/budget/pc/BudgetMeerPC"),
            import("../../../pages/budget/pc/BudgetOverzichtPC"),
            import("../../../pages/budget/pc/BudgetPotDetailPC"),
            import("../../../pages/budget/pc/BudgetPotjesPC"),
            import("../../../pages/budget/pc/BudgetRekeningenPC"),
            import("../../../pages/budget/pc/BudgetSchuldenPC"),
            import("../../../pages/budget/pc/BudgetTransactiesPC"),
            import("../../../pages/budget/pc/BudgetVasteLastenPC"),
            import("../../../pages/budget/pc/BudgetVerrekenenPC"),
          ]
        : []),
      import("../../../pages/budget/BudgetBankTerug"),
      import("../../../pages/budget/BudgetDoelen"),
      import("../../../pages/budget/BudgetHuishoudens"),
      import("../../../pages/budget/BudgetJuridisch"),
      import("../../../pages/budget/BudgetKordaAI"),
      import("../../../pages/budget/BudgetMeldingen"),
      import("../../../pages/budget/BudgetMeer"),
      import("../../../pages/budget/BudgetOverzicht"),
      import("../../../pages/budget/BudgetPotDetail"),
      import("../../../pages/budget/BudgetPotjes"),
      import("../../../pages/budget/BudgetRekeningen"),
      import("../../../pages/budget/BudgetSnelIndelen"),
      import("../../../pages/budget/BudgetTransacties"),
      import("../../../pages/budget/BudgetVasteLasten"),
      import("../../../pages/budget/BudgetVerrekenen"),
      import("../../../pages/budget/BudgetWeek"),
      ]).catch(() => {
        // Offline or a stale deploy: the page loads on demand instead.
      });
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(laad);
    else window.setTimeout(laad, 800);
  }, [pc]);
}

export default function BudgetLayout() {
  useEigenDocument();
  const pc = useIsPC();
  useLaadPaginasVooruit(pc);
  const { data: huishoudens, isLoading, error } = useMijnHuishoudens();
  const { actief, kies } = useActiefHuishouden(huishoudens);

  // The rest of Korda is dark; this app is light, so paint the page behind it too.
  // The server already sends KordaBudget's name, icon and manifest for /budget
  // pages (functions/budget/_middleware.js); this covers arriving from another
  // Korda app without a page load, and puts the tracker's back on the way out.
  useEffect(() => {
    const vorige = document.body.style.background;
    document.body.style.background = PAPIER;
    const wissels: Array<[string, string, string]> = [
      ['link[rel="manifest"]', "href", "/budget-manifest.json"],
      ['link[rel="apple-touch-icon"]', "href", "/budget-icon-180.png"],
      ['meta[name="apple-mobile-web-app-title"]', "content", "KordaBudget"],
      ['meta[name="theme-color"]', "content", PAPIER],
    ];
    const oud = wissels.map(([sel, attr, nieuw]) => {
      const el = document.querySelector(sel);
      const waarde = el?.getAttribute(attr) ?? null;
      el?.setAttribute(attr, nieuw);
      return { el, attr, waarde };
    });
    const oudeTitel = document.title;
    document.title = "KordaBudget";
    return () => {
      document.body.style.background = vorige;
      for (const { el, attr, waarde } of oud) if (el && waarde) el.setAttribute(attr, waarde);
      document.title = oudeTitel;
    };
  }, []);

  if (isLoading) {
    return (
      <div className="kb-root flex min-h-screen items-center justify-center bg-kb-bg">
        <Loader2 className="h-5 w-5 animate-spin text-kb-ink3" aria-label="Laden" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="kb-root flex min-h-screen items-center justify-center bg-kb-bg px-6 text-center">
        <div>
          <p className="text-sm font-medium text-kb-ink">Kon je huishoudens niet laden.</p>
          <p className="mt-1 text-xs text-kb-ink2">{(error as Error).message}</p>
        </div>
      </div>
    );
  }

  if (!actief || !huishoudens) {
    return (
      <div className="kb-root min-h-screen bg-kb-bg text-kb-ink">
        <BudgetOnboarding onKlaar={kies} />
      </div>
    );
  }

  const context: BudgetOutletContext = { huishouden: actief, huishoudens, kies };
  // Remount per household so no page shows the previous one's data.
  const pagina = <Outlet key={actief.household.id} context={context} />;

  if (pc) {
    return (
      <BedragProvider>
        <AutoBijwerken householdId={actief.household.id} />
        <PCShell huishoudens={huishoudens} actief={actief} kies={kies}>
          {pagina}
        </PCShell>
      </BedragProvider>
    );
  }

  return (
    <BedragProvider>
      <AutoBijwerken householdId={actief.household.id} />
      <KordaAIIngang householdId={actief.household.id} />
      <div className="kb-root min-h-screen bg-kb-bg text-kb-ink antialiased">
        {/* Household + privacy toggle, always in reach. */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-kb-line/70 bg-kb-bg/90 px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur">
          <HuishoudenKiezer huishoudens={huishoudens} actief={actief} onKies={kies} compact />
          <OogKnop />
        </header>

        <main className="pb-[calc(5.5rem+env(safe-area-inset-bottom))]">{pagina}</main>

        <nav
          aria-label="Hoofdmenu"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-kb-line bg-kb-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
        >
          <ul className="mx-auto grid max-w-xl grid-cols-5">
            {NAV.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    `group flex min-h-[3.75rem] flex-col items-center justify-center gap-1 text-[0.68rem] ${
                      isActive ? "font-semibold text-kb-accent-ink" : "text-kb-ink2"
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                          isActive ? "bg-kb-accent-soft" : ""
                        }`}
                      >
                        <item.icon className="h-5 w-5" strokeWidth={isActive ? 2.1 : 1.75} />
                      </span>
                      {item.label}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </BedragProvider>
  );
}

function PCShell(props: Omit<Parameters<typeof BudgetPCShell>[0], "aiNieuw">) {
  return <BudgetPCShell {...props} aiNieuw={useKordaAINieuw(props.actief.household.id)} />;
}
