import Link from "next/link";
import { LEGAL, LegalPage, LegalSection, Mail } from "@/components/legal-page";
import { TRIAL_DAYS } from "@/lib/plans";

export const metadata = {
  title: "Cancellation & Refunds · TxtIt",
  description: "How TxtIt subscriptions renew, how to cancel, and when refunds apply.",
};

const SECTIONS = [
  ["subscriptions", "Subscriptions and renewal"],
  ["cancel", "Cancelling"],
  ["refunds", "Refunds"],
  ["changes", "Changing plans"],
  ["failed", "Failed payments"],
  ["meta", "WhatsApp message charges"],
  ["delivery", "Delivery of the service"],
  ["contact", "Contact"],
];

export default function RefundsPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Cancellation & Refund Policy"
      sections={SECTIONS}
      intro={<p>This policy covers subscriptions to {LEGAL.product}, provided by {LEGAL.entity}. It forms part of our <Link href="/terms" className="underline underline-offset-2">Terms of Service</Link>.</p>}
    >
      <LegalSection id="subscriptions" title="1. Subscriptions and renewal">
        <ul>
          <li>New workspaces get a free {TRIAL_DAYS}-day trial. No payment details are needed for the trial.</li>
          <li>Paid plans (see <Link href="/pricing" className="underline underline-offset-2">pricing</Link>) are billed monthly in advance, in Indian rupees, including 18% GST, through our payment partner Razorpay.</li>
          <li>Your plan renews automatically every month on the same date until you cancel, using the payment method you authorised (UPI Autopay, card or bank mandate).</li>
        </ul>
      </LegalSection>

      <LegalSection id="cancel" title="2. Cancelling">
        <ul>
          <li>The workspace owner can cancel any time in <strong>Settings → Billing → Cancel subscription</strong>, or by emailing <Mail />.</li>
          <li>Cancellation stops future renewals. Your plan keeps working until the end of the month you&apos;ve already paid for; after that, sending stops. Your data stays available as described in our <Link href="/privacy" className="underline underline-offset-2">Privacy Policy</Link>.</li>
          <li>You can also revoke the payment mandate in your UPI app or bank, which has the same effect as cancelling.</li>
        </ul>
      </LegalSection>

      <LegalSection id="refunds" title="3. Refunds">
        <ul>
          <li>Subscription fees are for access to the service for the month and are <strong>not refundable</strong> for partially used months or unused features, except as below or where the law requires.</li>
          <li><strong>Duplicate or wrong charges:</strong> if you were charged twice, charged after cancelling, or charged the wrong amount because of an error on our side, we refund the extra amount in full.</li>
          <li><strong>Service unavailable:</strong> if {LEGAL.product} was unavailable for a significant part of a month because of a problem on our side, contact us and we will offer a fair partial refund or credit.</li>
          <li>To request a refund, email <Mail /> within 30 days of the charge with your workspace name and the Razorpay payment ID. We reply within 2 business days.</li>
          <li>Approved refunds go back to the original payment method within 5–7 business days of approval. Your bank may take longer to show it.</li>
        </ul>
      </LegalSection>

      <LegalSection id="changes" title="4. Changing plans">
        <p>When you switch plans, the new plan starts immediately and is charged in full that day; the new billing date is the day you switched. Unused days on the previous plan are not refunded or carried over.</p>
      </LegalSection>

      <LegalSection id="failed" title="5. Failed payments">
        <p>If a renewal payment fails, Razorpay retries it over the following days and your plan keeps working for a 7-day grace period. If the payment still hasn&apos;t gone through after that, sending pauses until you subscribe again. We never delete your data because of a failed payment.</p>
      </LegalSection>

      <LegalSection id="meta" title="6. WhatsApp message charges">
        <p>When you send from your own WhatsApp number, Meta charges you directly for WhatsApp messages through your WhatsApp Business account. Those charges are between you and Meta, are not collected by {LEGAL.entity}, and are not covered by this policy.</p>
      </LegalSection>

      <LegalSection id="delivery" title="7. Delivery of the service">
        <p>{LEGAL.product} is an online software service. There is no physical product or shipping. Your plan is activated immediately after a successful payment, and you can use it from {LEGAL.domains.join(" or ")}.</p>
      </LegalSection>

      <LegalSection id="contact" title="8. Contact">
        <p>Questions about billing, cancellations or refunds: <Mail />.</p>
      </LegalSection>
    </LegalPage>
  );
}
