// src/features/budget/lib/scherm.ts — which KordaBudget you get: the phone app or the PC one.
// Phones and tablets get the quick-check layout; from this width on, the PC
// layout built for looking deeper. One switch, so every screen agrees.
import { useSyncExternalStore } from "react";

export const PC_VANAF = 1024;
const VRAAG = `(min-width: ${PC_VANAF}px)`;

function luister(melding: () => void) {
  const mq = window.matchMedia?.(VRAAG);
  mq?.addEventListener?.("change", melding);
  return () => mq?.removeEventListener?.("change", melding);
}

const isPC = () => window.matchMedia?.(VRAAG).matches ?? false;

/** True on a screen wide enough for the PC layout; follows window resizes. */
export function useIsPC() {
  return useSyncExternalStore(luister, isPC, () => false);
}
