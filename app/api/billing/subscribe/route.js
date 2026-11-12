import { z } from "zod";
import { requireRole, requireSession } from "@/lib/server/auth";
import { query } from "@/lib/server/db";
import { handleApiError, httpError, jsonOk } from "@/lib/server/http";
import { getEntitlements, getSubscription } from "@/lib/server/billing";
import {
  cancelRazorpaySubscription,
  createRazorpaySubscription,
  ensureRazorpayPlan,
  fetchRazorpaySubscription,
} from "@/lib/server/razorpay";
import { PAID_PLANS, chargePaise, planFor } from "@/lib/plans";

const schema = z.object({ plan: z.enum(PAID_PLANS) });

/** Creates a Razorpay subscription for Checkout. It goes live once paid. */
export async function POST(request) {
  try {
    const session = await requireSession();
    requireRole(session, ["owner", "admin"]);
    const { plan } = schema.parse(await request.json());

    const entitlements = await getEntitlements(session.organization_id);
    if (entitlements.plan === "internal") throw httpError(409, "This workspace is on a complimentary plan.");
    if (entitlements.plan === plan && entitlements.status === "active" && !entitlements.cancelAtPeriodEnd) {
      throw httpError(409, `You're already on the ${planFor(plan).name} plan.`);
    }

    // Drop an earlier checkout that was never paid.
    const row = await getSubscription(session.organization_id);
    if (row?.pending_razorpay_subscription_id) {
      const old = await fetchRazorpaySubscription(row.pending_razorpay_subscription_id).catch(() => null);
      if (old && old.status === "created") {
        await cancelRazorpaySubscription(old.id, { atCycleEnd: false }).catch(() => {});
      }
    }

    const planId = await ensureRazorpayPlan(plan);
    const subscription = await createRazorpaySubscription({
      planId,
      organizationId: session.organization_id,
      planCode: plan,
      email: session.email,
    });
    await query(
      `UPDATE subscriptions SET pending_razorpay_subscription_id = :id, pending_plan = :plan
       WHERE organization_id = :organizationId`,
      { id: subscription.id, plan, organizationId: session.organization_id }
    );

    return jsonOk({
      subscriptionId: subscription.id,
      keyId: process.env.RAZORPAY_KEY_ID,
      plan,
      planName: planFor(plan).name,
      amountPaise: chargePaise(plan),
      prefill: { name: session.full_name || "", email: session.email || "" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
