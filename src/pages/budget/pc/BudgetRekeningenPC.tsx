// src/pages/budget/pc/BudgetRekeningenPC.tsx — every bank account in one table on a PC: whose it
// is, who sees it, how current it is, and what to do about it. Linking ING works as on the phone.
import { Fragment, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Landmark,
  Link2Off,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { useAuth } from "@/auth/AuthProvider";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { KaartKop, PCPagina, TD, TH } from "@/features/budget/components/pc/PCPagina";
import { Kaart, Knop, foutTekst } from "@/features/budget/components/ui";
import {
  useBankBijwerken,
  useKoppelBank,
  useMijnToegang,
  useOntkoppel,
  useRekeningen,
  useZetGezamenlijk,
  useZetZichtbaarheid,
  type MijnToegang,
} from "@/features/budget/hooks/useBudgetData";
import { koppelStatus, type KoppelStatus } from "@/features/budget/lib/analysePlannen";
import type { BudgetAccount } from "@/features/budget/types";

const datum = (iso: string) => new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

function geleden(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  const rtf = new Intl.RelativeTimeFormat("nl-NL", { numeric: "auto" });
  if (min < 1) return "zojuist";
  if (min < 60) return rtf.format(-min, "minute");
  if (min < 60 * 24) return rtf.format(-Math.round(min / 60), "hour");
  return rtf.format(-Math.round(min / 1440), "day");
}

/** NL42INGB0119028255 -> NL42 •••• 8255 */
const korteIban = (iban: string | null) => (iban ? `${iban.slice(0, 4)} •••• ${iban.slice(-4)}` : null);

export default function BudgetRekeningenPC() {
  const { huishouden } = useOutletContext<BudgetOutletContext>();
  const { user } = useAuth();
  const hhId = huishouden.household.id;
  const { data: rekeningen = [], isLoading } = useRekeningen(hhId);
  const koppel = useKoppelBank();
  const bijwerken = useBankBijwerken();
  const { data: mijnToegang = {} } = useMijnToegang(hhId);
  const heeftPartner = huishouden.members.length > 1;

  const bank = rekeningen.filter((r) => r.provider === "enable_banking");
  const eigen = bank.filter((r) => r.owner_id === user?.id);
  const vanAnderen = bank.filter((r) => r.owner_id !== user?.id);
  const naamVan = (id: string) => huishouden.members.find((m) => m.user_id === id)?.display_name ?? "Partner";
  const statussen = new Map(bank.map((r) => [r.id, koppelStatus(r, mijnToegang[r.id], r.owner_id === user?.id)]));
  const aandacht = eigen.filter((r) => statussen.get(r.id)!.soort !== "ok").length;

  const start = () => koppel.mutate(hhId, { onError: (e) => toast.error(foutTekst(e)) });

  const werkBij = async () => {
    try {
      const u = await bijwerken.mutateAsync({ householdId: hhId });
      if (u.fouten.length) toast.error(u.fouten[0].fout);
      else toast.success(u.nieuw ? `${u.nieuw} nieuwe transacties` : "Alles is bij");
    } catch (e) {
      toast.error(foutTekst(e));
    }
  };

  return (
    <PCPagina
      boven="Inzicht"
      titel="Rekeningen"
      sub={
        bank.length > 0
          ? `${bank.length} ${bank.length === 1 ? "rekening" : "rekeningen"} gekoppeld${aandacht > 0 ? ` · ${aandacht} vragen aandacht` : ""}`
          : "Koppel je ING-rekening, dan komen je uitgaven vanzelf binnen."
      }
      actie={
        eigen.length > 0 ? (
          <>
            <Knop variant="rustig" onClick={werkBij} disabled={bijwerken.isPending}>
              <RefreshCw className={`h-4 w-4 ${bijwerken.isPending ? "animate-spin" : ""}`} /> Bijwerken
            </Knop>
            <Knop onClick={start} disabled={koppel.isPending}>
              {koppel.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Landmark className="h-4 w-4" />}
              Opnieuw of nog een rekening koppelen
            </Knop>
          </>
        ) : undefined
      }
    >
      {!isLoading && eigen.length === 0 && (
        <Kaart className="mt-6 grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
          <div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-kb-accent-soft text-kb-accent-ink">
              <Landmark className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-lg font-semibold">Koppel je ING-rekening</h2>
            <p className="mt-1 text-sm text-kb-ink2">
              Dan komen je uitgaven vanzelf binnen en hoef je niets over te typen. Je logt in bij ING en kiest daar zelf
              welke rekeningen KordaBudget mag lezen.
            </p>
            <Knop className="mt-5" onClick={start} disabled={koppel.isPending}>
              {koppel.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Landmark className="h-4 w-4" />}
              ING koppelen
            </Knop>
          </div>
          <ul className="space-y-2.5 rounded-xl bg-kb-bg p-5 text-sm">
            {[
              "Alleen lezen: er kan nooit geld af",
              "Je toestemming loopt na een half jaar af, en je kunt hem altijd intrekken",
              "Nieuwe rekeningen staan op privé tot jij ze deelt",
            ].map((t) => (
              <li key={t} className="flex gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-kb-good-ink" /> {t}
              </li>
            ))}
          </ul>
        </Kaart>
      )}

      {bank.length > 0 && (
        <Kaart className="mt-6 overflow-hidden">
          <div className="px-5 pb-2 pt-4">
            <KaartKop
              titel="Alle rekeningen"
              aside={heeftPartner ? "Privé: je partner ziet alleen wat in gedeelde potjes valt" : "Nodig je partner uit om te kiezen wat je deelt"}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] border-collapse text-sm">
              <thead>
                <tr className="border-b border-kb-line">
                  <th className={`${TH} pl-5 text-left`}>Rekening</th>
                  <th className={`${TH} text-left`}>Van</th>
                  <th className={`${TH} text-left`}>Partner ziet</th>
                  <th className={`${TH} text-center`} title="Van jullie samen; telt niet mee bij verrekenen">
                    Gezamenlijk
                  </th>
                  <th className={`${TH} text-left`}>Bijgewerkt</th>
                  <th className={`${TH} text-left`}>Toestemming</th>
                  <th className={`${TH} pr-5 text-right`}>
                    <span className="sr-only">Acties</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {eigen.map((r) => (
                  <EigenRij key={r.id} rekening={r} status={statussen.get(r.id)!} heeftPartner={heeftPartner} onOpnieuw={start} bezig={koppel.isPending} />
                ))}
                {vanAnderen.map((r) => (
                  <AnderRij
                    key={r.id}
                    rekening={r}
                    naam={naamVan(r.owner_id)}
                    toegang={mijnToegang[r.id]}
                    status={statussen.get(r.id)!}
                    onKoppel={start}
                    bezig={koppel.isPending}
                  />
                ))}
              </tbody>
            </table>
          </div>
          {eigen.length > 0 && (
            <p className="border-t border-kb-line px-5 py-3 text-xs text-kb-ink2">
              Opnieuw koppelen haalt ook oudere transacties op, tot twee jaar terug als ING dat toestaat. Wat er al staat
              blijft staan.
            </p>
          )}
        </Kaart>
      )}

      <p className="mt-5 px-1 text-xs text-kb-ink2">
        De koppeling loopt via Enable Banking, een erkende dienst voor het lezen van bankgegevens. Lees hoe we met je
        gegevens omgaan in de{" "}
        <Link to="/budget/privacy" className="underline">
          privacyverklaring
        </Link>
        .
      </p>
    </PCPagina>
  );
}

/** Status in words, with an icon: never colour alone. */
function StatusCel({ status, bijgewerkt }: { status: KoppelStatus; bijgewerkt?: boolean }) {
  if (status.soort === "ok")
    return (
      <span className="inline-flex items-center gap-1.5 text-kb-ink2">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-kb-good-ink" />
        {status.geldigTot ? `tot ${datum(status.geldigTot)}` : bijgewerkt ? "gekoppeld" : "—"}
      </span>
    );
  if (status.soort === "via_ander")
    return <span className="text-kb-ink3">via de eigenaar</span>;
  const [Icoon, kleur] = status.soort === "verloopt" ? [AlertTriangle, "text-kb-warn-ink"] : [AlertOctagon, "text-kb-crit-ink"];
  return (
    <span className={`inline-flex max-w-[16rem] items-start gap-1.5 whitespace-normal ${kleur}`}>
      <Icoon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>
        <span className="font-semibold">{status.soort === "verloopt" ? "Verloopt bijna" : status.soort === "los" ? "Ontkoppeld" : "Fout bij bijwerken"}</span>
        <span className="block text-xs">{status.melding}</span>
      </span>
    </span>
  );
}

function RekeningNaam({ r, eigen }: { r: BudgetAccount; eigen: boolean }) {
  return (
    <span className="flex items-center gap-3">
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${eigen ? "bg-kb-accent-soft text-kb-accent-ink" : "bg-kb-sunk text-kb-ink2"}`}
      >
        {eigen ? <Landmark className="h-4 w-4" /> : <Users className="h-4 w-4" />}
      </span>
      <span className="min-w-0">
        <span className="block max-w-[18rem] truncate font-medium" title={r.name}>{r.name}</span>
        {korteIban(r.iban) && <span className="block text-xs text-kb-ink3">{korteIban(r.iban)}</span>}
      </span>
    </span>
  );
}

function EigenRij({
  rekening: r,
  status,
  heeftPartner,
  onOpnieuw,
  bezig,
}: {
  rekening: BudgetAccount;
  status: KoppelStatus;
  heeftPartner: boolean;
  onOpnieuw: () => void;
  bezig: boolean;
}) {
  const zichtbaarheid = useZetZichtbaarheid();
  const gezamenlijk = useZetGezamenlijk();
  const ontkoppel = useOntkoppel();
  const [bevestig, setBevestig] = useState<"ontkoppelen" | "verwijderen" | null>(null);
  const gekoppeld = !!r.link_id;

  const doe = async (verwijderen: boolean) => {
    try {
      await ontkoppel.mutateAsync({ accountId: r.id, verwijderen });
      toast.success(verwijderen ? `${r.name} verwijderd` : `${r.name} ontkoppeld`);
      setBevestig(null);
    } catch (e) {
      toast.error(foutTekst(e));
    }
  };

  return (
    <Fragment>
      <tr className={`border-b border-kb-sunk ${bevestig ? "bg-kb-sunk/40" : ""}`}>
        <td className="py-3 pl-5 pr-3">
          <RekeningNaam r={r} eigen />
        </td>
        <td className="px-2.5 py-3">Jij</td>
        <td className="px-2.5 py-3">
          {heeftPartner ? (
            <div role="group" aria-label={`Wat je partner van ${r.name} ziet`} className="inline-flex rounded-lg bg-kb-sunk p-0.5">
              {(
                [
                  ["private", "Privé"],
                  ["shared", "Alles"],
                ] as const
              ).map(([id, titel]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={r.visibility === id}
                  title={id === "private" ? "Partner ziet alleen wat in gedeelde potjes valt" : "Partner ziet alle transacties"}
                  onClick={() =>
                    r.visibility !== id && zichtbaarheid.mutate({ id: r.id, visibility: id }, { onError: (e) => toast.error(foutTekst(e)) })
                  }
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent ${
                    r.visibility === id ? "bg-kb-surface text-kb-ink shadow-sm" : "text-kb-ink2 hover:text-kb-ink"
                  }`}
                >
                  {titel}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-kb-ink3">Alleen jij</span>
          )}
        </td>
        <td className="px-2.5 py-3 text-center">
          {heeftPartner ? (
            <input
              type="checkbox"
              checked={r.is_joint}
              onChange={(e) => gezamenlijk.mutate({ id: r.id, isJoint: e.target.checked }, { onError: (err) => toast.error(foutTekst(err)) })}
              className="h-4 w-4 accent-kb-accent"
              aria-label={`${r.name} is een gezamenlijke rekening`}
            />
          ) : (
            <span className="text-kb-ink3">—</span>
          )}
        </td>
        <td className={`${TD} text-kb-ink2`}>{r.last_synced_at ? geleden(r.last_synced_at) : gekoppeld ? "nog niet" : "—"}</td>
        <td className="px-2.5 py-3">
          <StatusCel status={status} bijgewerkt={gekoppeld} />
        </td>
        <td className="py-2 pl-2.5 pr-5">
          <span className="flex items-center justify-end gap-1">
            {status.soort !== "ok" && (
              <Knop variant="zacht" className="min-h-[2.25rem] px-3 text-xs" onClick={onOpnieuw} disabled={bezig}>
                Opnieuw koppelen
              </Knop>
            )}
            {gekoppeld && (
              <button
                type="button"
                onClick={() => setBevestig("ontkoppelen")}
                aria-label={`${r.name} ontkoppelen`}
                title="Ontkoppelen"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-kb-ink2 hover:bg-kb-sunk hover:text-kb-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
              >
                <Link2Off className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setBevestig("verwijderen")}
              aria-label={`${r.name} verwijderen`}
              title="Verwijderen"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-kb-ink2 hover:bg-kb-sunk hover:text-kb-crit-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </span>
        </td>
      </tr>
      {bevestig && (
        <tr className="border-b border-kb-sunk bg-kb-sunk/40">
          <td colSpan={7} className="px-5 pb-4 pt-1">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-kb-line bg-kb-surface p-3">
              <p className="min-w-0 flex-1 text-sm">
                {bevestig === "ontkoppelen"
                  ? "Je toestemming intrekken? Wat er al staat blijft staan. Heeft je partner hem ook gekoppeld, dan blijft hij via je partner bijwerken."
                  : "Rekening en al zijn transacties verwijderen? Dit kan niet ongedaan worden."}
              </p>
              <Knop variant="rustig" className="min-h-[2.5rem]" onClick={() => setBevestig(null)} disabled={ontkoppel.isPending}>
                Annuleren
              </Knop>
              <Knop variant="gevaar" className="min-h-[2.5rem]" onClick={() => doe(bevestig === "verwijderen")} disabled={ontkoppel.isPending}>
                {ontkoppel.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {bevestig === "ontkoppelen" ? "Ontkoppelen" : "Verwijderen"}
              </Knop>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

/**
 * Someone else's account you can see. If it's joint, you can link it with your
 * own ING login too, so it's current for you without waiting on their consent.
 */
function AnderRij({
  rekening: r,
  naam,
  toegang,
  status,
  onKoppel,
  bezig,
}: {
  rekening: BudgetAccount;
  naam: string;
  toegang: MijnToegang | undefined;
  status: KoppelStatus;
  onKoppel: () => void;
  bezig: boolean;
}) {
  const ontkoppel = useOntkoppel();
  return (
    <tr className="border-b border-kb-sunk last:border-0">
      <td className="py-3 pl-5 pr-3">
        <RekeningNaam r={r} eigen={false} />
      </td>
      <td className="px-2.5 py-3">{naam}</td>
      <td className="px-2.5 py-3 text-kb-ink2">{r.visibility === "shared" ? "Alles" : "Gedeelde potjes"}</td>
      <td className="px-2.5 py-3 text-center text-kb-ink2">{r.is_joint ? "Ja" : "—"}</td>
      <td className={`${TD} text-kb-ink2`}>{r.last_synced_at ? geleden(r.last_synced_at) : "—"}</td>
      <td className="px-2.5 py-3">
        <StatusCel status={status} />
      </td>
      <td className="py-2 pl-2.5 pr-5 text-right">
        {!toegang ? (
          <Knop
            variant="zacht"
            className="min-h-[2.25rem] px-3 text-xs"
            onClick={onKoppel}
            disabled={bezig}
            title={`Staat jouw naam ook op deze rekening? Dan is hij voor jou altijd actueel, ook als ${naam} de app een tijd niet opent.`}
          >
            Ook met mijn ING koppelen
          </Knop>
        ) : status.soort !== "ok" ? (
          <Knop variant="zacht" className="min-h-[2.25rem] px-3 text-xs" onClick={onKoppel} disabled={bezig}>
            Opnieuw koppelen
          </Knop>
        ) : (
          <button
            type="button"
            disabled={ontkoppel.isPending}
            onClick={() =>
              ontkoppel.mutate(
                { accountId: r.id },
                {
                  onSuccess: () => toast.success("Jouw toestemming is ingetrokken"),
                  onError: (e) => toast.error(foutTekst(e)),
                },
              )
            }
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-kb-ink2 hover:bg-kb-sunk hover:text-kb-crit-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-accent"
          >
            Mijn toestemming intrekken
          </button>
        )}
      </td>
    </tr>
  );
}
