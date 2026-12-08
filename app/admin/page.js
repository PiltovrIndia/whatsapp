"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api, formatDate } from "@/lib/api-client";
import { TRIAL_DAYS } from "@/lib/plans";

function describe(row) {
  if (!row.plan) return "No subscription yet";
  if (row.plan === "internal") return "Complimentary";
  if (row.status === "trialing") return `Trial until ${formatDate(row.trial_ends_at, { time: false })}`;
  if (row.status === "active") return `${row.plan} · ${row.cancel_at_period_end ? "ends" : "renews"} ${formatDate(row.current_period_end, { time: false })}`;
  if (row.status === "past_due") return `${row.plan} · payment failed, grace until ${formatDate(row.grace_until, { time: false })}`;
  return `${row.plan} · ${row.status}`;
}

export default function AdminPage() {
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    try {
      setRows((await api("/api/admin/subscriptions")).workspaces);
    } catch (error) {
      toast.error(error.status === 404 ? "This page is only for platform admins." : error.message);
      setRows([]);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function act(row, action, label) {
    if (!window.confirm(`${label} for ${row.name}?`)) return;
    try {
      await api("/api/admin/subscriptions", { method: "POST", body: { organizationId: row.id, action } });
      toast.success(`${label}: ${row.name}`);
      load();
    } catch (error) {
      toast.error(error.message);
    }
  }

  const visible = (rows || []).filter((row) => !filter || `${row.name} ${row.owner_email}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <AppShell title="Workspaces" eyebrow="Platform admin">
      <Card className="rounded-lg border-[#e6e6e6] shadow-none">
        <CardContent className="pt-5">
          <input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter by workspace or owner email"
            className="mb-4 h-9 w-full rounded-md border border-[#e3e3e3] px-3 text-sm sm:max-w-sm"
          />
          {!rows ? <p className="text-sm text-[#888]">Loading…</p> : visible.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-[#888]">
                  <tr><th className="py-2 pr-4">Workspace</th><th className="pr-4">Plan</th><th className="pr-4">Contacts</th><th className="pr-4">Shared msgs</th><th className="pr-4">Own number</th><th /></tr>
                </thead>
                <tbody className="divide-y divide-[#f0f0f0]">
                  {visible.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 pr-4"><div className="font-medium">{row.name}</div><div className="text-xs text-[#888]">{row.owner_email}</div></td>
                      <td className="pr-4 capitalize">{describe(row)}</td>
                      <td className="pr-4">{Number(row.contacts).toLocaleString("en-IN")}</td>
                      <td className="pr-4">{Number(row.shared_messages || 0).toLocaleString("en-IN")}</td>
                      <td className="pr-4">{Number(row.own_number) ? "Yes" : "No"}</td>
                      <td className="whitespace-nowrap py-2 text-right">
                        <Button size="sm" variant="outline" className="mr-1" onClick={() => act(row, "extend_trial", `Extend trial by ${TRIAL_DAYS} days`)}>+{TRIAL_DAYS} days</Button>
                        <Button size="sm" variant="outline" className="mr-1" onClick={() => act(row, "reset_trial", "Reset to a fresh trial")}>Reset trial</Button>
                        <Button size="sm" variant="outline" onClick={() => act(row, "comp", "Give a complimentary plan")}>Comp</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-[#888]">No workspaces.</p>}
        </CardContent>
      </Card>
    </AppShell>
  );
}
