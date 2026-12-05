// src/pages/budget/pc/BudgetMeerPC.tsx — "Instellingen" on a PC. The screens the phone reaches
// through Meer are in the side menu here; this page keeps what's left: you, your household,
// notifications, Korda AI's usage, your households and the legal pages.
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import { toast } from "sonner";
import { BellRing, ChevronRight, Copy, FileText, Gauge, Home, LogOut, Share2, ShieldCheck, User, UserPlus, Users } from "lucide-react";
import { useAuth } from "@/auth/AuthProvider";
import type { BudgetOutletContext } from "@/features/budget/components/BudgetLayout";
import { PCPagina } from "@/features/budget/components/pc/PCPagina";
import { Kaart, Knop, Veld, foutTekst } from "@/features/budget/components/ui";
import { useMaakUitnodiging, useOpenUitnodiging, useWijzigWeergavenaam } from "@/features/budget/hooks/useBudget";
import { AppInstellingen } from "../BudgetMeer";

const datum = (iso: string) => new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "long" }).format(new Date(iso));

function Blok({ icoon, titel, uitleg, children }: { icoon: ReactNode; titel: string; uitleg?: string; children: ReactNode }) {
  return (
    <Kaart className="p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-kb-accent-soft text-kb-accent-ink">{icoon}</span>
        <div className="min-w-0">
          <h2 className="font-semibold">{titel}</h2>
          {uitleg && <p className="text-sm text-kb-ink2">{uitleg}</p>}
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </Kaart>
  );
}

function LinkRij({ to, icon: Icoon, titel, sub }: { to: string; icon: typeof Home; titel: string; sub: string }) {
  return (
    <Link to={to} className="flex min-h-[3.5rem] items-center gap-3 px-4 transition-colors hover:bg-kb-sunk/60 focus-visible:bg-kb-sunk/60 focus-visible:outline-none">
      <Icoon className="h-4 w-4 shrink-0 text-kb-accent-ink" strokeWidth={1.75} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{titel}</span>
        <span className="block text-xs text-kb-ink2">{sub}</span>
      </span>
      <ChevronRight className="h-4 w-4 text-kb-ink3" />
    </Link>
  );
}

export default function BudgetMeerPC() {
  const { huishouden, huishoudens } = useOutletContext<BudgetOutletContext>();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const hhId = huishouden.household.id;
  const { data: uitnodiging } = useOpenUitnodiging(hhId);
  const maakUitnodiging = useMaakUitnodiging();
  const wijzigNaam = useWijzigWeergavenaam();
  const [naam, setNaam] = useState(huishouden.me.display_name);

  return (
    <PCPagina boven="Instellingen" titel="Jij en je huishouden" sub="Je naam, wie er meedoet, meldingen en de rest.">
      <div className="mt-6 grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-5">
          <Blok icoon={<User className="h-4 w-4" strokeWidth={1.75} />} titel="Profiel" uitleg={`Hoe anderen in ${huishouden.household.name} je zien.`}>
            <form
              className="flex items-end gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await wijzigNaam.mutateAsync({ householdId: hhId, userId: user!.id, naam: naam.trim() });
                  toast.success("Naam bijgewerkt");
                } catch (err) {
                  toast.error(foutTekst(err));
                }
              }}
            >
              <Veld label="Jouw naam in het huishouden" value={naam} onChange={(e) => setNaam(e.target.value)} maxLength={40} className="flex-1" required />
              <Knop type="submit" variant="rustig" className="mb-0.5" disabled={wijzigNaam.isPending || naam.trim() === huishouden.me.display_name}>
                Opslaan
              </Knop>
            </form>
            {user?.email && <p className="mt-3 text-xs text-kb-ink2">Ingelogd als {user.email}</p>}
          </Blok>

          <Blok icoon={<Users className="h-4 w-4" strokeWidth={1.75} />} titel={huishouden.household.name} uitleg="Wie er meedoet, en iemand uitnodigen.">
            <ul className="divide-y divide-kb-line">
              {huishouden.members.map((m) => (
                <li key={m.user_id} className="flex items-center gap-3 py-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-kb-accent-soft text-sm font-semibold text-kb-accent-ink" aria-hidden="true">
                    {m.display_name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="flex-1 text-sm font-medium">
                    {m.display_name}
                    {m.user_id === user?.id && <span className="font-normal text-kb-ink2"> (jij)</span>}
                  </span>
                  {m.role === "owner" && <span className="text-xs text-kb-ink2">Beheerder</span>}
                </li>
              ))}
            </ul>
            <div className="mt-4 rounded-xl bg-kb-bg p-4">
              <p className="flex items-center gap-2 text-sm font-medium">
                <UserPlus className="h-4 w-4 text-kb-accent-ink" strokeWidth={1.75} />
                {huishouden.members.length < 2 ? "Partner uitnodigen" : "Iemand uitnodigen"}
              </p>
              {uitnodiging ? (
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-3xl font-semibold tracking-[0.3em]">{uitnodiging.code}</p>
                    <p className="mt-1 text-xs text-kb-ink2">Geldig tot {datum(uitnodiging.expires_at)} · één keer te gebruiken</p>
                  </div>
                  <div className="flex gap-2">
                    <Knop
                      variant="rustig"
                      onClick={async () => {
                        await navigator.clipboard.writeText(uitnodiging.code);
                        toast.success("Code gekopieerd");
                      }}
                    >
                      <Copy className="h-4 w-4" /> Code kopiëren
                    </Knop>
                    <Knop
                      onClick={async () => {
                        await navigator.clipboard.writeText(
                          `Doe mee met ons budget in KordaBudget. Log in op ${window.location.origin}/budget en vul deze code in: ${uitnodiging.code}`,
                        );
                        toast.success("Uitnodiging gekopieerd, plak hem in een bericht");
                      }}
                    >
                      <Share2 className="h-4 w-4" /> Uitnodiging kopiëren
                    </Knop>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mt-1 text-sm text-kb-ink2">
                    Je partner logt in met een eigen account en vult de code in. Daarna delen jullie de gedeelde potjes en
                    rekeningen.
                  </p>
                  <Knop
                    className="mt-3"
                    disabled={maakUitnodiging.isPending}
                    onClick={() => maakUitnodiging.mutate(hhId, { onError: (e) => toast.error(foutTekst(e)) })}
                  >
                    Code maken
                  </Knop>
                </>
              )}
            </div>
          </Blok>
        </div>

        <div className="min-w-0 space-y-5">
          <section aria-labelledby="kop-meldingen">
            <h2 id="kop-meldingen" className="mb-2.5 px-1 text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">
              Meldingen en app
            </h2>
            <div className="space-y-3">
              <AppInstellingen />
              <Kaart className="overflow-hidden">
                <LinkRij to="/budget/meldingen" icon={BellRing} titel="Welke meldingen" sub="Kies per soort wat je wilt krijgen" />
              </Kaart>
            </div>
          </section>

          <section aria-labelledby="kop-beheer">
            <h2 id="kop-beheer" className="mb-2.5 px-1 text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">
              Beheer
            </h2>
            <Kaart className="divide-y divide-kb-line overflow-hidden">
              <LinkRij
                to="/budget/huishoudens"
                icon={Home}
                titel="Huishoudens beheren"
                sub={`${huishoudens.length === 1 ? "1 huishouden" : `${huishoudens.length} huishoudens`} · aanmaken, verwijderen, verlaten`}
              />
              <LinkRij to="/budget/ai-gebruik" icon={Gauge} titel="Korda AI-gebruik" sub="Tokens en kosten, per dag en per soort" />
            </Kaart>
          </section>

          <section aria-labelledby="kop-juridisch">
            <h2 id="kop-juridisch" className="mb-2.5 px-1 text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-kb-ink2">
              Juridisch
            </h2>
            <Kaart className="divide-y divide-kb-line overflow-hidden">
              <LinkRij to="/budget/privacy" icon={ShieldCheck} titel="Privacyverklaring" sub="Welke gegevens we bewaren en waarom" />
              <LinkRij to="/budget/voorwaarden" icon={FileText} titel="Voorwaarden" sub="De afspraken bij het gebruik van KordaBudget" />
            </Kaart>
          </section>

          <Knop
            variant="rustig"
            onClick={async () => {
              await signOut();
              navigate("/budget", { replace: true });
            }}
          >
            <LogOut className="h-4 w-4" /> Uitloggen
          </Knop>
        </div>
      </div>
    </PCPagina>
  );
}
