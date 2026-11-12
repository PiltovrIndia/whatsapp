"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Check, ExternalLink, Loader2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, formatDate } from "@/lib/api-client";
import { formatInr, formatLimit } from "@/lib/plans";

let checkoutPromise = null;
function loadCheckout() {
  if (typeof window === "undefined") return Promise.reject(new Error("No window"));
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (checkoutPromise) return checkoutPromise;
  checkoutPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(window.Razorpay);
    script.onerror = () => {
      checkoutPromise = null;
      reject(new Error("Couldn't load Razorpay. Check your connection or ad blocker, then try again."));
    };
    document.body.appendChild(script);
  });
  return checkoutPromise;
}

const limitValue = (value) => formatLimit(value === null ? Infinity : value);

function features(plan) {
  const l = plan.limits;
  return [
    `${limitValue(l.contacts)} contacts`,
    `${limitValue(l.members)} team member${l.members === 1 ? "" : "s"}`,
    l.ownNumber ? "Your own WhatsApp number" : "Shared TxtIt number only",
    l.api ? "Developer API and webhooks" : null,
    l.sharedMessages ? `${limitValue(l.sharedMessages)} messages on the shared number` : null,
  ].filter(Boolean);
}

function Meter({ label, used, limit }) {
  const unlimited = limit === null;
  const pct = unlimited || !limit ? 0 : Math.min(100, Math.round((used / limit) * 100));
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="text-[#555]">{label}</span>
        <span className="font-medium">{used.toLocaleString("en-IN")} {unlimited ? "" : `/ ${limitValue(limit)}`}</span>
      </div>
      {!unlimited ? (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#eee]">
          <div className={`h-full rounded-full ${pct >= 90 && limit >= 10 ? "bg-[#b42318]" : "bg-[#107c41]"}`} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
    </div>
  );
}

function statusLine(e) {
  const daysLeft = (date) => Math.max(0, Math.ceil((new Date(date) - Date.now()) / 86400000));
  if (e.plan === "internal") return { tone: "ok", text: "Complimentary plan. No limits and no charges." };
  if (!e.active) {
    return {
      tone: "bad",
      text: e.reason === "trial_ended" ? "Your free trial has ended. Choose a plan to keep sending."
        : e.reason === "payment_failed" ? "Your payment failed and sending is paused. Subscribe again to continue."
          : "Your plan has ended. Choose a plan to keep sending.",
    };
  }
  if (e.status === "trialing") return { tone: daysLeft(e.trialEndsAt) <= 3 ? "warn" : "ok", text: `Free trial: ${daysLeft(e.trialEndsAt)} day(s) left, ends ${formatDate(e.trialEndsAt, { time: false })}.` };
  if (e.status === "past_due") return { tone: "warn", text: `Your last payment failed. Razorpay will retry. Sending stops on ${formatDate(e.graceUntil, { time: false })} unless the payment goes through.` };
  if (e.cancelAtPeriodEnd || e.status === "cancelled") return { tone: "warn", text: `Cancelled. Your plan works until ${formatDate(e.currentPeriodEnd, { time: false })}.` };
  return { tone: "ok", text: e.currentPeriodEnd ? `Active. Renews on ${formatDate(e.currentPeriodEnd, { time: false })}.` : "Active." };
}

export default function BillingPage() {
  const [data, setData] = useState(null);
  const [user, setUser] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await api("/api/billing"));
    } catch (error) {
      toast.error(error.message);
    }
  }, []);

  useEffect(() => {
    api("/api/auth/me").then((res) => setUser(res.user)).catch(() => {});
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function subscribe(plan) {
    setBusy(plan.code);
    try {
      const [Razorpay, order] = await Promise.all([
        loadCheckout(),
        api("/api/billing/subscribe", { method: "POST", body: { plan: plan.code } }),
      ]);
      const checkout = new Razorpay({
        key: order.keyId,
        subscription_id: order.subscriptionId,
        name: "TxtIt",
        description: `${order.planName} plan, monthly`,
        image: `${window.location.origin}/txtit-logo.png`,
        prefill: order.prefill,
        notes: { plan: order.plan },
        theme: { color: "#075e54" },
        handler: async (response) => {
          try {
            await api("/api/billing/verify", {
              method: "POST",
              body: {
                paymentId: response.razorpay_payment_id,
                subscriptionId: response.razorpay_subscription_id,
                signature: response.razorpay_signature,
              },
            });
            toast.success(`You're on the ${order.planName} plan`);
          } catch (error) {
            toast.error(error.message);
          } finally {
            setBusy(null);
            load();
          }
        },
        modal: { ondismiss: () => setBusy(null) },
      });
      checkout.on("payment.failed", (response) => {
        toast.error(response?.error?.description || "The payment failed. Please try again.");
      });
      checkout.open();
    } catch (error) {
      toast.error(error.message);
      setBusy(null);
    }
  }

  async function cancel() {
    if (!window.confirm("Cancel your subscription? Your plan keeps working until the end of the period you've paid for, then sending stops.")) return;
    setBusy("cancel");
    try {
      await api("/api/billing/cancel", { method: "POST" });
      toast.success("Subscription cancelled");
      load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(null);
    }
  }

  const e = data?.entitlements;
  const canManage = ["owner", "admin"].includes(user?.role);
  const line = e ? statusLine(e) : null;
  const toneClass = { ok: "bg-[#edf6ef] text-[#1f4d2c]", warn: "bg-[#fffaf0] text-[#7a5200]", bad: "bg-[#fdf3f2] text-[#7a271a]" };
  const onPaidPlan = e && ["starter", "growth"].includes(e.plan) && e.active;

  return (
    <AppShell title="Billing" eyebrow="Settings">
      {!data ? <p className="text-sm text-[#888]">Loading…</p> : (
        <div className="space-y-5">
          <Card className="rounded-lg border-[#e6e6e6] shadow-none">
            <CardHeader><CardTitle>Current plan: {e.planName}</CardTitle></CardHeader>
            <CardContent className="space-y-5">
              <div className={`flex items-start gap-2 rounded-lg p-3 text-sm ${toneClass[line.tone]}`}>
                {line.tone !== "ok" ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <Check className="mt-0.5 size-4 shrink-0" />}
                <span>{line.text}</span>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Meter label="Contacts" used={data.usage.contacts} limit={e.limits.contacts} />
                <Meter label="Team members" used={data.usage.members} limit={e.limits.members} />
                {e.limits.sharedMessages !== 0 ? (
                  <Meter label="Messages on the shared number" used={data.usage.sharedMessages} limit={e.limits.sharedMessages} />
                ) : null}
              </div>
              {onPaidPlan && !e.cancelAtPeriodEnd && user?.role === "owner" ? (
                <Button variant="outline" onClick={cancel} disabled={busy === "cancel"} className="text-[#b42318] hover:text-[#b42318]">
                  {busy === "cancel" ? <Loader2 className="size-4 animate-spin" /> : null} Cancel subscription
                </Button>
              ) : null}
            </CardContent>
          </Card>

          {!data.paymentsConfigured ? (
            <p className="rounded-lg bg-[#fffaf0] p-3 text-sm text-[#7a5200]">Online payments aren&apos;t set up on this server yet (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET).</p>
          ) : null}

          <div className="grid gap-4 md:grid-cols-3">
            {data.plans.map((plan) => {
              const current = e.plan === plan.code && (e.active || plan.code === "trial");
              const paid = plan.code !== "trial";
              return (
                <Card key={plan.code} className={`flex flex-col rounded-lg shadow-none ${current ? "border-[#1a1a1a]" : "border-[#e6e6e6]"}`}>
                  <CardHeader>
                    <CardTitle className="flex items-center justify-between">
                      {plan.name}
                      {current ? <span className="rounded-full bg-[#1a1a1a] px-2 py-0.5 text-[11px] font-semibold text-white">Current</span> : null}
                    </CardTitle>
                    <p className="text-2xl font-semibold tracking-[-.02em]">
                      {paid ? formatInr(plan.priceInr) : "Free"}
                      {paid ? <span className="text-sm font-normal text-[#777]"> / month + GST</span> : <span className="text-sm font-normal text-[#777]"> for 14 days</span>}
                    </p>
                    {paid ? <p className="text-xs text-[#888]">{formatInr(plan.chargePaise / 100)} charged monthly including 18% GST</p> : null}
                    <p className="text-sm text-[#666]">{plan.tagline}</p>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col">
                    <ul className="flex-1 space-y-1.5 text-sm">
                      {features(plan).map((item) => (
                        <li key={item} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-[#107c41]" />{item}</li>
                      ))}
                    </ul>
                    {paid ? (
                      <Button
                        className="mt-4 w-full bg-[#1a1a1a] hover:bg-black"
                        disabled={!canManage || !data.paymentsConfigured || Boolean(busy) || e.plan === "internal" || (current && e.status === "active" && !e.cancelAtPeriodEnd)}
                        onClick={() => subscribe(plan)}
                      >
                        {busy === plan.code ? <Loader2 className="size-4 animate-spin" /> : null}
                        {current && e.status === "active" && !e.cancelAtPeriodEnd ? "Your plan" : onPaidPlan && e.plan !== plan.code ? `Switch to ${plan.name}` : `Choose ${plan.name}`}
                      </Button>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
          <p className="text-xs leading-5 text-[#888]">
            Plans renew monthly through Razorpay (UPI Autopay, cards or bank mandate). Switching plans starts the new plan
            today; unused days on the old plan aren&apos;t refunded. Meta charges for WhatsApp messages on your own number
            separately, directly to your WhatsApp account. {canManage ? "" : "Only owners and admins can change the plan."}{" "}
            See our <a href="/refunds" className="underline">cancellation and refund policy</a>.
          </p>

          <Card className="rounded-lg border-[#e6e6e6] shadow-none">
            <CardHeader><CardTitle>Payments</CardTitle></CardHeader>
            <CardContent>
              {data.payments.length ? (
                <ul className="divide-y divide-[#f0f0f0]">
                  {data.payments.map((payment) => (
                    <li key={payment.razorpay_payment_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                      <span>{formatDate(payment.paid_at, { time: false })} · {payment.plan ? payment.plan[0].toUpperCase() + payment.plan.slice(1) : "Subscription"}</span>
                      <span className="flex items-center gap-4">
                        <span className="font-medium">{formatInr(payment.amount_paise / 100)}</span>
                        <span className="capitalize text-[#777]">{payment.status}</span>
                        {payment.invoice_url ? (
                          <a href={payment.invoice_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">Invoice <ExternalLink className="size-3" /></a>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-[#888]">No payments yet.</p>}
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
