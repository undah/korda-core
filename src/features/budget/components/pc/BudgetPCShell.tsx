// src/features/budget/components/pc/BudgetPCShell.tsx — KordaBudget's frame on a PC.
// The phone keeps its bottom bar with five tabs and "Meer"; here everything has
// room in one side menu, grouped by what you came to do.
import { useEffect, useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import {
  ArrowLeftRight,
  ChartLine,
  HandCoins,
  Handshake,
  Home,
  Landmark,
  PiggyBank,
  Repeat,
  Search,
  Settings,
  Sparkles,
  Target,
  type LucideIcon,
} from "lucide-react";
import type { Huishouden } from "../../hooks/useBudget";
import { useRekeningen, useTransacties } from "../../hooks/useBudgetData";
import { nietIngedeeld } from "../../lib/analyse";
import { huidigeMaand } from "../../lib/budget";
import { OogKnop } from "../Bedrag";
import { HuishoudenKiezer } from "../HuishoudenKiezer";
import { ZoekPalet } from "./ZoekPalet";

type Item = { to: string; label: string; icon: LucideIcon; teller?: number; stip?: boolean };

function MenuItem({ item }: { item: Item }) {
  return (
    <NavLink
      to={item.to}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded-xl px-3 py-[0.4rem] text-sm transition-colors ${
          isActive ? "bg-kb-accent-soft font-medium text-kb-accent-ink" : "text-kb-ink2 hover:bg-kb-sunk hover:text-kb-ink"
        }`
      }
    >
      <item.icon className="h-[1.1rem] w-[1.1rem] shrink-0" strokeWidth={1.75} />
      <span className="flex-1">{item.label}</span>
      {!!item.teller && (
        <span className="rounded-full bg-kb-warn-soft px-2 py-0.5 text-[0.68rem] font-semibold tabular-nums text-kb-warn-ink">
          {item.teller}
          <span className="sr-only"> nog in te delen</span>
        </span>
      )}
      {item.stip && (
        <span className="h-2 w-2 rounded-full bg-kb-accent">
          <span className="sr-only">Nieuwe inzichten</span>
        </span>
      )}
    </NavLink>
  );
}

/** "Bank bijgewerkt om 08:12", from the most recently synced linked account. */
function SyncRegel({ householdId }: { householdId: string }) {
  const { data: rekeningen = [] } = useRekeningen(householdId);
  const laatste = rekeningen
    .filter((r) => r.provider === "enable_banking" && r.last_synced_at)
    .reduce<string | null>((max, r) => (!max || r.last_synced_at! > max ? r.last_synced_at! : max), null);
  if (!laatste) return null;
  const d = new Date(laatste);
  const vandaag = d.toDateString() === new Date().toDateString();
  const wanneer = vandaag
    ? `om ${d.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}`
    : `op ${d.toLocaleDateString("nl-NL", { day: "numeric", month: "short" })}`;
  return <p className="px-3 text-xs text-kb-ink3">Bank bijgewerkt {wanneer}</p>;
}

export function BudgetPCShell({
  huishoudens,
  actief,
  kies,
  aiNieuw,
  children,
}: {
  huishoudens: Huishouden[];
  actief: Huishouden;
  kies: (id: string) => void;
  aiNieuw: boolean;
  children: ReactNode;
}) {
  const hhId = actief.household.id;
  const { data: dezeMaand = [] } = useTransacties(hhId, huidigeMaand());
  const inTeDelen = nietIngedeeld(dezeMaand).length;
  const [zoekOpen, setZoekOpen] = useState(false);

  // Ctrl K (⌘K on a Mac) opens the search from anywhere.
  useEffect(() => {
    const opToets = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setZoekOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", opToets);
    return () => window.removeEventListener("keydown", opToets);
  }, []);

  const groepen: Array<{ titel: string; items: Item[] }> = [
    {
      titel: "Dagelijks",
      items: [
        { to: "/budget/overzicht", label: "Overzicht", icon: Home },
        { to: "/budget/transacties", label: "Transacties", icon: ArrowLeftRight, teller: inTeDelen },
        { to: "/budget/potjes", label: "Potjes", icon: PiggyBank },
      ],
    },
    {
      titel: "Plannen",
      items: [
        { to: "/budget/doelen", label: "Doelen", icon: Target },
        { to: "/budget/vaste-lasten", label: "Vaste lasten", icon: Repeat },
        { to: "/budget/schulden", label: "Schulden", icon: HandCoins },
        { to: "/budget/verrekenen", label: "Verrekenen", icon: Handshake },
      ],
    },
    {
      titel: "Inzicht",
      items: [
        { to: "/budget/analyse", label: "Analyse", icon: ChartLine },
        { to: "/budget/ai", label: "Korda AI", icon: Sparkles, stip: aiNieuw },
        { to: "/budget/rekeningen", label: "Rekeningen", icon: Landmark },
      ],
    },
  ];

  return (
    <div className="kb-root flex min-h-screen bg-kb-bg text-kb-ink antialiased">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-kb-line bg-kb-surface px-3 py-4">
        <p className="px-3 text-[0.95rem] font-semibold tracking-tight">
          Korda<span className="text-kb-accent">Budget</span>
        </p>
        <div className="mt-4">
          <HuishoudenKiezer huishoudens={huishoudens} actief={actief} onKies={kies} />
        </div>
        <button
          type="button"
          onClick={() => setZoekOpen(true)}
          aria-keyshortcuts="Control+K"
          className="mt-3 flex items-center gap-2.5 rounded-xl border border-kb-line bg-kb-bg px-3 py-2 text-sm text-kb-ink2 transition-colors hover:border-kb-line-strong hover:text-kb-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
        >
          <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span className="flex-1 text-left">Zoek…</span>
          <kbd className="rounded border border-kb-line-strong bg-kb-surface px-1.5 font-sans text-[0.68rem] font-medium">Ctrl K</kbd>
        </button>
        <nav className="mt-4 flex flex-1 flex-col gap-4 overflow-y-auto" aria-label="Hoofdmenu">
          {groepen.map((g) => (
            <div key={g.titel}>
              <p className="px-3 pb-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-kb-ink3">{g.titel}</p>
              <div className="flex flex-col gap-0.5">
                {g.items.map((item) => (
                  <MenuItem key={item.to} item={item} />
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="mt-4 space-y-2 border-t border-kb-line pt-4">
          <MenuItem item={{ to: "/budget/meer", label: "Instellingen", icon: Settings }} />
          <SyncRegel householdId={hhId} />
          <div className="flex items-center justify-between pl-3">
            <span className="text-xs text-kb-ink3">Bedragen</span>
            <OogKnop />
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
      <ZoekPalet
        open={zoekOpen}
        onOpenChange={setZoekOpen}
        householdId={hhId}
        paginas={[...groepen.flatMap((g) => g.items), { to: "/budget/meer", label: "Instellingen", icon: Settings }]}
      />
    </div>
  );
}
