import { z } from "zod";
import { requireSession } from "@/lib/server/auth";
import { handleApiError, httpError, jsonOk } from "@/lib/server/http";
import { applyRazorpaySubscription, getEntitlements, getSubscription, recordPayment } from "@/lib/server/billing";
import { fetchRazorpayPayment, fetchRazorpaySubscription, verifyCheckoutSignature } from "@/lib/server/razorpay";

const schema = z.object({
  paymentId: z.string().min(1).max(64),
  subscriptionId: z.string().min(1).max(64),
  signature: z.string().min(1).max(256),
});

/** Called by Checkout's success handler so the plan switches without waiting for the webhook. */
export async function POST(request) {
  try {
    const session = await requireSession();
    const payload = schema.parse(await request.json());
    const row = await getSubscription(session.organization_id);
    if (![row?.pending_razorpay_subscription_id, row?.razorpay_subscription_id].includes(payload.subscriptionId)) {
      throw httpError(404, "That subscription doesn't belong to this workspace.");
    }
    if (!verifyCheckoutSignature(payload)) throw httpError(400, "The payment signature didn't match. If you were charged, contact support.");

    const subscription = await fetchRazorpaySubscription(payload.subscriptionId);
    await applyRazorpaySubscription(subscription);
    const payment = await fetchRazorpayPayment(payload.paymentId).catch(() => null);
    if (payment) await recordPayment(session.organization_id, payment, subscription);

    return jsonOk({ ok: true, entitlements: await getEntitlements(session.organization_id) });
  } catch (error) {
    return handleApiError(error);
  }
}
