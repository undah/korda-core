// src/pages/budget/BudgetAIGebruik.tsx — what Korda AI costs: tokens and dollars, per day and per kind.
import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Database, Loader2 } from "lucide-react";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { Kaart, Pagina, Sectie } from "@/features/budget/components/ui";
import { useAIGebruik } from "@/features/budget/hooks/useBudgetData";
import { AI_SOORT, cacheBesparing, dollar, tokens, vatGebruikSamen, type AISoort, type AITotaal } from "@/features/budget/lib/aiGebruik";

const opDag = (dag: string, opties: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("nl-NL", opties).format(new Date(`${dag}T12:00:00`));
const tijdstip = (iso: string) =>
  new Intl.DateTimeFormat("nl-NL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const alleTokens = (t: AITotaal) => t.input + t.schrijf + t.lees + t.uit;

export default function BudgetAIGebruik() {
  const { huishouden } = useOutletContext<BudgetOutletContext>();
  const { data, isLoading } = useAIGebruik(huishouden.household.id);
  // The bar being looked at (hover, focus or tap); null shows the 30-day total.
  const [gekozen, setGekozen] = useState<number | null>(null);
  const naam = new Map(huishouden.members.map((m) => [m.user_id, m.display_name]));

  if (isLoading) {
    return (
      <Pagina titel="Korda AI-gebruik" terug={{ naar: "/budget/meer", label: "Meer" }}>
        <Kaart className="flex max-w-2xl items-center gap-3 px-4 py-5 text-sm text-kb-ink2">
          <Loader2 className="h-4 w-4 animate-spin text-kb-accent" /> Even optellen…
        </Kaart>
      </Pagina>
    );
  }

  if (!data || data.ontbreekt) {
    return (
      <Pagina titel="Korda AI-gebruik" terug={{ naar: "/budget/meer", label: "Meer" }}>
        <Kaart className="flex max-w-2xl items-start gap-3 px-4 py-4 text-sm text-kb-ink2">
          <Database className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Het gebruik wordt nog niet bijgehouden. Draai eerst <code className="text-kb-ink">supabase/budget_ai_gebruik.sql</code> in de
            Supabase SQL Editor; vanaf dan komt elke vraag, elk inzicht en elke indeelronde hier te staan.
          </span>
        </Kaart>
      </Pagina>
    );
  }

  const s = vatGebruikSamen(data.dagen);
  const hoogste = Math.max(...s.laatste30.map((d) => d.kosten), 0);
  const totaal30 = s.laatste30.reduce((som, d) => som + d.kosten, 0);
  const vragen30 = s.laatste30.reduce((som, d) => som + d.keer, 0);
  const dag = gekozen !== null ? s.laatste30[gekozen] : null;
  const besparing = cacheBesparing(s.dezeMaand);
  const tokenRegels = [
    { naam: "Nieuwe input", uitleg: "Feiten, vraag en zoekresultaten die nog niet in de cache stonden", aantal: s.dezeMaand.input },
    { naam: "Uit de cache gelezen", uitleg: "Dezelfde feiten opnieuw, voor een fractie van de prijs", aantal: s.dezeMaand.lees },
    { naam: "In de cache gezet", uitleg: "Iets duurder dan gewone input, de eerste keer", aantal: s.dezeMaand.schrijf },
    { naam: "Output", uitleg: "Antwoorden, inclusief het nadenken ervoor", aantal: s.dezeMaand.uit },
  ];
  const grootsteToken = Math.max(...tokenRegels.map((r) => r.aantal), 1);

  return (
    <Pagina titel="Korda AI-gebruik" terug={{ naar: "/budget/meer", label: "Meer" }}>
      <div className="max-w-2xl space-y-6">
        <Kaart className="p-5">
          <p className="text-sm text-kb-ink2">Deze maand, geschat</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{dollar(s.dezeMaand.kosten)}</p>
          <p className="mt-1 text-sm text-kb-ink2">
            {s.perSoort.vraag.keer} {s.perSoort.vraag.keer === 1 ? "vraag" : "vragen"}
            {s.perVraag !== null && <> · gemiddeld {dollar(s.perVraag)} per vraag</>} · {tokens(alleTokens(s.dezeMaand))} tokens
          </p>
          <p className="mt-1 text-sm text-kb-ink2">Vorige maand {dollar(s.vorigeMaand.kosten)}</p>
        </Kaart>

        <Sectie titel="Kosten per dag" aside={<span className="text-xs text-kb-ink2">laatste 30 dagen</span>}>
          <Kaart className="p-4">
            {/* What the chosen bar says; without one, the 30-day total. Works with touch, hover and keys. */}
            <p className="min-h-[2.5rem] text-sm" aria-live="polite">
              {dag ? (
                <>
                  <span className="font-medium">{opDag(dag.dag, { weekday: "long", day: "numeric", month: "long" })}</span>
                  <span className="block text-kb-ink2">
                    {dollar(dag.kosten)} · {dag.keer}× Korda AI · {tokens(alleTokens(dag))} tokens
                  </span>
                </>
              ) : (
                <>
                  <span className="font-medium">
                    {dollar(totaal30)} in 30 dagen{hoogste > 0 && <span className="font-normal text-kb-ink2"> · duurste dag {dollar(hoogste)}</span>}
                  </span>
                  <span className="block text-kb-ink2">
                    {vragen30} keer Korda AI aan het werk · tik op een dag voor de details
                  </span>
                </>
              )}
            </p>
            <div
              className="mt-3 grid h-32 items-end gap-[2px]"
              style={{ gridTemplateColumns: "repeat(30, minmax(0, 1fr))" }}
              role="list"
              aria-label="Kosten per dag, laatste 30 dagen"
              onMouseLeave={() => setGekozen(null)}
            >
              {s.laatste30.map((d, i) => {
                const hoog = hoogste > 0 ? Math.max((d.kosten / hoogste) * 100, d.kosten > 0 ? 3 : 0) : 0;
                const label = `${opDag(d.dag, { weekday: "long", day: "numeric", month: "long" })}: ${dollar(d.kosten)}, ${d.keer} keer`;
                // The whole column is the target, not just the bar: a quiet day is still easy to tap.
                return (
                  <div key={d.dag} role="listitem" className="h-full">
                    <button
                      type="button"
                      aria-label={label}
                      onMouseEnter={() => setGekozen(i)}
                      onFocus={() => setGekozen(i)}
                      onBlur={() => setGekozen(null)}
                      // Not a toggle: a tap fires the hover first, so toggling would undo it at once.
                      onClick={() => setGekozen(i)}
                      className="flex h-full w-full flex-col justify-end outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
                    >
                      <span
                        className={`block w-full rounded-t-[4px] transition-colors ${gekozen === null || gekozen === i ? "bg-kb-accent" : "bg-kb-accent/30"}`}
                        style={{ height: `${hoog}%` }}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex justify-between border-t border-kb-line pt-1.5 text-xs text-kb-ink3">
              <span>{opDag(s.laatste30[0].dag, { day: "numeric", month: "short" })}</span>
              <span>{opDag(s.laatste30[15].dag, { day: "numeric", month: "short" })}</span>
              <span>vandaag</span>
            </div>
          </Kaart>
        </Sectie>

        <Sectie titel="Per soort" aside={<span className="text-xs text-kb-ink2">deze maand</span>}>
          <Kaart className="divide-y divide-kb-line overflow-hidden">
            {(Object.keys(AI_SOORT) as AISoort[]).map((k) => {
              const t = s.perSoort[k];
              return (
                <div key={k} className="flex items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{AI_SOORT[k].naam}</span>
                    <span className="block text-xs text-kb-ink2">{AI_SOORT[k].uitleg}</span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    <span className="block text-sm font-medium">{dollar(t.kosten)}</span>
                    <span className="block text-xs text-kb-ink2">
                      {t.keer}× · {tokens(alleTokens(t))} tokens
                      {k === "vraag" && t.aanroepen > t.keer && <> · {t.aanroepen} aanroepen</>}
                    </span>
                  </span>
                </div>
              );
            })}
          </Kaart>
        </Sectie>

        <Sectie titel="Tokens" aside={<span className="text-xs text-kb-ink2">deze maand</span>}>
          <Kaart className="divide-y divide-kb-line overflow-hidden">
            {tokenRegels.map((r) => (
              <div key={r.naam} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium">{r.naam}</span>
                  <span className="shrink-0 tabular-nums">{tokens(r.aantal)}</span>
                </div>
                <p className="text-xs text-kb-ink2">{r.uitleg}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-kb-accent-soft">
                  <div className="h-full rounded-full bg-kb-accent" style={{ width: `${(r.aantal / grootsteToken) * 100}%` }} />
                </div>
              </div>
            ))}
            {besparing > 0.001 && (
              <p className="px-4 py-3 text-xs text-kb-ink2">De cache scheelde deze maand ongeveer {dollar(besparing)}.</p>
            )}
          </Kaart>
        </Sectie>

        <Sectie titel="Laatste keren">
          {data.recent.length === 0 ? (
            <Kaart className="px-4 py-5 text-sm text-kb-ink2">Nog niets bijgehouden. Stel Korda AI een vraag en hij verschijnt hier.</Kaart>
          ) : (
            <Kaart className="divide-y divide-kb-line overflow-hidden">
              {data.recent.map((r) => (
                <div key={r.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm">
                      {AI_SOORT[r.soort]?.een ?? r.soort}
                      {r.user_id && naam.get(r.user_id) ? <span className="text-kb-ink2"> · {naam.get(r.user_id)}</span> : null}
                    </span>
                    <span className="block text-xs text-kb-ink2">
                      {tijdstip(r.at)} · {tokens(r.input_tokens + r.cache_read_tokens + r.cache_write_tokens)} in, {tokens(r.output_tokens)} uit
                      {r.aanroepen > 1 && <> · {r.aanroepen} aanroepen</>}
                      {!r.model.startsWith("claude-opus-5-5") && <> · {r.model}</>}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-medium tabular-nums">{dollar(r.kosten_usd)}</span>
                </div>
              ))}
            </Kaart>
          )}
        </Sectie>

        <p className="px-1 text-xs text-kb-ink3">
          Een schatting in dollars, zoals Anthropic factureert, tegen de prijs van het moment ($4 per miljoen tokens input, $20 output,
          $0,20 uit de cache). Je factuur bij Anthropic is leidend.
        </p>
      </div>
    </Pagina>
  );
}
