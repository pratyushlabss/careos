"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorText, signOut, USE_SAMPLE } from "@/lib/api";
import { clearOutbox } from "@/lib/offline";
import { todayIso } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice, Sheet } from "@/components/ui";

/** Export everything as JSON, and delete everything (rows, files and links). Used on Share and Privacy. */
export function DataControls() {
  const router = useRouter();
  const [busy, setBusy] = useState<null | "export" | "delete">(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");

  return (
    <div className="flex flex-col gap-3">
      {err ? <Notice>{err}</Notice> : null}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button
          kind="secondary"
          icon="download"
          busy={busy === "export"}
          onClick={async () => {
            setBusy("export");
            setErr(null);
            try {
              const data = await api.exportData();
              const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
              const a = document.createElement("a");
              a.href = url;
              a.download = `mycareos-export-${todayIso()}.json`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 10_000);
            } catch (e) {
              setErr(errorText(e));
            } finally {
              setBusy(null);
            }
          }}
        >
          Export all my data
        </Button>
        <Button kind="danger" icon="trash" onClick={() => setConfirming(true)}>
          Delete everything
        </Button>
      </div>

      <Sheet open={confirming} onClose={() => setConfirming(false)} title="Delete everything?">
        <p className="text-body">
          This removes every profile, report, file, reading, medicine and share link{USE_SAMPLE ? " in this sample" : ""}. It cannot be undone. Export your data first if you want a copy.
        </p>
        <Field label="Type DELETE to confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        <Button
          kind="danger"
          full
          busy={busy === "delete"}
          disabled={typed.trim() !== "DELETE"}
          onClick={async () => {
            setBusy("delete");
            setErr(null);
            try {
              await api.deleteData();
              clearOutbox();
              await signOut();
              router.push("/?deleted=1");
            } catch (e) {
              setErr(errorText(e));
              setConfirming(false);
            } finally {
              setBusy(null);
            }
          }}
        >
          Delete everything
        </Button>
      </Sheet>
    </div>
  );
}
