// Subscription plans. Pure data + helpers, shared by client and server.
// Change prices or limits here; a new price creates a new Razorpay plan automatically.

export const GST_RATE = 0.18;
export const TRIAL_DAYS = 7;
export const GRACE_DAYS = 7;

export const PLANS = {
  trial: {
    code: "trial",
    name: "Trial",
    priceInr: 0,
    tagline: "Try TxtIt on the shared number, no card needed",
    limits: { contacts: 500, members: Infinity, ownNumber: false, api: false, sharedMessages: 100 },
  },
  starter: {
    code: "starter",
    name: "Starter",
    priceInr: 999,
    tagline: "For small teams sending from their own number",
    limits: { contacts: 5000, members: Infinity, ownNumber: true, api: false, sharedMessages: 0 },
  },
  growth: {
    code: "growth",
    name: "Growth",
    priceInr: 1999,
    tagline: "Bigger audiences and the developer API",
    limits: { contacts: 50000, members: Infinity, ownNumber: true, api: true, sharedMessages: 0 },
  },
  scale: {
    code: "scale",
    name: "Scale",
    priceInr: 3999,
    tagline: "Unlimited contacts for high-volume senders",
    limits: { contacts: Infinity, members: Infinity, ownNumber: true, api: true, sharedMessages: 0 },
  },
  internal: {
    code: "internal",
    name: "Internal",
    priceInr: 0,
    tagline: "Complimentary, no limits",
    limits: { contacts: Infinity, members: Infinity, ownNumber: true, api: true, sharedMessages: Infinity },
  },
};

export const PAID_PLANS = ["starter", "growth", "scale"];

// Per delivered message, in rupees: Meta's published rates plus TxtIt's 15% fee. Same on every plan.
export const MESSAGE_RATES = {
  marketing: { label: "Marketing", inr: 0.99 },
  utility: { label: "Utility", inr: 0.132 },
  authentication: { label: "Authentication", inr: 0.132 },
  service: { label: "Service", inr: 0.132 },
};
export const FREE_SERVICE_PER_NUMBER = 1000; // per business number per month

// Rates in thousandths of a rupee, so estimates are exact integer sums.
const rateMilli = (category) => Math.round(MESSAGE_RATES[category].inr * 1000);
const count = (value) => Math.max(0, Math.floor(Number(value) || 0));

/**
 * Monthly cost estimate in rupees for a plan and message volumes.
 * Service replies are assumed to be spread evenly across `numbers`, each of
 * which gets FREE_SERVICE_PER_NUMBER free service messages.
 */
export function estimateMonthly({ plan = "starter", marketing = 0, utility = 0, authentication = 0, service = 0, numbers = 1 } = {}) {
  const freeService = Math.min(count(service), FREE_SERVICE_PER_NUMBER * Math.max(1, count(numbers)));
  const billableService = count(service) - freeService;
  const milli =
    count(marketing) * rateMilli("marketing") +
    count(utility) * rateMilli("utility") +
    count(authentication) * rateMilli("authentication") +
    billableService * rateMilli("service");
  const planFee = planFor(plan).priceInr;
  const messages = milli / 1000;
  const gst = Math.round((planFee + messages) * GST_RATE * 100) / 100;
  return { planFee, messages, freeService, billableService, gst, total: Math.round((planFee + messages + gst) * 100) / 100 };
}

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

/** Per-message rates need three decimals: ₹0.132. */
export function formatRate(amount) {
  return `₹${Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 3 })}`;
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
