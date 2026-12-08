"use client";

import { useState } from "react";
import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fetchRequests } from "@/lib/data";
import { explain } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { DOCUMENTS_BUCKET, supabase } from "@/lib/supabase";
import type { PlotRequest } from "@/lib/types";
import { buttonClass, Card, Notice, plotColours, Spinner, StatusPill, Swatch } from "../ui";

export function RequestsPanel({ lang, dict, canRevoke }: { lang: Locale; dict: Dictionary; canRevoke: boolean }) {
  const t = dict.admin;
  const [onlyPending, setOnlyPending] = useState(true);
  const requests = useSWR(["requests", onlyPending], ([, pending]) => fetchRequests(pending));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openDocument = async (request: PlotRequest) => {
    if (!supabase) return;
    // Open the tab first, so phone browsers do not block it as a pop-up.
    const tab = window.open("", "_blank");
    const { data, error: failure } = await supabase.storage.from(DOCUMENTS_BUCKET).createSignedUrl(request.document_path, 120);
    if (failure || !data) {
      tab?.close();
      setError(explain(failure, dict));
      return;
    }
    if (tab) {
      tab.opener = null;
      tab.location.replace(data.signedUrl);
    } else {
      window.location.assign(data.signedUrl);
    }
  };

  const act = async (request: PlotRequest, action: "confirm" | "turnDown" | "revoke") => {
    if (!supabase) return;
    let reason: string | null = null;
    if (action !== "confirm") {
      reason = window.prompt(action === "revoke" ? t.revokePrompt : t.reasonPrompt);
      if (reason === null) return;
      if (!reason.trim()) return setError(dict.errors.reasonNeeded);
    }
    setBusyId(request.id);
    setError(null);
    const { error: failure } =
      action === "revoke"
        ? await supabase.rpc("revoke_plot", { request_id: request.id, reason })
        : await supabase.rpc("decide_plot_request", { request_id: request.id, approve: action === "confirm", reason });
    setBusyId(null);
    if (failure) setError(explain(failure, dict));
    requests.mutate();
  };

  const list = requests.data ?? [];
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t.tabs.requests}</h2>
        <div className="flex gap-2 text-sm">
          {([true, false] as const).map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={onlyPending === value}
              onClick={() => setOnlyPending(value)}
              className={`rounded-md px-3 py-1.5 ${onlyPending === value ? "bg-stone-800 text-white" : "border border-stone-300"}`}
            >
              {value ? t.filter.pending : t.filter.all}
            </button>
          ))}
        </div>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {requests.error && <Notice tone="error">{explain(requests.error, dict)}</Notice>}
      {requests.isLoading ? (
        <Spinner label={dict.common.loading} />
      ) : list.length === 0 ? (
        <p className="text-stone-600">{t.noRequests}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500">
                {[t.plot, t.name, t.account, t.registry, t.document, t.sent, t.decision].map((heading) => (
                  <th key={heading} className="px-2 py-2 text-start font-medium">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((request) => (
                <tr key={request.id} className="border-b border-stone-100 align-top">
                  <td className="px-2 py-2">
                    <span className="flex items-center gap-2 font-semibold">
                      <Swatch colour={request.status === "pending" ? plotColours.pending : request.status === "approved" ? plotColours.taken : plotColours.available} />
                      <span dir="ltr">{request.plot_code}</span>
                    </span>
                  </td>
                  <td className="px-2 py-2" dir="auto">{request.full_name}</td>
                  <td className="px-2 py-2" dir="ltr">{request.email}</td>
                  <td className="px-2 py-2" dir="auto">{request.registry_number}</td>
                  <td className="px-2 py-2">
                    <button type="button" onClick={() => openDocument(request)} className="text-sky-800 underline">
                      {t.openDocument}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2">{formatDate(request.created_at, lang, true)}</td>
                  <td className="px-2 py-2">
                    {request.status === "pending" ? (
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={busyId === request.id} onClick={() => act(request, "confirm")} className={`${buttonClass.primary} px-3 py-1.5 text-sm`}>
                          {t.confirm}
                        </button>
                        <button type="button" disabled={busyId === request.id} onClick={() => act(request, "turnDown")} className={buttonClass.danger}>
                          {t.turnDown}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <StatusPill status={request.status} label={dict.common.requestStatus[request.status]} />
                        {request.decision_reason && <p className="text-xs text-stone-600" dir="auto">{request.decision_reason}</p>}
                        {canRevoke && request.status === "approved" && (
                          <button type="button" disabled={busyId === request.id} onClick={() => act(request, "revoke")} className="block text-xs text-red-800 underline">
                            {t.revoke}
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
