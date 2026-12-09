"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useState, type FormEvent } from "react";
import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fetchAllPlots, fetchMyLandRequests } from "@/lib/data";
import { documentType, removeDocument, uploadDocument } from "@/lib/documents";
import { explain } from "@/lib/errors";
import { fill, formatDate, formatNumber } from "@/lib/format";
import { MAX_DOCUMENT_BYTES, supabase } from "@/lib/supabase";
import type { LandRequest, LandStatus, Polygon } from "@/lib/types";
import { useAuth } from "../auth/AuthProvider";
import { areaM2 } from "../map/mapSetup";
import { buttonClass, Card, inputClass, Notice, Spinner } from "../ui";

const PlotsEditor = dynamic(() => import("../dashboard/PlotsEditor"), {
  ssr: false,
  loading: () => <div className="h-[60dvh] min-h-[360px] w-full animate-pulse rounded-xl bg-stone-300" />,
});

const statusStyle: Record<LandStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  approved: "bg-emerald-100 text-emerald-900",
  rejected: "bg-red-100 text-red-800",
  withdrawn: "bg-stone-100 text-stone-600",
};

/** An owner whose land is not on the map draws it and sends it with their details. */
export function AddLandView({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.land;
  const r = dict.request;
  const { user } = useAuth();
  const plots = useSWR("all-plots", fetchAllPlots);
  const mine = useSWR(user ? ["my-land", user.id] : null, ([, id]) => fetchMyLandRequests(id));
  const [drawing, setDrawing] = useState(false);
  const [shape, setShape] = useState<Polygon | null>(null);
  const [fullName, setFullName] = useState("");
  const [registry, setRegistry] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<"idle" | "uploading" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const onDrawn = useCallback(async (drawn: Polygon) => {
    setShape(drawn);
    setDrawing(false);
    setError(null);
  }, []);

  const pickFile = (picked: File | null) => {
    setError(null);
    if (!picked) return setFile(null);
    if (!documentType(picked)) return setError(r.wrongType);
    if (picked.size > MAX_DOCUMENT_BYTES) return setError(r.tooBig);
    setFile(picked);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !user) return;
    if (!shape) return setError(t.notDrawn);
    const type = file ? documentType(file) : null;
    if (!fullName.trim() || !registry.trim() || !file || !type) return setError(r.missing);
    setError(null);
    let path: string | null = null;
    try {
      setStep("uploading");
      path = await uploadDocument(user.id, file, type);
      setStep("saving");
      const { error: failure } = await supabase.rpc("submit_land_request", {
        shape_geojson: shape,
        full_name: fullName.trim(),
        registry_number: registry.trim(),
        document_path: path,
        note: note.trim() || null,
      });
      if (failure) throw failure;
      await supabase.from("profiles").update({ full_name: fullName.trim() }).eq("id", user.id);
      setSent(true);
      setShape(null);
      setFile(null);
      setRegistry("");
      setNote("");
      mine.mutate();
    } catch (failure) {
      // Do not keep a document for a request that was not saved.
      if (path) await removeDocument(path);
      setError(explain(failure, dict));
    } finally {
      setStep("idle");
    }
  };

  const withdraw = async (request: LandRequest) => {
    if (!supabase) return;
    const { error: failure } = await supabase.rpc("withdraw_land_request", { request_id: request.id });
    if (failure) setError(explain(failure, dict));
    mine.mutate();
  };

  const busy = step !== "idle";
  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-6">
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{t.step1}</h2>
            <button
              type="button"
              aria-pressed={drawing}
              onClick={() => setDrawing((value) => !value)}
              className={drawing ? buttonClass.secondary : buttonClass.primary}
            >
              {drawing ? t.stopDrawing : shape ? t.redraw : t.draw}
            </button>
          </div>
          <p className="text-sm text-stone-600">{t.drawHelp}</p>
          {plots.error && <Notice tone="error">{explain(plots.error, dict)}</Notice>}
          <PlotsEditor
            plots={plots.data ?? []}
            drawing={drawing}
            selectedId={null}
            onSelect={() => {}}
            onDrawn={onDrawn}
            draft={shape}
            label={t.title}
            lang={lang}
            layers={dict.layers}
          />
          {shape && (
            <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm font-medium text-sky-900">
              {fill(t.drawn, { area: formatNumber(areaM2(shape) / 10000, lang, 2) })}
            </p>
          )}
        </Card>

        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">{t.step2}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium">{r.fullName}</span>
              <input required autoComplete="name" maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">{r.registryNumber}</span>
              <input required maxLength={60} value={registry} onChange={(e) => setRegistry(e.target.value)} className={inputClass} dir="auto" />
              <span className="text-sm text-stone-500">{r.registryHint}</span>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t.note}</span>
            <input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} dir="auto" />
            <span className="text-sm text-stone-500">{t.noteHint}</span>
          </label>
          <div className="space-y-1">
            <span className="text-sm font-medium">{r.document}</span>
            <label className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 px-4 py-4 text-center hover:border-emerald-700">
              <span className="font-semibold text-emerald-800">{file ? r.changeFile : r.chooseFile}</span>
              <span className="max-w-full truncate text-sm text-stone-600" dir="auto">
                {file ? file.name : r.documentHint}
              </span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*"
                className="sr-only"
                onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
              />
            </label>
            <span className="text-sm text-stone-500">{r.privacy}</span>
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          {sent && !error && <Notice tone="success">{t.sent}</Notice>}
          <button type="submit" disabled={busy} className={`${buttonClass.primary} w-full sm:w-auto`}>
            {step === "uploading" ? r.uploading : step === "saving" ? r.submitting : t.submit}
          </button>
        </Card>
      </form>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-stone-900">{t.mineTitle}</h2>
        {mine.isLoading ? (
          <Spinner label={dict.common.loading} />
        ) : !mine.data?.length ? (
          <p className="text-stone-600">{t.none}</p>
        ) : (
          <ul className="space-y-3">
            {mine.data.map((request) => (
              <li key={request.id}>
                <Card className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      <span dir="auto">{request.note || fill(dict.landAdmin.registry, { number: request.registry_number })}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusStyle[request.status]}`}>{t.status[request.status]}</span>
                    </p>
                    <p className="text-sm text-stone-600">
                      {fill(dict.landAdmin.size, { area: formatNumber(request.area_m2 / 10000, lang, 2) })} ·{" "}
                      {fill(dict.landAdmin.sent, { date: formatDate(request.created_at, lang) })}
                    </p>
                    {request.status === "rejected" && request.decision_reason && (
                      <p className="text-sm text-red-800" dir="auto">{fill(t.reason, { reason: request.decision_reason })}</p>
                    )}
                    {request.status === "approved" && request.plot_code && (
                      <p className="text-sm text-emerald-800">{fill(t.becamePlot, { code: request.plot_code })}</p>
                    )}
                  </div>
                  {request.status === "pending" && (
                    <button type="button" onClick={() => withdraw(request)} className="text-sm text-red-800 underline">
                      {t.withdraw}
                    </button>
                  )}
                  {request.status === "approved" && request.plot_code && (
                    <Link href={`/${lang}/plot?code=${request.plot_code}`} className={buttonClass.secondary}>
                      {t.openPlot}
                    </Link>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
