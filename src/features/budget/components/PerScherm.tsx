// src/features/budget/components/PerScherm.tsx — one route, two screens: the phone one or the PC one.
import type { ReactNode } from "react";
import { useIsPC } from "../lib/scherm";

export function PerScherm({ telefoon, pc }: { telefoon: ReactNode; pc: ReactNode }) {
  return <>{useIsPC() ? pc : telefoon}</>;
}
