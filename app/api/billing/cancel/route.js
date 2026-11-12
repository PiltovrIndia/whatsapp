import { requireRole, requireSession } from "@/lib/server/auth";
import { query } from "@/lib/server/db";
import { handleApiError, httpError, jsonOk } from "@/lib/server/http";
import { audit } from "@/lib/server/audit";
import { getSubscription } from "@/lib/server/billing";
import { cancelRazorpaySubscription } from "@/lib/server/razorpay";

/** Cancels at the end of the paid period; the plan keeps working until then. */
export async function POST() {
  try {
    const session = await requireSession();
    requireRole(session, ["owner"]);
    const row = await getSubscription(session.organization_id);
    if (!row?.razorpay_subscription_id || !["active", "past_due"].includes(row.status)) {
      throw httpError(409, "There's no active subscription to cancel.");
    }
    if (row.cancel_at_period_end) throw httpError(409, "Your subscription is already set to end.");

    // Failed payments: stop retrying now. Otherwise keep the paid period.
    const atCycleEnd = row.status === "active";
    await cancelRazorpaySubscription(row.razorpay_subscription_id, { atCycleEnd });
    await query(
      `UPDATE subscriptions SET cancel_at_period_end = :atCycleEnd,
         status = IF(:atCycleEnd, status, 'cancelled'),
         current_period_end = IF(:atCycleEnd, current_period_end, UTC_TIMESTAMP())
       WHERE organization_id = :organizationId`,
      { atCycleEnd: atCycleEnd ? 1 : 0, organizationId: session.organization_id }
    );
    await audit(session, "billing.cancel", { plan: row.plan, atCycleEnd });
    return jsonOk({ ok: true, endsAt: atCycleEnd ? row.current_period_end : new Date() });
  } catch (error) {
    return handleApiError(error);
  }
}
