"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import { explain } from "@/lib/errors";
import { fill } from "@/lib/format";
import { DOCUMENT_TYPES, DOCUMENTS_BUCKET, MAX_DOCUMENT_BYTES, supabase } from "@/lib/supabase";
import type { MapPlot } from "@/lib/types";
import { buttonClass, inputClass, Notice } from "../ui";

const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

/** Some phones send HEIC photos without a type, so fall back to the name. */
function documentType(file: File) {
  if (DOCUMENT_TYPES.includes(file.type)) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  const byExt: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif" };
  return ext ? byExt[ext] ?? null : null;
}

export function RequestDialog({
  plot,
  userId,
  dict,
  onClose,
  onSent,
}: {
  plot: MapPlot;
  userId: string;
  dict: Dictionary;
  onClose: () => void;
  onSent: () => void;
}) {
  const t = dict.request;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [fullName, setFullName] = useState("");
  const [registry, setRegistry] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<"idle" | "uploading" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  const pickFile = (picked: File | null) => {
    setError(null);
    if (!picked) return setFile(null);
    if (!documentType(picked)) return setError(t.wrongType);
    if (picked.size > MAX_DOCUMENT_BYTES) return setError(t.tooBig);
    setFile(picked);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    const type = file ? documentType(file) : null;
    if (!fullName.trim() || !registry.trim() || !file || !type) return setError(t.missing);
    setError(null);

    const path = `${userId}/${crypto.randomUUID()}.${EXTENSIONS[type]}`;
    try {
      setStep("uploading");
      const upload = await supabase.storage.from(DOCUMENTS_BUCKET).upload(path, file, { contentType: type, upsert: false });
      if (upload.error) throw upload.error;

      setStep("saving");
      const insert = await supabase.from("plot_requests").insert({
        plot_id: plot.id,
        full_name: fullName.trim(),
        registry_number: registry.trim(),
        document_path: path,
      });
      if (insert.error) {
        // Do not keep a document for a request that was not saved.
        await supabase.storage.from(DOCUMENTS_BUCKET).remove([path]);
        throw insert.error;
      }
      await supabase.from("profiles").update({ full_name: fullName.trim() }).eq("id", userId);
      onSent();
    } catch (failure) {
      setError(explain(failure, dict));
      setStep("idle");
    }
  };

  const busy = step !== "idle";
  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      aria-labelledby="request-title"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 text-stone-900 shadow-2xl backdrop:bg-stone-900/50"
    >
      <form onSubmit={submit} className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="request-title" className="text-xl font-semibold">
              {fill(t.title, { number: plot.number })}
            </h2>
            <p className="mt-1 text-sm text-stone-600">{t.lead}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="rounded-md px-2 py-1 text-stone-500 hover:bg-stone-100" aria-label={dict.common.close}>
            ✕
          </button>
        </div>

        <label className="block space-y-1">
          <span className="text-sm font-medium">{t.fullName}</span>
          <input required autoComplete="name" maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">{t.registryNumber}</span>
          <input required maxLength={60} value={registry} onChange={(e) => setRegistry(e.target.value)} className={inputClass} dir="auto" />
          <span className="text-sm text-stone-500">{t.registryHint}</span>
        </label>
        <div className="space-y-1">
          <span className="text-sm font-medium">{t.document}</span>
          <label className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 px-4 py-4 text-center hover:border-emerald-700">
            <span className="font-semibold text-emerald-800">{file ? t.changeFile : t.chooseFile}</span>
            <span className="max-w-full truncate text-sm text-stone-600" dir="auto">
              {file ? file.name : t.documentHint}
            </span>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*"
              className="sr-only"
              onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <span className="text-sm text-stone-500">{t.privacy}</span>
        </div>

        {error && <Notice tone="error">{error}</Notice>}
        <button type="submit" disabled={busy} className={`${buttonClass.primary} w-full`}>
          {step === "uploading" ? t.uploading : step === "saving" ? t.submitting : t.submit}
        </button>
      </form>
    </dialog>
  );
}
