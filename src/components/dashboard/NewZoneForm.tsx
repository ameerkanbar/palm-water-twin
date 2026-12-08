"use client";

import { useState, type FormEvent } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import { explain } from "@/lib/errors";
import { fill } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { buttonClass, inputClass, Notice } from "../ui";

export function NewZoneForm({ dict, onCreated }: { dict: Dictionary; onCreated: (id: string) => void }) {
  const t = dict.dashboard.zone;
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    const clean = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{2,8}$/.test(clean) || nameEn.trim().length < 2 || nameAr.trim().length < 2) {
      return setMessage({ tone: "error", text: dict.errors.badZone });
    }
    setBusy(true);
    const { data, error } = await supabase
      .from("zones")
      .insert({ code: clean, name_en: nameEn.trim(), name_ar: nameAr.trim() })
      .select("id")
      .single();
    setBusy(false);
    if (error) return setMessage({ tone: "error", text: explain(error, dict) });
    setMessage({ tone: "success", text: fill(t.created, { code: clean }) });
    setCode("");
    setNameEn("");
    setNameAr("");
    setOpen(false);
    onCreated(data.id);
  };

  return (
    <div className="space-y-3">
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className={buttonClass.secondary}>
          + {t.newZone}
        </button>
      ) : (
        <form onSubmit={create} className="grid gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:grid-cols-4">
          <label className="space-y-1">
            <span className="text-sm font-medium">{t.code}</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={8} dir="ltr" className={inputClass} placeholder="LW2" />
            <span className="block text-xs text-stone-500">{t.codeHint}</span>
          </label>
          <label className="space-y-1">
            <span className="text-sm font-medium">{t.nameEn}</span>
            <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} maxLength={80} dir="ltr" className={inputClass} />
          </label>
          <label className="space-y-1">
            <span className="text-sm font-medium">{t.nameAr}</span>
            <input value={nameAr} onChange={(e) => setNameAr(e.target.value)} maxLength={80} dir="rtl" lang="ar" className={inputClass} />
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" disabled={busy} className={buttonClass.primary}>
              {t.create}
            </button>
            <button type="button" onClick={() => setOpen(false)} className={buttonClass.secondary}>
              {dict.common.cancel}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
