import Link from "next/link";
import { LEGAL, LegalPage, LegalSection, Mail } from "@/components/legal-page";

export const metadata = {
  title: "Contact · TxtIt",
  description: "How to reach the TxtIt team for support, billing and privacy questions.",
};

export default function ContactPage() {
  return (
    <LegalPage
      hideEffective
      eyebrow="Contact"
      title="Contact us"
      intro={<p>{LEGAL.product} is a product of {LEGAL.entity}, India. We&apos;re happy to help with setup, billing and anything else.</p>}
    >
      <LegalSection id="email" title="Email">
        <p>Support, billing, privacy and legal notices: <Mail />. We reply within 1 business day, Monday to Friday.</p>
      </LegalSection>
      <LegalSection id="billing" title="Billing and refunds">
        <p>Please include your workspace name and, for a payment, the Razorpay payment ID. See our <Link href="/refunds" className="underline underline-offset-2">cancellation and refund policy</Link>.</p>
      </LegalSection>
      <LegalSection id="stop" title="Received a message you didn't want?">
        <p>Reply STOP to the business that sent it, or email us the sender&apos;s number and we&apos;ll look into it.</p>
      </LegalSection>
    </LegalPage>
  );
}
