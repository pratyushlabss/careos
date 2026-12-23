"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Notice, PageHeader } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { fmtDateLong, todayIso } from "@/lib/format";
import { makePdf } from "@/lib/minipdf";
import { useProfile } from "@/lib/profile";

const MAX = 8 * 1024 * 1024;
type Phase = { kind: "idle" } | { kind: "sending"; name: string } | { kind: "reading"; name: string };

export default function UploadPage() {
  const { profile } = useProfile();
  const router = useRouter();
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [err, setErr] = useState<string | null>(null);

  async function send(file: File) {
    if (!profile) return;
    setErr(null);
    if (file.size > MAX) return setErr("This file is over 8 MB. Take a smaller photo or split the PDF.");
    if (!/\.(pdf|jpe?g|png)$/i.test(file.name) && !/^(application\/pdf|image\/(jpeg|png))$/.test(file.type)) {
      return setErr("We can read PDF, JPG or PNG files. Choose one of those.");
    }
    setPhase({ kind: "sending", name: file.name });
    const t = setTimeout(() => setPhase({ kind: "reading", name: file.name }), 900);
    try {
      const report = await api.uploadReport(profile.id, file);
      router.push(`/upload/check/?id=${report.id}`);
    } catch (e) {
      setErr(errorText(e));
      setPhase({ kind: "idle" });
    } finally {
      clearTimeout(t);
    }
  }

  async function typeIn() {
    const stamp = new Date();
    const blob = makePdf([
      { text: "Results typed in by hand", size: 16, bold: true, gap: 0 },
      { text: `Entered in MyCareOS on ${fmtDateLong(todayIso())} at ${stamp.toLocaleTimeString("en-GB")}.`, gap: 22 },
      { text: "The values are in the confirmed report in MyCareOS.", gap: 18 },
    ]);
    await send(new File([blob], `typed-results-${stamp.getTime()}.pdf`, { type: "application/pdf" }));
  }

  const busy = phase.kind !== "idle";

  return (
    <div className="flex max-w-read flex-col">
      <PageHeader title="Add a report" sub={<span className="text-ink">Take a photo or choose a PDF. You check every value before it is saved.</span>} />

      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void send(f);
        }}
      />
      <input
        ref={picker}
        type="file"
        accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void send(f);
        }}
      />

      {busy ? (
        <div className="flex animate-rise flex-col gap-4 rounded-card bg-tint p-5" role="status" aria-live="polite">
          <div className="flex items-center gap-3">
            <Icon name="file" className="text-primary" />
            <span className="min-w-0 flex-1 truncate text-body font-semibold">{phase.name}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-track bg-line" aria-hidden>
            <div className={`h-full rounded-track bg-primary transition-[width] duration-[1200ms] ease-out ${phase.kind === "sending" ? "w-1/3" : "w-4/5"}`} />
          </div>
          <p className="text-body">{phase.kind === "sending" ? "Sending your report" : "Reading the values. This takes a few seconds."}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4 stagger">
          <Choice
            icon="camera"
            title="Take a photo"
            sub="Lay the page flat in good light"
            tone="lavender"
            onClick={() => camera.current?.click()}
          />
          <Choice icon="file" title="Choose a file" sub="PDF, JPG or PNG, up to 8 MB" tone="line" onClick={() => picker.current?.click()} />
        </div>
      )}

      {err ? <Notice className="mt-4">{err}</Notice> : null}

      <p className="mt-6 flex gap-3 text-small text-muted">
        <Icon name="lock" className="text-ink" />
        <span>Photos are read by Groq, or NVIDIA as backup. PDFs with text stay on our server.</span>
      </p>

      <Button kind="secondary" full className="mt-6" onClick={typeIn} disabled={busy}>
        Type results in myself
      </Button>
    </div>
  );
}

function Choice({ icon, title, sub, tone, onClick }: { icon: IconName; title: string; sub: string; tone: "lavender" | "line"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex min-h-[88px] w-full items-center gap-5 rounded-card px-5 py-4 text-left transition-colors duration-150 active:inset-shadow-pressed ${
        tone === "lavender" ? "bg-lavender hover:ring-2 hover:ring-inset hover:ring-primary" : "border border-ink bg-ground hover:bg-tint"
      }`}
    >
      <Icon name={icon} size={28} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-h2">{title}</span>
        <span className="text-small">{sub}</span>
      </span>
      <Icon name="next" className="transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}
