"use client";

import { useState } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import { explain } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import type { WaterLog } from "@/lib/types";
import { buttonClass } from "../ui";

/** Logs today's watering for a plot, or undoes it if pressed by mistake. */
export function DoneButton({
  plotId,
  litres,
  log,
  userId,
  dict,
  onChange,
}: {
  plotId: string;
  litres: number | null;
  log: WaterLog | undefined;
  userId: string | null;
  dict: Dictionary;
  onChange: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const press = async () => {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const result = log
      ? await supabase.from("water_logs").delete().eq("id", log.id)
      : await supabase.from("water_logs").insert({ plot_id: plotId, litres_per_palm: litres });
    setBusy(false);
    if (result.error) setError(explain(result.error, dict));
    onChange();
  };

  if (log) {
    const mine = log.user_id === userId;
    return (
      <div className="flex items-center gap-2">
        <span className="rounded-lg bg-emerald-100 px-3 py-2 text-sm font-semibold text-emerald-900">✓ {dict.plot.doneAt}</span>
        {mine && (
          <button type="button" onClick={press} disabled={busy} className="text-sm text-stone-600 underline">
            {dict.plot.undo}
          </button>
        )}
        {error && <span role="alert" className="text-sm text-red-700">{error}</span>}
      </div>
    );
  }
  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={press} disabled={busy} className={buttonClass.primary}>
        {dict.plot.done}
      </button>
      {error && <span role="alert" className="text-sm text-red-700">{error}</span>}
    </div>
  );
}
