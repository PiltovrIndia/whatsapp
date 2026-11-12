import crypto from "crypto";
import { query } from "@/lib/server/db";
import { chargePaise, planFor } from "@/lib/plans";

const TIMEOUT_MS = 20_000;

export function razorpayConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

function credentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) {
    const error = new Error("Payments aren't set up yet. Please contact support.");
    error.status = 503;
    throw error;
  }
  return { keyId, secret };
}

async function rzp(path, { method = "GET", body } = {}) {
  const { keyId, secret } = credentials();
  // RAZORPAY_API_BASE lets tests point at a mock.
  const base = process.env.RAZORPAY_API_BASE || "https://api.razorpay.com/v1";
  let response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString("base64")}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (cause) {
    const error = new Error(`Couldn't reach Razorpay: ${cause.message}`);
    error.status = 502;
    throw error;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.error?.code) {
    const error = new Error(data?.error?.description || `Razorpay request failed (${response.status}).`);
    error.status = response.status >= 500 ? 502 : 422;
    error.razorpay = data?.error || null;
    throw error;
  }
  return data;
}

/** Returns the Razorpay plan id for a plan at its current price, creating it once. */
export async function ensureRazorpayPlan(code) {
  const amount = chargePaise(code);
  const [existing] = await query(
    "SELECT razorpay_plan_id FROM razorpay_plans WHERE plan_code = :code AND amount_paise = :amount",
    { code, amount }
  );
  if (existing) return existing.razorpay_plan_id;

  const plan = planFor(code);
  const created = await rzp("/plans", {
    method: "POST",
    body: {
      period: "monthly",
      interval: 1,
      item: {
        name: `TxtIt ${plan.name}`,
        amount,
        currency: "INR",
        description: `TxtIt ${plan.name} plan, ₹${plan.priceInr} + 18% GST per month`,
      },
      notes: { plan_code: code },
    },
  });
  await query(
    `INSERT INTO razorpay_plans (plan_code, amount_paise, razorpay_plan_id) VALUES (:code, :amount, :id)
     ON DUPLICATE KEY UPDATE plan_code = plan_code`,
    { code, amount, id: created.id }
  );
  const [saved] = await query(
    "SELECT razorpay_plan_id FROM razorpay_plans WHERE plan_code = :code AND amount_paise = :amount",
    { code, amount }
  );
  return saved.razorpay_plan_id;
}

export async function planCodeForRazorpayPlan(razorpayPlanId) {
  const [row] = await query("SELECT plan_code FROM razorpay_plans WHERE razorpay_plan_id = :id", { id: razorpayPlanId });
  return row?.plan_code || null;
}

export async function createRazorpaySubscription({ planId, organizationId, planCode, email }) {
  return rzp("/subscriptions", {
    method: "POST",
    body: {
      plan_id: planId,
      // Monthly for up to 10 years; customers cancel from Settings → Billing.
      total_count: 120,
      quantity: 1,
      customer_notify: 1,
      notes: { organization_id: organizationId, plan_code: planCode, email: email || "" },
    },
  });
}

export async function fetchRazorpaySubscription(id) {
  return rzp(`/subscriptions/${id}`);
}

export async function cancelRazorpaySubscription(id, { atCycleEnd = true } = {}) {
  return rzp(`/subscriptions/${id}/cancel`, { method: "POST", body: { cancel_at_cycle_end: atCycleEnd ? 1 : 0 } });
}

export async function fetchRazorpayPayment(id) {
  return rzp(`/payments/${id}`);
}

export async function fetchRazorpayInvoice(id) {
  return rzp(`/invoices/${id}`);
}

function safeEqualHex(expected, received) {
  const a = Buffer.from(String(expected));
  const b = Buffer.from(String(received || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Checkout handler signature: HMAC_SHA256(payment_id + "|" + subscription_id, key_secret). */
export function verifyCheckoutSignature({ paymentId, subscriptionId, signature }) {
  const { secret } = credentials();
  const expected = crypto.createHmac("sha256", secret).update(`${paymentId}|${subscriptionId}`).digest("hex");
  return safeEqualHex(expected, signature);
}

/** Webhook signature: HMAC_SHA256(raw body, webhook secret). */
export function verifyRazorpayWebhook(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqualHex(expected, signature);
}
