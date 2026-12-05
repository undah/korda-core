// src/pages/budget/pc/BudgetVerrekenenPC.tsx — settling up on a PC: the balance and the transfer,
// who paid what month by month, the split key, and everything settled before.
import { useMemo, useState, type PointerEvent } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { toast } from "sonner";
import { ArrowRight, Handshake, Trash2, UserPlus } from "lucide-react";
import { useAuth } from "@/auth/AuthProvider";
import { useBedragen } from "@/features/budget/components/Bedrag";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { KaartKop, PCPagina, TD, TH } from "@/features/budget/components/pc/PCPagina";
import { asLabel, mooiMax } from "@/features/budget/lib/grafiek";
import { Avatars, Kaart, Knop, foutTekst } from "@/features/budget/components/ui";
import {
  useGedeeldBetaald,
  useRekeningen,
  useVerreken,
  useVerrekeningen,
  useVerwijderVerrekening,
  useZetGezamenlijk,
} from "@/features/budget/hooks/useBudgetData";
import { useGedeeldPerMaand } from "@/features/budget/hooks/usePlannen";
import { huidigeMaand, korteMaand } from "@/features/budget/lib/budget";
import { overboekingen, verrekenSaldi } from "@/features/budget/lib/inzicht";
import type { BudgetMember } from "@/features/budget/types";
import { Verdeelsleutel } from "../BudgetVerrekenen";

const datum = (iso: string) => new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
/** One shade of the accent per person: people are categories here, never status. */
const KLEUREN = ["#3d3bd4", "#aeadee", "#2c2aa8", "#6563dc"];
const MAANDEN = 6;

export default function BudgetVerrekenenPC() {
  const { huishouden } = useOutletContext<BudgetOutletContext>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const hhId = huishouden.household.id;
  const { euro } = useBedragen();
  const { data: betaald } = useGedeeldBetaald(hhId);
  const { data: verrekeningen = [] } = useVerrekeningen(hhId);
  const { data: rekeningen = [] } = useRekeningen(hhId);
  const verreken = useVerreken();
  const verwijder = useVerwijderVerrekening();
  const zetJoint = useZetGezamenlijk();
  const leden = huishouden.members;
  const naam = (id: string) => leden.find((l) => l.user_id === id)?.display_name ?? "Iemand";

  const saldi = useMemo(
    () => verrekenSaldi(leden, betaald?.perPersoon ?? {}, betaald?.totaal ?? 0, verrekeningen),
    [leden, betaald, verrekeningen],
  );
  const advies = overboekingen(saldi);
  const eigenRekeningen = rekeningen.filter((r) => r.owner_id === user?.id && r.provider !== "handmatig");

  if (leden.length < 2) {
    return (
      <PCPagina boven="Plannen" titel="Verrekenen">
        <Kaart className="mt-8 px-6 py-14 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-kb-accent-soft text-kb-accent-ink">
            <Handshake className="h-6 w-6" />
          </div>
          <p className="mt-4 text-lg font-semibold tracking-tight">Verrekenen doe je met z'n tweeën</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-kb-ink2">
            Nodig je partner uit. Dan houdt de app bij wie wat voor het huishouden betaalde, en wie wie nog iets terug moet
            geven.
          </p>
          <Knop className="mt-6" onClick={() => navigate("/budget/meer")}>
            <UserPlus className="h-4 w-4" /> Partner uitnodigen
          </Knop>
        </Kaart>
      </PCPagina>
    );
  }

  return (
    <PCPagina boven="Plannen" titel="Verrekenen" sub="Uitgaven in gedeelde potjes, betaald van ieders eigen rekening.">
      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:items-stretch">
        <section className="flex flex-col justify-between rounded-2xl bg-kb-ink px-6 py-6 text-white" aria-label="Stand">
          {advies.length === 0 ? (
            <div>
              <p className="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-white/70">Stand</p>
              <p className="mt-2 text-3xl font-semibold tracking-tight">Jullie staan quitte</p>
              <p className="mt-2 text-sm text-white/70">Niemand hoeft iets over te maken.</p>
            </div>
          ) : (
            advies.map((a) => {
              const ikBetaal = a.van.userId === user?.id;
              const ikKrijg = a.naar.userId === user?.id;
              return (
                <div key={a.van.userId + a.naar.userId}>
                  <p className="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-white/70">Voorstel</p>
                  <p className="mt-2 text-sm text-white/80">
                    {ikBetaal
                      ? `Jij maakt over aan ${a.naar.naam}`
                      : ikKrijg
                        ? `${a.van.naam} maakt aan jou over`
                        : `${a.van.naam} maakt over aan ${a.naar.naam}`}
                  </p>
                  <p className="mt-1 text-[2.75rem] font-semibold leading-none tracking-tight tabular-nums">{euro(a.bedrag)}</p>
                  <button
                    type="button"
                    disabled={verreken.isPending}
                    onClick={async () => {
                      try {
                        await verreken.mutateAsync({ householdId: hhId, van: a.van.userId, naar: a.naar.userId, bedrag: a.bedrag });
                        toast.success("Verrekend — jullie staan weer quitte");
                      } catch (err) {
                        toast.error(foutTekst(err));
                      }
                    }}
                    className="mt-5 inline-flex min-h-[2.75rem] items-center gap-2 rounded-xl bg-white px-4 text-sm font-medium text-kb-ink hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-kb-ink disabled:opacity-60"
                  >
                    <Handshake className="h-4 w-4" /> Is overgemaakt
                  </button>
                </div>
              );
            })
          )}
          <p className="mt-6 text-xs text-white/60">
            Sinds het begin van het huishouden: {euro(betaald?.totaal ?? 0)} aan gedeelde potjes, min wat al verrekend is.
          </p>
        </section>

        <Kaart className="overflow-hidden">
          <div className="px-5 pb-2 pt-4">
            <KaartKop titel="Wie betaalde wat" aside="Plus: krijgt nog geld terug · min: moet nog iets overmaken" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-kb-line">
                  <th className={`${TH} pl-5 text-left`}>Wie</th>
                  <th className={`${TH} text-right`}>Betaalde</th>
                  <th className={`${TH} text-right`}>Aandeel</th>
                  <th className={`${TH} pr-5 text-right`}>Stand</th>
                </tr>
              </thead>
              <tbody>
                {saldi.map((s) => (
                  <tr key={s.userId} className="border-b border-kb-sunk last:border-0">
                    <td className="py-3 pl-5 pr-3">
                      <span className="flex items-center gap-2.5">
                        <Avatars leden={leden.filter((l) => l.user_id === s.userId)} />
                        <span className="font-medium">
                          {s.naam}
                          {s.userId === user?.id && <span className="font-normal text-kb-ink2"> (jij)</span>}
                        </span>
                      </span>
                    </td>
                    <td className={`${TD} text-right`}>{euro(s.betaald)}</td>
                    <td className={`${TD} text-right text-kb-ink2`}>{euro(s.aandeel)}</td>
                    <td
                      className={`${TD} pr-5 text-right font-semibold ${s.saldo > 0.005 ? "text-kb-good-ink" : s.saldo < -0.005 ? "text-kb-crit-ink" : "text-kb-ink2"}`}
                    >
                      {s.saldo > 0.005 ? "+" : s.saldo < -0.005 ? "−" : ""}
                      {euro(Math.abs(s.saldo))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Kaart>
      </div>

      <PerMaandKaart householdId={hhId} leden={leden} ikId={user?.id} />

      <div className="mt-5 grid gap-5 lg:grid-cols-2 lg:items-start">
        <Verdeelsleutel householdId={hhId} />
        {eigenRekeningen.length > 0 && (
          <section>
            <h2 className="mb-2.5 px-1 text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">Gezamenlijke rekening</h2>
            <Kaart className="divide-y divide-kb-line overflow-hidden">
              {eigenRekeningen.map((r) => (
                <label key={r.id} className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-kb-sunk/40">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{r.name}</span>
                    <span className="block text-xs text-kb-ink2">Betalingen hiervan zijn van jullie samen en tellen niet mee bij verrekenen.</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={r.is_joint}
                    onChange={(e) => zetJoint.mutate({ id: r.id, isJoint: e.target.checked }, { onError: (err) => toast.error(foutTekst(err)) })}
                    className="h-5 w-5 accent-kb-accent"
                    aria-label={`${r.name} is een gezamenlijke rekening`}
                  />
                </label>
              ))}
            </Kaart>
          </section>
        )}
      </div>

      <Kaart className="mt-5 overflow-hidden">
        <div className="px-5 pb-2 pt-4">
          <KaartKop titel="Eerder verrekend" aside={verrekeningen.length > 0 ? `${verrekeningen.length}× · samen ${euro(verrekeningen.reduce((s, v) => s + v.amount, 0))}` : undefined} />
        </div>
        {verrekeningen.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-kb-ink2">Nog niets verrekend. Als iemand iets overmaakt, klik je hierboven op Is overgemaakt.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-kb-line">
                  <th className={`${TH} pl-5 text-left`}>Datum</th>
                  <th className={`${TH} text-left`}>Van → naar</th>
                  <th className={`${TH} text-left`}>Notitie</th>
                  <th className={`${TH} text-left`}>Vastgelegd door</th>
                  <th className={`${TH} text-right`}>Bedrag</th>
                  <th className={`${TH} pr-5`}>
                    <span className="sr-only">Acties</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {verrekeningen.map((v) => (
                  <tr key={v.id} className="border-b border-kb-sunk last:border-0">
                    <td className={`${TD} pl-5 text-kb-ink2`}>{datum(v.created_at)}</td>
                    <td className="px-2.5 py-3">
                      {naam(v.from_user)} <ArrowRight className="inline h-3.5 w-3.5 text-kb-ink3" aria-label="aan" /> {naam(v.to_user)}
                    </td>
                    <td className="max-w-[16rem] truncate px-2.5 py-3 text-kb-ink2">{v.note ?? "—"}</td>
                    <td className="px-2.5 py-3 text-kb-ink2">{v.created_by === user?.id ? "Jij" : naam(v.created_by)}</td>
                    <td className={`${TD} text-right font-medium`}>{euro(v.amount)}</td>
                    <td className="py-2 pl-2.5 pr-5 text-right">
                      {v.created_by === user?.id && (
                        <button
                          type="button"
                          aria-label={`Verrekening van ${datum(v.created_at)} weghalen`}
                          onClick={() => verwijder.mutate(v.id, { onError: (e) => toast.error(foutTekst(e)) })}
                          className="rounded-lg p-1.5 text-kb-ink3 hover:bg-kb-sunk hover:text-kb-crit-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Kaart>
    </PCPagina>
  );
}

const B = 720;
const H = 220;
const M = { l: 46, r: 10, t: 14, b: 26 };

/** Who paid what for the shared pots, month by month, against each person's share. */
function PerMaandKaart({ householdId, leden, ikId }: { householdId: string; leden: BudgetMember[]; ikId?: string }) {
  const { euro, euroRond, verborgen } = useBedragen();
  const { data: rijen = [], isLoading } = useGedeeldPerMaand(householdId, huidigeMaand(), MAANDEN);
  const [hover, setHover] = useState<number | null>(null);
  const per = useMemo(() => rijen.map((r) => ({ ...r, saldi: verrekenSaldi(leden, r.perPersoon, r.totaal, []) })), [rijen, leden]);
  const top = mooiMax(Math.max(1, ...rijen.flatMap((r) => leden.map((l) => r.perPersoon[l.user_id] ?? 0))) * 1.05);
  const groep = (B - M.l - M.r) / Math.max(1, rijen.length);
  const balk = Math.min(28, (groep * 0.7) / Math.max(1, leden.length));
  const y = (v: number) => M.t + (1 - Math.max(0, v) / top) * (H - M.t - M.b);
  const totaal = rijen.reduce((s, r) => s + r.totaal, 0);

  const samenvatting =
    `Gedeelde uitgaven per persoon, laatste ${MAANDEN} maanden: ` +
    leden.map((l) => `${l.display_name} ${euroRond(rijen.reduce((s, r) => s + (r.perPersoon[l.user_id] ?? 0), 0))}`).join(", ") +
    ".";

  const beweeg = (e: PointerEvent<SVGSVGElement>) => {
    const vak = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - vak.left) / vak.width) * B;
    const i = Math.floor((px - M.l) / groep);
    setHover(i >= 0 && i < rijen.length ? i : null);
  };

  return (
    <Kaart className="mt-5 p-5">
      <KaartKop
        titel={`Wie betaalde wat, per maand`}
        aside={
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            {leden.map((l, i) => (
              <span key={l.user_id} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: KLEUREN[i % KLEUREN.length] }} aria-hidden="true" /> {l.display_name}
              </span>
            ))}
          </span>
        }
      />
      {!isLoading && totaal <= 0.005 ? (
        <p className="mt-3 text-sm text-kb-ink2">De laatste {MAANDEN} maanden is er niets uit gedeelde potjes betaald van een eigen rekening.</p>
      ) : (
        <div className="mt-3 grid gap-5 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="relative min-w-0">
            <svg
              viewBox={`0 0 ${B} ${H}`}
              className="h-auto w-full touch-none select-none"
              role="img"
              aria-label={samenvatting}
              onPointerMove={beweeg}
              onPointerLeave={() => setHover(null)}
            >
              {[0, 0.5, 1].map((f) => (
                <g key={f}>
                  <line x1={M.l} x2={B - M.r} y1={y(f * top)} y2={y(f * top)} stroke="#ecebe5" />
                  {!verborgen && (
                    <text x={M.l - 6} y={y(f * top) + 3.5} fontSize="10.5" fill="#7c7e85" textAnchor="end">
                      {asLabel(f * top)}
                    </text>
                  )}
                </g>
              ))}
              {rijen.map((r, k) => {
                const midden = M.l + (k + 0.5) * groep;
                const start = midden - (balk * leden.length) / 2;
                return (
                  <g key={`${r.maand.year}-${r.maand.month}`} opacity={hover === null || hover === k ? 1 : 0.55}>
                    {leden.map((l, i) => {
                      const v = r.perPersoon[l.user_id] ?? 0;
                      return (
                        <rect
                          key={l.user_id}
                          x={start + i * balk + 1}
                          y={y(v)}
                          width={Math.max(1, balk - 2)}
                          height={Math.max(0, y(0) - y(v))}
                          rx="2"
                          fill={KLEUREN[i % KLEUREN.length]}
                        />
                      );
                    })}
                    <text x={midden} y={H - 8} fontSize="10.5" fill="#7c7e85" textAnchor="middle">
                      {korteMaand(r.maand)}
                    </text>
                  </g>
                );
              })}
              <line x1={M.l} x2={B - M.r} y1={y(0)} y2={y(0)} stroke="#d3d2cb" />
            </svg>
            {hover !== null && per[hover] && (
              <div
                className="pointer-events-none absolute top-0 z-10 w-52 rounded-xl border border-kb-line bg-kb-surface px-3 py-2 text-xs shadow-[0_8px_24px_-12px_rgba(23,24,28,0.35)]"
                style={{
                  left: `${((M.l + (hover + 0.5) * groep) / B) * 100}%`,
                  transform: hover >= rijen.length / 2 ? "translateX(calc(-100% - 14px))" : "translateX(14px)",
                }}
              >
                <p className="font-semibold capitalize">
                  {korteMaand(per[hover].maand)} {per[hover].maand.year}
                </p>
                {per[hover].saldi.map((s) => (
                  <p key={s.userId} className="mt-0.5 flex justify-between gap-2">
                    <span className="text-kb-ink2">{s.naam}</span>
                    <span className="tabular-nums">
                      {euroRond(s.betaald)} <span className="text-kb-ink3">/ {euroRond(s.aandeel)}</span>
                    </span>
                  </p>
                ))}
                <p className="mt-1 border-t border-kb-line pt-1 text-kb-ink2">Betaald / aandeel</p>
              </div>
            )}
          </div>

          <div className="min-w-0 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-kb-line">
                  <th className={`${TH} pl-0 text-left`}>Maand</th>
                  {leden.map((l) => (
                    <th key={l.user_id} className={`${TH} text-right`}>
                      {l.display_name}
                    </th>
                  ))}
                  <th className={`${TH} pr-0 text-right`} title="Wat er die maand bij jouw stand kwam">
                    Verschil
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...per].reverse().map((r) => {
                  const eerste = r.saldi.find((s) => s.userId === ikId) ?? r.saldi[0];
                  return (
                    <tr key={`${r.maand.year}-${r.maand.month}`} className="border-b border-kb-sunk last:border-0">
                      <td className="py-2 pr-2 capitalize text-kb-ink2">
                        {korteMaand(r.maand)} {r.maand.year}
                      </td>
                      {r.saldi.map((s) => (
                        <td key={s.userId} className={`${TD} py-2 text-right`}>
                          {euroRond(s.betaald)}
                        </td>
                      ))}
                      <td className={`${TD} py-2 pr-0 text-right ${Math.abs(eerste?.saldo ?? 0) < 0.5 ? "text-kb-ink3" : ""}`}>
                        {eerste && Math.abs(eerste.saldo) >= 0.5
                          ? `${eerste.naam} ${eerste.saldo > 0 ? "+" : "−"}${euro(Math.abs(eerste.saldo))}`
                          : "gelijk"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-kb-ink2">
              Verschil: hoeveel {leden.find((l) => l.user_id === ikId)?.display_name ?? leden[0]?.display_name} die maand meer (+) of minder (−) betaalde dan het eigen aandeel.
            </p>
          </div>
        </div>
      )}
    </Kaart>
  );
}
