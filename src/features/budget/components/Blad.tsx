// src/features/budget/components/Blad.tsx — the panel every form in KordaBudget uses: a bottom
// sheet on the phone, a panel that slides in from the right on a PC (the page stays in view).
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Drawer } from "vaul";
import { useIsPC } from "../lib/scherm";
import type { BudgetPot } from "../types";

export function Blad({
  open,
  onOpenChange,
  titel,
  beschrijving,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  titel: ReactNode;
  beschrijving?: ReactNode;
  children: ReactNode;
}) {
  const pc = useIsPC();
  const kop = (
    <>
      <Drawer.Title className="text-lg font-semibold tracking-tight">{titel}</Drawer.Title>
      {beschrijving ? (
        <Drawer.Description className="mt-1 text-sm text-kb-ink2">{beschrijving}</Drawer.Description>
      ) : (
        <Drawer.Description className="sr-only">{titel}</Drawer.Description>
      )}
    </>
  );

  if (pc)
    return (
      <Drawer.Root open={open} onOpenChange={onOpenChange} direction="right">
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-kb-ink/25" />
          <Drawer.Content className="kb-root fixed inset-y-0 right-0 z-50 flex w-[30rem] max-w-[92vw] flex-col border-l border-kb-line bg-kb-surface text-kb-ink shadow-[-24px_0_48px_-24px_rgba(23,24,28,0.25)] outline-none">
            <div className="flex items-start justify-between gap-4 border-b border-kb-line px-6 pb-4 pt-5">
              <div className="min-w-0">{kop}</div>
              <Drawer.Close
                aria-label="Sluiten"
                className="-mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-kb-ink2 transition-colors hover:bg-kb-sunk hover:text-kb-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
              >
                <X className="h-5 w-5" />
              </Drawer.Close>
            </div>
            <div className="flex-1 overflow-y-auto px-6 pb-6 pt-5">{children}</div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-kb-ink/40" />
        <Drawer.Content className="kb-root fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[94vh] w-full max-w-lg flex-col rounded-t-3xl bg-kb-surface text-kb-ink outline-none">
          <div className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-kb-line-strong" />
          <div className="overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4">
            {kop}
            <div className="mt-5">{children}</div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/** Pots as tappable chips; `null` means "not assigned". */
export function PotKiezer({
  potjes,
  waarde,
  onKies,
  metGeen = false,
}: {
  potjes: BudgetPot[];
  waarde: string | null;
  onKies: (id: string | null) => void;
  metGeen?: boolean;
}) {
  const chip = (actief: boolean) =>
    `flex min-h-[2.5rem] items-center gap-1.5 rounded-full border px-3 text-sm transition-colors ${
      actief
        ? "border-kb-accent bg-kb-accent-soft font-medium text-kb-accent-ink"
        : "border-kb-line-strong bg-white text-kb-ink hover:bg-kb-sunk"
    }`;
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup">
      {metGeen && (
        <button type="button" role="radio" aria-checked={waarde === null} onClick={() => onKies(null)} className={chip(waarde === null)}>
          Nog niet
        </button>
      )}
      {potjes.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={waarde === p.id}
          onClick={() => onKies(p.id)}
          className={chip(waarde === p.id)}
        >
          <span aria-hidden="true">{p.emoji}</span>
          {p.name}
        </button>
      ))}
    </div>
  );
}

/** Two-option toggle used for shared/personal, monthly/yearly, flexible/fixed. */
export function Wissel<T extends string>({
  opties,
  waarde,
  onChange,
}: {
  // Pass T explicitly (<Wissel<"a" | "b">>): with strict off, literal ids widen to string.
  opties: ReadonlyArray<{ id: T; titel: string; uitleg?: string }>;
  waarde: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className={`grid gap-2 ${opties.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {opties.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={waarde === o.id}
          onClick={() => onChange(o.id)}
          className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
            waarde === o.id ? "border-kb-accent bg-kb-accent-soft" : "border-kb-line-strong bg-white hover:bg-kb-sunk"
          }`}
        >
          <span className="block text-sm font-medium">{o.titel}</span>
          {o.uitleg && <span className="block text-xs text-kb-ink2">{o.uitleg}</span>}
        </button>
      ))}
    </div>
  );
}
