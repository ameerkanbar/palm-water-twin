"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import type { Dictionary } from "@/i18n/dictionaries";
import { fetchTeam } from "@/lib/data";
import { explain } from "@/lib/errors";
import { fill } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { TeamMember } from "@/lib/types";
import { useAuth } from "../auth/AuthProvider";
import { buttonClass, Card, inputClass, Notice, Spinner } from "../ui";

type Role = "super_admin" | "admin";
const ROLES: Role[] = ["admin", "super_admin"];

export function TeamPanel({ dict }: { dict: Dictionary }) {
  const t = dict.dashboard.team;
  const roleName = dict.dashboard.roles;
  const { user } = useAuth();
  const team = useSWR("team", fetchTeam);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("admin");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const setTeamRole = async (memberEmail: string, newRole: Role) => {
    if (!supabase) return false;
    setBusy(true);
    const { error } = await supabase.rpc("set_team_role", { member_email: memberEmail, new_role: newRole });
    setBusy(false);
    setMessage(
      error
        ? { tone: "error", text: explain(error, dict) }
        : { tone: "success", text: fill(t.added, { email: memberEmail.trim(), role: roleName[newRole] }) },
    );
    team.mutate();
    return !error;
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (email.trim() && (await setTeamRole(email, role))) setEmail("");
  };

  const remove = async (member: TeamMember) => {
    if (!supabase || !window.confirm(fill(t.removeConfirm, { email: member.email ?? "" }))) return;
    const { error } = await supabase.rpc("remove_team_member", { member: member.user_id });
    setMessage(error ? { tone: "error", text: explain(error, dict) } : null);
    team.mutate();
  };

  if (team.isLoading) return <Spinner label={dict.common.loading} />;
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{dict.dashboard.tabs.team}</h2>
        <p className="text-sm text-stone-600">{t.lead}</p>
      </div>
      {team.error && <Notice tone="error">{explain(team.error, dict)}</Notice>}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-stone-500">
              <th className="px-2 py-2 text-start font-medium">{t.email}</th>
              <th className="px-2 py-2 text-start font-medium">{t.role}</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {(team.data ?? []).map((member) => (
              <tr key={member.user_id} className="border-b border-stone-100">
                <td className="px-2 py-2">
                  <span dir="ltr">{member.email}</span>
                  {member.user_id === user?.id && <span className="ms-2 text-xs text-stone-500">({dict.dashboard.you})</span>}
                </td>
                <td className="px-2 py-2">
                  {member.role === "job" ? (
                    <span className="text-stone-500">{t.jobNote}</span>
                  ) : (
                    <select
                      aria-label={`${t.role}: ${member.email}`}
                      value={member.role}
                      disabled={busy}
                      onChange={(event) => member.email && setTeamRole(member.email, event.target.value as Role)}
                      className="rounded-md border border-stone-300 bg-white px-2 py-1.5"
                    >
                      {ROLES.map((value) => (
                        <option key={value} value={value}>
                          {roleName[value]}
                        </option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="px-2 py-2 text-end">
                  {member.role !== "job" && (
                    <button type="button" onClick={() => remove(member)} className={buttonClass.danger}>
                      {t.remove}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form onSubmit={add} className="space-y-2 rounded-xl border border-stone-200 p-3">
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="team-email">{t.email}</label>
          <input
            id="team-email"
            type="email"
            dir="ltr"
            required
            placeholder={t.email}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={`${inputClass} min-w-0 flex-1`}
          />
          <label className="sr-only" htmlFor="team-role">{t.role}</label>
          <select id="team-role" value={role} onChange={(event) => setRole(event.target.value as Role)} className={`${inputClass} w-auto`}>
            {ROLES.map((value) => (
              <option key={value} value={value}>
                {roleName[value]}
              </option>
            ))}
          </select>
          <button type="submit" disabled={busy} className={buttonClass.primary}>
            {t.add}
          </button>
        </div>
        <p className="text-xs text-stone-500">{t.addHint}</p>
      </form>
    </Card>
  );
}
