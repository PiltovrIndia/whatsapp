import Link from "next/link";
import { Check } from "lucide-react";
import { LegalPage } from "@/components/legal-page";
import { PricingCalculator } from "@/components/pricing-calculator";
import { FREE_SERVICE_PER_NUMBER, MESSAGE_RATES, PLANS, TRIAL_DAYS, chargePaise, formatInr, formatLimit, formatRate } from "@/lib/plans";

export const metadata = {
  title: "Pricing · TxtIt",
  description: "Simple monthly plans for WhatsApp business messaging with TxtIt. Unlimited team members, per-message rates and a free trial.",
};

function features(plan) {
  const l = plan.limits;
  return [
    `${formatLimit(l.contacts)} contacts`,
    "Unlimited team members",
    l.ownNumber ? "Send from your own WhatsApp number" : "Send from the shared TxtIt number",
    l.sharedMessages ? `${formatLimit(l.sharedMessages)} messages included` : "Campaigns, templates and delivery tracking",
    l.api ? "Developer API and signed webhooks" : null,
  ].filter(Boolean);
}

const RATE_ROWS = [
  ["marketing", "Offers, announcements and other promotional messages"],
  ["utility", "Updates about an order, booking, fee or account"],
  ["authentication", "One-time passcodes"],
  ["service", `Replies to messages your customers send you. First ${FREE_SERVICE_PER_NUMBER.toLocaleString("en-IN")} free per business number per month`],
];

export default function PricingPage() {
  const plans = [PLANS.trial, PLANS.starter, PLANS.growth, PLANS.scale];
  return (
    <LegalPage
      wide
      hideEffective
      eyebrow="Pricing"
      title="Simple monthly plans"
      intro={<p>Start free for {TRIAL_DAYS} days, no card needed. Every plan includes unlimited team members. Prices exclude 18% GST.</p>}
    >
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => {
          const paid = plan.priceInr > 0;
          return (
            <div key={plan.code} className={`flex flex-col rounded-xl border p-6 ${plan.code === "growth" ? "border-[#1a1a1a]" : "border-[#e6e6e6]"}`}>
              <h2 className="text-lg font-semibold text-[#1a1a1a]">{plan.name}</h2>
              <p className="mt-2 text-3xl font-semibold tracking-[-.02em] text-[#1a1a1a]">
                {paid ? formatInr(plan.priceInr) : "Free"}
                <span className="text-sm font-normal text-[#777]">{paid ? " / month + GST" : ` for ${TRIAL_DAYS} days`}</span>
              </p>
              {paid ? <p className="mt-1 text-xs text-[#888]">{formatInr(chargePaise(plan.code) / 100)} per month including 18% GST</p> : null}
              <p className="mt-3 text-sm text-[#666]">{plan.tagline}</p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {features(plan).map((item) => (
                  <li key={item} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-[#107c41]" />{item}</li>
                ))}
              </ul>
              <Link href="/signup" className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-[#1a1a1a] px-4 text-sm font-semibold text-white hover:bg-black">
                {paid ? `Start with ${plan.name}` : "Start free trial"}
              </Link>
            </div>
          );
        })}
      </div>

      <section id="rates" className="scroll-mt-20 space-y-4">
        <div>
          <h2 className="text-xl font-semibold tracking-[-.01em] text-[#1a1a1a]">Message rates</h2>
          <p className="mt-1 text-sm text-[#555]">Per delivered message, the same on every plan, plus GST. These are Meta&apos;s published WhatsApp rates plus a 15% TxtIt fee.</p>
        </div>
        <div className="overflow-x-auto rounded-xl border border-[#e6e6e6]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#fafafa] text-[#555]">
              <tr><th className="px-4 py-2.5 font-medium">Message type</th><th className="px-4 py-2.5 font-medium">Rate</th><th className="px-4 py-2.5 font-medium">Used for</th></tr>
            </thead>
            <tbody>
              {RATE_ROWS.map(([key, note]) => (
                <tr key={key} className="border-t border-[#ececec]">
                  <td className="px-4 py-3 font-medium text-[#1a1a1a]">{MESSAGE_RATES[key].label}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatRate(MESSAGE_RATES[key].inr)} / message</td>
                  <td className="px-4 py-3 text-[#555]">{note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="calculator" className="scroll-mt-20 space-y-4">
        <div>
          <h2 className="text-xl font-semibold tracking-[-.01em] text-[#1a1a1a]">Estimate your monthly bill</h2>
          <p className="mt-1 text-sm text-[#555]">For example, an institute on Growth sending 10,000 utility and 3,000 marketing messages a month pays {formatInr(PLANS.growth.priceInr)} for the plan and ₹4,290 for messages, plus GST.</p>
        </div>
        <PricingCalculator />
      </section>

      <div className="space-y-2 text-sm text-[#555]">
        <p><strong>WhatsApp message charges.</strong> Meta&apos;s per-message charges apply at the rates above, billed through TxtIt.</p>
        <p><strong>Billing.</strong> Plans renew monthly through Razorpay (UPI Autopay, cards or bank mandate). Cancel any time from Settings → Billing; your plan works until the end of the paid month. See our <Link href="/refunds" className="underline">cancellation and refund policy</Link>.</p>
      </div>
    </LegalPage>
  );
}
