import crypto from "crypto";
import { query } from "@/lib/server/db";
import { httpError } from "@/lib/server/http";
import { audit } from "@/lib/server/audit";
import {
  GRACE_DAYS,
  TRIAL_DAYS,
  evaluateSubscription,
  formatLimit,
  inactiveMessage,
  mapRazorpayStatus,
  planFor,
} from "@/lib/plans";
import {
  cancelRazorpaySubscription,
  fetchRazorpayInvoice,
  planCodeForRazorpayPlan,
} from "@/lib/server/razorpay";

const fromUnix = (seconds) => (seconds ? new Date(Number(seconds) * 1000) : null);

/** The workspace's subscription row; new workspaces get a trial on first access. */
export async function getSubscription(organizationId) {
  let [row] = await query("SELECT * FROM subscriptions WHERE organization_id = :organizationId", { organizationId });
  if (row) return row;
  await query(
    `INSERT INTO subscriptions (organization_id, plan, status, trial_ends_at)
     SELECT id, 'trial', 'trialing', UTC_TIMESTAMP() + INTERVAL ${TRIAL_DAYS} DAY
     FROM organizations WHERE id = :organizationId
     ON DUPLICATE KEY UPDATE organization_id = organization_id`,
    { organizationId }
  );
  [row] = await query("SELECT * FROM subscriptions WHERE organization_id = :organizationId", { organizationId });
  return row || null;
}

export async function getUsage(organizationId) {
  const [[contacts], [members], [shared]] = await Promise.all([
    query("SELECT COUNT(*) AS n FROM contacts WHERE organization_id = :organizationId", { organizationId }),
    query("SELECT COUNT(*) AS n FROM memberships WHERE organization_id = :organizationId", { organizationId }),
    query(
      "SELECT count AS n FROM usage_counters WHERE organization_id = :organizationId AND metric = 'shared_messages'",
      { organizationId }
    ),
  ]);
  return {
    contacts: Number(contacts?.n || 0),
    members: Number(members?.n || 0),
    sharedMessages: Number(shared?.n || 0),
  };
}

export async function getEntitlements(organizationId) {
  const row = await getSubscription(organizationId);
  const plan = planFor(row?.plan);
  const state = evaluateSubscription(row);
  return {
    plan: plan.code,
    planName: plan.name,
    status: row?.status || null,
    active: state.active,
    reason: state.reason,
    inGrace: Boolean(state.inGrace),
    limits: plan.limits,
    trialEndsAt: row?.trial_ends_at || null,
    trialDaysLeft: row?.trial_ends_at
      ? Math.max(0, Math.ceil((new Date(row.trial_ends_at).getTime() - Date.now()) / 86400000))
      : null,
    currentPeriodEnd: row?.current_period_end || null,
    cancelAtPeriodEnd: Boolean(row?.cancel_at_period_end),
    graceUntil: row?.grace_until || null,
    hasSubscription: Boolean(row?.razorpay_subscription_id),
  };
}

function planError(message, code, extra = {}) {
  return httpError(402, message, { code, ...extra });
}

export async function assertActivePlan(organizationId) {
  const entitlements = await getEntitlements(organizationId);
  if (!entitlements.active) throw planError(inactiveMessage(entitlements.reason), "plan_inactive");
  return entitlements;
}

const FEATURE_MESSAGES = {
  ownNumber: "Connecting your own WhatsApp number needs the Starter or Growth plan. Upgrade in Settings → Billing.",
  api: "The developer API needs the Growth plan. Upgrade in Settings → Billing.",
};

export async function assertFeature(organizationId, feature) {
  const entitlements = await assertActivePlan(organizationId);
  if (!entitlements.limits[feature]) throw planError(FEATURE_MESSAGES[feature], "plan_feature");
  return entitlements;
}

/** Throws when adding `adding` new contacts would exceed the plan. */
export async function assertContactCapacity(organizationId, adding) {
  if (adding <= 0) return;
  const entitlements = await getEntitlements(organizationId);
  const limit = entitlements.limits.contacts;
  if (limit === Infinity) return;
  const { contacts } = await getUsage(organizationId);
  if (contacts + adding > limit) {
    const room = Math.max(0, limit - contacts);
    throw planError(
      `Your ${entitlements.planName} plan allows ${formatLimit(limit)} contacts and you have ${formatLimit(contacts)}. ` +
        (room ? `You can add ${formatLimit(room)} more, ` : "") +
        "or upgrade in Settings → Billing.",
      "plan_limit",
      { limit, used: contacts }
    );
  }
}

/**
 * Throws if `count` more messages on the shared number would exceed the plan.
 * Only applies when the workspace sends from the shared number.
 */
export async function assertSharedMessageCapacity(organizationId, count, connectionSource) {
  if (connectionSource !== "platform") return;
  const entitlements = await getEntitlements(organizationId);
  const limit = entitlements.limits.sharedMessages;
  if (limit === Infinity) return;
  const { sharedMessages } = await getUsage(organizationId);
  if (sharedMessages + count > limit) {
    const room = Math.max(0, limit - sharedMessages);
    throw planError(
      limit === 0
        ? "Your plan doesn't include messages on the shared TxtIt number. Connect your own number in Settings → WhatsApp."
        : `Your trial includes ${formatLimit(limit)} messages on the shared TxtIt number and ${formatLimit(room)} are left. ` +
          "Choose a plan and connect your own number to send more.",
      "plan_limit",
      { limit, used: sharedMessages }
    );
  }
}

/**
 * Checked by the send queue before each message. Returns { block } when it
 * must not be sent, otherwise { reserved } – whether one shared-number message
 * was reserved (release it with releaseSharedMessage if the send fails).
 */
export async function reserveSend(organizationId, connectionSource) {
  const entitlements = await getEntitlements(organizationId);
  if (!entitlements.active) return { block: { code: "plan_inactive", message: inactiveMessage(entitlements.reason) } };
  if (connectionSource !== "platform") return { reserved: false };

  const limit = entitlements.limits.sharedMessages;
  await query(
    `INSERT INTO usage_counters (organization_id, metric, count) VALUES (:organizationId, 'shared_messages', 0)
     ON DUPLICATE KEY UPDATE organization_id = organization_id`,
    { organizationId }
  );
  // Atomic: concurrent workers can't both take the last message.
  const result = await query(
    `UPDATE usage_counters SET count = count + 1
     WHERE organization_id = :organizationId AND metric = 'shared_messages'
       ${limit === Infinity ? "" : "AND count < :limit"}`,
    { organizationId, limit: limit === Infinity ? 0 : limit }
  );
  if (!result.affectedRows) {
    return { block: { code: "plan_limit", message: "The shared-number message allowance for this plan is used up." } };
  }
  return { reserved: true };
}

export async function releaseSharedMessage(organizationId) {
  await query(
    `UPDATE usage_counters SET count = GREATEST(count - 1, 0)
     WHERE organization_id = :organizationId AND metric = 'shared_messages'`,
    { organizationId }
  );
}

// ---- Razorpay state ----

async function findSubscriptionRow(razorpaySubscriptionId, organizationId) {
  const [row] = await query(
    `SELECT * FROM subscriptions
     WHERE razorpay_subscription_id = :id OR pending_razorpay_subscription_id = :id
     LIMIT 1`,
    { id: razorpaySubscriptionId }
  );
  if (row) return row;
  if (!organizationId) return null;
  // Checkout created the subscription but the row wasn't updated (e.g. a crash in between).
  const [byOrg] = await query(
    "SELECT * FROM subscriptions WHERE organization_id = :organizationId AND razorpay_subscription_id IS NULL AND pending_razorpay_subscription_id IS NULL",
    { organizationId }
  );
  return byOrg || null;
}

/**
 * Applies a Razorpay subscription entity (from a webhook or a fetch) to our row.
 * A pending checkout is promoted once paid; the old subscription, if any, is cancelled.
 * Events for subscriptions we no longer track are ignored.
 */
export async function applyRazorpaySubscription(entity) {
  if (!entity?.id) return null;
  const row = await findSubscriptionRow(entity.id, entity.notes?.organization_id);
  if (!row) return null;

  const mapped = mapRazorpayStatus(entity.status);
  const planCode = (await planCodeForRazorpayPlan(entity.plan_id)) || entity.notes?.plan_code || row.pending_plan || row.plan;
  const isPending = row.pending_razorpay_subscription_id === entity.id || (!row.razorpay_subscription_id && !row.pending_razorpay_subscription_id);
  const isLive = row.razorpay_subscription_id === entity.id;

  if (isPending && !isLive) {
    if (mapped !== "active") {
      // Not paid yet (created) or failed before activation: leave the live state alone.
      await query(
        "UPDATE subscriptions SET pending_razorpay_subscription_id = :id WHERE organization_id = :organizationId",
        { id: entity.id, organizationId: row.organization_id }
      );
      return row.organization_id;
    }
    const previous = row.razorpay_subscription_id;
    await query(
      `UPDATE subscriptions SET
         plan = :plan, status = 'active', razorpay_subscription_id = :id, razorpay_status = :rzpStatus,
         pending_razorpay_subscription_id = NULL, pending_plan = NULL,
         current_period_start = :start, current_period_end = :end,
         cancel_at_period_end = 0, grace_until = NULL
       WHERE organization_id = :organizationId`,
      {
        plan: planCode,
        id: entity.id,
        rzpStatus: entity.status,
        start: fromUnix(entity.current_start),
        end: fromUnix(entity.current_end),
        organizationId: row.organization_id,
      }
    );
    if (previous && previous !== entity.id) {
      // Plan change: the new subscription is paid, so stop the old one now.
      await cancelRazorpaySubscription(previous, { atCycleEnd: false }).catch((error) =>
        console.error("cancel previous subscription failed", previous, error.message)
      );
    }
    await audit({ organization_id: row.organization_id }, "billing.subscribed", { plan: planCode, subscriptionId: entity.id });
    return row.organization_id;
  }

  if (!isLive || !mapped) return row.organization_id;

  const graceUntil = mapped === "past_due"
    ? row.grace_until || new Date(Date.now() + GRACE_DAYS * 86400_000)
    : null;
  await query(
    `UPDATE subscriptions SET
       plan = :plan, status = :status, razorpay_status = :rzpStatus,
       current_period_start = COALESCE(:start, current_period_start),
       current_period_end = COALESCE(:end, current_period_end),
       cancel_at_period_end = IF(:status = 'active', cancel_at_period_end, 0),
       grace_until = :graceUntil
     WHERE organization_id = :organizationId`,
    {
      plan: planCode,
      status: mapped,
      rzpStatus: entity.status,
      start: fromUnix(entity.current_start),
      end: fromUnix(entity.ended_at && mapped !== "active" ? entity.ended_at : entity.current_end),
      graceUntil,
      organizationId: row.organization_id,
    }
  );
  return row.organization_id;
}

export async function recordPayment(organizationId, payment, subscription) {
  if (!payment?.id) return;
  let invoiceUrl = null;
  if (payment.invoice_id) {
    invoiceUrl = await fetchRazorpayInvoice(payment.invoice_id)
      .then((invoice) => invoice.short_url || null)
      .catch(() => null);
  }
  const planCode = subscription?.plan_id ? await planCodeForRazorpayPlan(subscription.plan_id) : null;
  await query(
    `INSERT INTO billing_payments
       (id, organization_id, razorpay_payment_id, razorpay_subscription_id, razorpay_invoice_id, invoice_url,
        plan, amount_paise, currency, status, paid_at)
     VALUES (:id, :organizationId, :paymentId, :subscriptionId, :invoiceId, :invoiceUrl, :plan, :amount, :currency, :status, :paidAt)
     ON DUPLICATE KEY UPDATE status = VALUES(status), invoice_url = COALESCE(VALUES(invoice_url), invoice_url)`,
    {
      id: crypto.randomUUID(),
      organizationId,
      paymentId: payment.id,
      subscriptionId: subscription?.id || null,
      invoiceId: payment.invoice_id || null,
      invoiceUrl,
      plan: planCode,
      amount: Number(payment.amount || 0),
      currency: payment.currency || "INR",
      status: payment.status || "captured",
      paidAt: fromUnix(payment.created_at) || new Date(),
    }
  );
}

export async function listPayments(organizationId) {
  return query(
    `SELECT razorpay_payment_id, plan, amount_paise, currency, status, paid_at, invoice_url
     FROM billing_payments WHERE organization_id = :organizationId ORDER BY paid_at DESC LIMIT 24`,
    { organizationId }
  );
}
