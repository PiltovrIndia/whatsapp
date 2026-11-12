import { query } from "@/lib/server/db";
import { jsonError, jsonOk } from "@/lib/server/http";
import { applyRazorpaySubscription, recordPayment } from "@/lib/server/billing";
import { verifyRazorpayWebhook } from "@/lib/server/razorpay";

export const dynamic = "force-dynamic";

/** Razorpay webhooks: subscription.* events keep each workspace's plan in sync. */
export async function POST(request) {
  const raw = await request.text();
  if (!verifyRazorpayWebhook(raw, request.headers.get("x-razorpay-signature"))) {
    return jsonError("Invalid signature.", 401);
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return jsonError("Invalid JSON.", 400);
  }

  // Razorpay retries deliveries; process each event once.
  const eventId = request.headers.get("x-razorpay-event-id") || `${event.event}:${event.created_at}:${event.payload?.subscription?.entity?.id || ""}`;
  const [seen] = await query("SELECT id FROM billing_events WHERE id = :id", { id: eventId });
  if (seen) return jsonOk({ ok: true, duplicate: true });

  let organizationId = null;
  try {
    const subscription = event.payload?.subscription?.entity;
    if (String(event.event || "").startsWith("subscription.") && subscription) {
      organizationId = await applyRazorpaySubscription(subscription);
      const payment = event.payload?.payment?.entity;
      if (organizationId && event.event === "subscription.charged" && payment) {
        await recordPayment(organizationId, payment, subscription);
      }
    }
  } catch (error) {
    console.error("razorpay webhook failed", event.event, error.message);
    // 5xx makes Razorpay retry later.
    return jsonError("Processing failed.", 500);
  }

  await query(
    `INSERT INTO billing_events (id, event, organization_id, payload_json) VALUES (:id, :event, :organizationId, :payload)
     ON DUPLICATE KEY UPDATE id = id`,
    { id: eventId, event: event.event || "unknown", organizationId, payload: raw }
  );
  return jsonOk({ ok: true });
}
