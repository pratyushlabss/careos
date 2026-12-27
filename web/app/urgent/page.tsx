import type { Metadata } from "next";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui";
import { ButtonLink } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Get help now" };

/**
 * Urgent help (Figma 16:854). A static page outside the signed-in shell: it needs no account,
 * no profile and no network, and the service worker keeps a copy so it opens offline.
 * Never loads 3D, AI or health data.
 */
const LINES = [
  { name: "Tele-MANAS, India", note: "Free mental health support, any time", number: "14416", tel: "14416" },
  { name: "Lifeline, Australia", note: "Crisis support, any time", number: "13 11 14", tel: "131114" },
];

export default function UrgentPage() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh w-full max-w-read flex-col px-4 pb-12 pt-4 wide:pt-10">
      <PageHeader title="Get help now" back="/home/" />
      <a
        href="tel:112"
        className="flex flex-col gap-2 rounded-card bg-bad p-5 text-ground hover:opacity-95 active:opacity-90"
        aria-label="Call 112, India's emergency number. In Australia, call 000."
      >
        <span className="text-display font-bold">Call 112</span>
        <span className="text-small">
          India&rsquo;s emergency number. In Australia, call <span className="underline">000</span>.
        </span>
      </a>
      <a href="tel:000" className="mt-3 self-start text-small font-semibold text-primary underline underline-offset-4">
        In Australia: call 000
      </a>

      <section className="mt-8 flex flex-col gap-2" aria-labelledby="call-now">
        <h2 id="call-now" className="text-h2">
          Call now for
        </h2>
        <p className="text-body">
          Chest pain, trouble breathing, fainting, sudden weakness or a drooping face, heavy bleeding, or a severe allergic reaction.
        </p>
      </section>

      <section className="mt-8 flex flex-col" aria-labelledby="talk">
        <h2 id="talk" className="text-h2">
          Need to talk to someone?
        </h2>
        <ul role="list" className="mt-2">
          {LINES.map((l) => (
            <li key={l.tel} className="border-b border-line">
              <a href={`tel:${l.tel}`} className="flex min-h-16 items-center gap-3 py-3 hover:bg-tint">
                <Icon name="phone" className="shrink-0 text-primary" />
                <span className="flex flex-1 flex-col">
                  <span className="text-body font-semibold">{l.name}</span>
                  <span className="text-small text-muted">{l.note}</span>
                </span>
                <span className="text-body font-semibold">{l.number}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <ButtonLink kind="secondary" full href="/emergency-card/" className="mt-6">
        Show my emergency card
      </ButtonLink>

      <p className="mt-6 text-small text-muted">MyCareOS cannot call for help or tell you whether you are safe to wait. If you are unsure, call.</p>
    </main>
  );
}
