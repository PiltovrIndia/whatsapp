// Subscription plans. Pure data + helpers, shared by client and server.
// Change prices or limits here; a new price creates a new Razorpay plan automatically.

export const GST_RATE = 0.18;
export const TRIAL_DAYS = 14;
export const GRACE_DAYS = 7;

export const PLANS = {
  trial: {
    code: "trial",
    name: "Trial",
    priceInr: 0,
    tagline: "Try TxtIt on the shared number, no card needed",
    limits: { contacts: 500, members: 1, ownNumber: false, api: false, sharedMessages: 100 },
  },
  starter: {
    code: "starter",
    name: "Starter",
    priceInr: 999,
    tagline: "For small teams sending from their own number",
    limits: { contacts: 5000, members: 3, ownNumber: true, api: false, sharedMessages: 0 },
  },
  growth: {
    code: "growth",
    name: "Growth",
    priceInr: 2999,
    tagline: "Bigger audiences, more seats and the developer API",
    limits: { contacts: 50000, members: 10, ownNumber: true, api: true, sharedMessages: 0 },
  },
  internal: {
    code: "internal",
    name: "Internal",
    priceInr: 0,
    tagline: "Complimentary, no limits",
    limits: { contacts: Infinity, members: Infinity, ownNumber: true, api: true, sharedMessages: Infinity },
  },
};

export const PAID_PLANS = ["starter", "growth"];

export function planFor(code) {
  return PLANS[code] || PLANS.trial;
}

/** Amount Razorpay charges each month: price plus GST, in paise. */
export function chargePaise(code) {
  return Math.round(planFor(code).priceInr * (1 + GST_RATE) * 100);
}

export function formatInr(amount) {
  return `₹${Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function formatLimit(value) {
  if (value === Infinity) return "Unlimited";
  return Number(value).toLocaleString("en-IN");
}

/**
 * Whether a workspace can use the product right now.
 *   active   – trial running, subscription paid, or within the grace period
 *   reason   – why not, for messages: trial_ended | payment_failed | cancelled
 */
export function evaluateSubscription(row, now = new Date()) {
  if (!row) return { active: false, reason: "no_subscription" };
  const at = (value) => (value ? new Date(value) : null);
  const plan = row.plan;

  if (plan === "internal") return { active: true, reason: null };
  if (row.status === "trialing") {
    const ends = at(row.trial_ends_at);
    return ends && ends > now ? { active: true, reason: null } : { active: false, reason: "trial_ended" };
  }
  if (row.status === "active") return { active: true, reason: null };
  if (row.status === "past_due") {
    const grace = at(row.grace_until);
    return grace && grace > now ? { active: true, reason: null, inGrace: true } : { active: false, reason: "payment_failed" };
  }
  if (row.status === "cancelled") {
    const end = at(row.current_period_end);
    return end && end > now ? { active: true, reason: null } : { active: false, reason: "cancelled" };
  }
  return { active: false, reason: "cancelled" };
}

export function inactiveMessage(reason) {
  switch (reason) {
    case "trial_ended": return "Your free trial has ended. Choose a plan in Settings → Billing to keep sending.";
    case "payment_failed": return "Your last payment failed and the grace period is over. Update your payment in Settings → Billing to keep sending.";
    default: return "This workspace has no active plan. Choose one in Settings → Billing to keep sending.";
  }
}

/**
 * Maps a Razorpay subscription status to ours.
 * https://razorpay.com/docs/payments/subscriptions/states/
 */
export function mapRazorpayStatus(status) {
  switch (status) {
    case "authenticated":
    case "active":
    case "resumed":
      return "active";
    case "pending":
    case "halted":
      return "past_due";
    case "cancelled":
      return "cancelled";
    case "completed":
    case "expired":
      return "expired";
    default:
      return null; // created, paused etc. – no change
  }
}
