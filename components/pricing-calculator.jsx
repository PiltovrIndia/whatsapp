"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FREE_SERVICE_PER_NUMBER, MESSAGE_RATES, PAID_PLANS, PLANS, estimateMonthly, formatInr, formatRate } from "@/lib/plans";

const FIELDS = [
  { key: "marketing", hint: `${formatRate(MESSAGE_RATES.marketing.inr)} each` },
  { key: "utility", hint: `${formatRate(MESSAGE_RATES.utility.inr)} each` },
  { key: "authentication", hint: `${formatRate(MESSAGE_RATES.authentication.inr)} each` },
  { key: "service", hint: `${formatRate(MESSAGE_RATES.service.inr)} each after ${FREE_SERVICE_PER_NUMBER.toLocaleString("en-IN")} free per number` },
];

const inr = (value) => `₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function PricingCalculator() {
  const [plan, setPlan] = useState("growth");
  const [counts, setCounts] = useState({ marketing: "3000", utility: "10000", authentication: "0", service: "0", numbers: "1" });
  const set = (key) => (event) => setCounts((prev) => ({ ...prev, [key]: event.target.value }));
  const e = estimateMonthly({ plan, ...counts });

  return (
    <div className="grid gap-6 rounded-xl border border-[#e6e6e6] p-6 md:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="calc-plan">Plan</Label>
          <select
            id="calc-plan"
            value={plan}
            onChange={(event) => setPlan(event.target.value)}
            className="h-9 w-full rounded-md border border-[#e0e0e0] bg-white px-3 text-sm"
          >
            {PAID_PLANS.map((code) => (
              <option key={code} value={code}>{PLANS[code].name} · {formatInr(PLANS[code].priceInr)} / month</option>
            ))}
          </select>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map(({ key, hint }) => (
            <div key={key} className="space-y-1.5">
              <Label htmlFor={`calc-${key}`}>{MESSAGE_RATES[key].label} messages / month</Label>
              <Input id={`calc-${key}`} type="number" min="0" step="1" inputMode="numeric" value={counts[key]} onChange={set(key)} />
              <p className="text-xs text-[#888]">{hint}</p>
            </div>
          ))}
          <div className="space-y-1.5">
            <Label htmlFor="calc-numbers">Business numbers</Label>
            <Input id="calc-numbers" type="number" min="1" step="1" inputMode="numeric" value={counts.numbers} onChange={set("numbers")} />
            <p className="text-xs text-[#888]">Service replies are assumed to be spread evenly across numbers</p>
          </div>
        </div>
      </div>

      <dl className="space-y-2 rounded-lg bg-[#fafafa] p-5 text-sm" aria-live="polite">
        <div className="flex justify-between"><dt className="text-[#555]">{PLANS[plan].name} plan</dt><dd>{inr(e.planFee)}</dd></div>
        <div className="flex justify-between"><dt className="text-[#555]">Messages</dt><dd>{inr(e.messages)}</dd></div>
        {e.freeService > 0 ? (
          <p className="text-xs text-[#888]">Includes {e.freeService.toLocaleString("en-IN")} free service messages</p>
        ) : null}
        <div className="flex justify-between border-t border-[#e6e6e6] pt-2"><dt className="text-[#555]">Before GST</dt><dd>{inr(e.planFee + e.messages)}</dd></div>
        <div className="flex justify-between"><dt className="text-[#555]">GST (18%)</dt><dd>{inr(e.gst)}</dd></div>
        <div className="flex justify-between border-t border-[#e6e6e6] pt-2 text-base font-semibold text-[#1a1a1a]"><dt>Total per month</dt><dd>{inr(e.total)}</dd></div>
        <p className="pt-1 text-xs text-[#888]">An estimate. You pay only for delivered messages.</p>
      </dl>
    </div>
  );
}
