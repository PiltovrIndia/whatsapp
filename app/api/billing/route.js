import { requireSession } from "@/lib/server/auth";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { getEntitlements, getUsage, listPayments } from "@/lib/server/billing";
import { razorpayConfigured } from "@/lib/server/razorpay";
import { PAID_PLANS, PLANS, chargePaise } from "@/lib/plans";

/** Current plan, usage, available plans and payment history. */
export async function GET() {
  try {
    const session = await requireSession();
    const [entitlements, usage, payments] = await Promise.all([
      getEntitlements(session.organization_id),
      getUsage(session.organization_id),
      listPayments(session.organization_id),
    ]);
    const plans = ["trial", ...PAID_PLANS].map((code) => ({
      code,
      name: PLANS[code].name,
      priceInr: PLANS[code].priceInr,
      chargePaise: chargePaise(code),
      tagline: PLANS[code].tagline,
      limits: Object.fromEntries(Object.entries(PLANS[code].limits).map(([key, value]) => [key, value === Infinity ? null : value])),
    }));
    return jsonOk({
      entitlements: {
        ...entitlements,
        limits: Object.fromEntries(Object.entries(entitlements.limits).map(([key, value]) => [key, value === Infinity ? null : value])),
      },
      usage,
      plans,
      payments,
      paymentsConfigured: razorpayConfigured(),
      keyId: process.env.RAZORPAY_KEY_ID || null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
