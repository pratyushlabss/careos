"use client";

import Link from "next/link";
import { Choice } from "@/components/ui/Choice";
import { Checkbox } from "@/components/ui/Field";
import { PageHeader, Section } from "@/components/ui";
import { saveSettings, useSettings, type Theme } from "@/lib/settings";

const THEMES: { value: Theme; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Match my phone" },
];

export default function SettingsPage() {
  const s = useSettings();
  return (
    <div className="flex max-w-read flex-col gap-8">
      <PageHeader title="Settings" back="/more/" sub="These choices are kept on this device only." />
      <Section title="Appearance">
        <Choice label="Colours" options={THEMES} value={s.theme} onChange={(theme) => saveSettings({ theme })} fill />
      </Section>
      <Section title="Motion and 3D">
        <div className="flex flex-col gap-4">
          <Checkbox
            label="Show 3D pictures"
            help="Turn off to save battery. Every 3D picture has a flat version with the same values."
            checked={s.threeD}
            onChange={(e) => saveSettings({ threeD: e.currentTarget.checked })}
          />
          <Checkbox
            label="Reduce motion"
            help="Stops screen slides and moving pictures. Your phone's own setting is always followed too."
            checked={s.reduceMotion}
            onChange={(e) => saveSettings({ reduceMotion: e.currentTarget.checked })}
          />
        </div>
      </Section>
      <Section title="Your data">
        <p className="text-body">
          Export or delete everything on the{" "}
          <Link href="/privacy/" className="font-semibold text-primary underline underline-offset-4">
            Privacy and data
          </Link>{" "}
          page.
        </p>
      </Section>
    </div>
  );
}
