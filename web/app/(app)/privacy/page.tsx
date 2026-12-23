"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { DataControls } from "@/features/privacy/DataControls";
import { Icon, type IconName } from "@/components/ui/Icon";
import { PageHeader, Section } from "@/components/ui";
import { USE_SAMPLE } from "@/lib/api";

const POINTS: { icon: IconName; title: string; text: string }[] = [
  { icon: "file", title: "PDFs with text stay on our server", text: "We read them on the server. The text is not sent to an AI service." },
  { icon: "camera", title: "Photos are read by an AI service", text: "Photos and scanned pages go to Groq, or NVIDIA as a backup, to read the values. You check every value before it is saved." },
  { icon: "share", title: "You choose who sees your summary", text: "A share link is read-only, ends when you choose, and you can turn it off at any time." },
  { icon: "lock", title: "Nothing is kept on this device", text: "Your results are not stored in the browser for offline use." },
];

export default function PrivacyPage() {
  const router = useRouter();
  return (
    <div className="flex max-w-read flex-col">
      <PageHeader title="Privacy and data" back="/more/" />
      <ul className="flex flex-col gap-5 pb-10">
        {POINTS.map((p) => (
          <li key={p.title} className="flex gap-4">
            <Icon name={p.icon} className="mt-0.5 text-primary" />
            <div>
              <p className="text-body font-semibold">{p.title}</p>
              <p className="text-body text-muted">{p.text}</p>
            </div>
          </li>
        ))}
      </ul>
      <Section title="Your data" id="yd-h">
        <p className="pb-4 text-body text-muted">Download a copy of everything, or delete it all: profiles, reports, files, readings, medicines and share links.</p>
        <DataControls />
      </Section>
      {USE_SAMPLE ? (
        <Section title="Sample data" className="mt-10" id="sd-h">
          <p className="pb-4 text-body text-muted">You are looking at made-up results for a sample person. Start the sample again to undo your changes.</p>
          <Button
            kind="secondary"
            onClick={async () => {
              const { resetSampleData } = await import("@/lib/sample");
              resetSampleData();
              router.push("/home/");
              window.location.reload();
            }}
          >
            Reset sample data
          </Button>
        </Section>
      ) : null}
    </div>
  );
}
