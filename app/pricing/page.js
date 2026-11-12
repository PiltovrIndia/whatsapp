import Link from "next/link";
import { Check } from "lucide-react";
import { LegalPage } from "@/components/legal-page";
import { PLANS, TRIAL_DAYS, chargePaise, formatInr, formatLimit } from "@/lib/plans";

export const metadata = {
  title: "Pricing · TxtIt",
  description: "Simple monthly plans for WhatsApp business messaging with TxtIt. Start with a free trial.",
};

function features(plan) {
  const l = plan.limits;
  return [
    `${formatLimit(l.contacts)} contacts`,
    `${formatLimit(l.members)} team member${l.members === 1 ? "" : "s"}`,
    l.ownNumber ? "Send from your own WhatsApp number" : "Send from the shared TxtIt number",
    l.sharedMessages ? `${formatLimit(l.sharedMessages)} messages included` : "Campaigns, templates and delivery tracking",
    l.api ? "Developer API and signed webhooks" : null,
  ].filter(Boolean);
}

export default function PricingPage() {
  const plans = [PLANS.trial, PLANS.starter, PLANS.growth];
  return (
    <LegalPage
      wide
      hideEffective
      eyebrow="Pricing"
      title="Simple monthly plans"
      intro={<p>Start free for {TRIAL_DAYS} days, no card needed. Upgrade when you&apos;re ready to send from your own number.</p>}
    >
      <div className="grid gap-4 md:grid-cols-3">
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
      <div className="space-y-2 text-sm text-[#555]">
        <p><strong>WhatsApp message charges.</strong> On your own number, Meta charges for WhatsApp messages separately, directly to your WhatsApp Business account, at Meta&apos;s published rates. TxtIt doesn&apos;t add anything to them.</p>
        <p><strong>Billing.</strong> Plans renew monthly through Razorpay (UPI Autopay, cards or bank mandate). Cancel any time from Settings → Billing; your plan works until the end of the paid month. See our <Link href="/refunds" className="underline">cancellation and refund policy</Link>.</p>
      </div>
    </LegalPage>
  );
}
