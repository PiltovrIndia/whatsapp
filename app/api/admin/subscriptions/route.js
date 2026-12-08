import { z } from "zod";
import { requireSession } from "@/lib/server/auth";
import { query } from "@/lib/server/db";
import { handleApiError, httpError, jsonOk } from "@/lib/server/http";
import { audit } from "@/lib/server/audit";
import { requirePlatformAdmin } from "@/lib/server/admin";
import { getSubscription } from "@/lib/server/billing";
import { TRIAL_DAYS } from "@/lib/plans";

/** Every workspace with its plan and usage, for platform operators. */
export async function GET() {
  try {
    const session = await requireSession();
    requirePlatformAdmin(session);
    const rows = await query(
      `SELECT o.id, o.name, o.created_at,
              s.plan, s.status, s.trial_ends_at, s.current_period_end, s.cancel_at_period_end, s.grace_until,
              s.razorpay_subscription_id,
              (SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id
                WHERE m.organization_id = o.id AND m.role = 'owner' ORDER BY m.created_at LIMIT 1) AS owner_email,
              (SELECT COUNT(*) FROM contacts c WHERE c.organization_id = o.id) AS contacts,
              (SELECT count FROM usage_counters uc WHERE uc.organization_id = o.id AND uc.metric = 'shared_messages') AS shared_messages,
              EXISTS(SELECT 1 FROM whatsapp_connections wc WHERE wc.organization_id = o.id) AS own_number
       FROM organizations o
       LEFT JOIN subscriptions s ON s.organization_id = o.id
       ORDER BY o.created_at DESC
       LIMIT 500`
    );
    return jsonOk({ workspaces: rows });
  } catch (error) {
    return handleApiError(error);
  }
}

const schema = z.object({
  organizationId: z.string().min(1),
  action: z.enum(["comp", "extend_trial", "reset_trial"]),
});

/** comp: complimentary plan with no limits. extend_trial: +TRIAL_DAYS days. reset_trial: back to a fresh trial. */
export async function POST(request) {
  try {
    const session = await requireSession();
    requirePlatformAdmin(session);
    const { organizationId, action } = schema.parse(await request.json());
    const row = await getSubscription(organizationId);
    if (!row) throw httpError(404, "Workspace not found.");
    if (row.razorpay_subscription_id && ["active", "past_due"].includes(row.status) && !row.cancel_at_period_end) {
      throw httpError(409, "This workspace has a live Razorpay subscription. Cancel it first.");
    }

    if (action === "comp") {
      await query("UPDATE subscriptions SET plan = 'internal', status = 'active', grace_until = NULL WHERE organization_id = :organizationId", { organizationId });
    } else if (action === "extend_trial") {
      await query(
        `UPDATE subscriptions SET plan = 'trial', status = 'trialing',
           trial_ends_at = GREATEST(COALESCE(trial_ends_at, UTC_TIMESTAMP()), UTC_TIMESTAMP()) + INTERVAL ${TRIAL_DAYS} DAY
         WHERE organization_id = :organizationId`,
        { organizationId }
      );
    } else {
      await query(
        `UPDATE subscriptions SET plan = 'trial', status = 'trialing', trial_ends_at = UTC_TIMESTAMP() + INTERVAL ${TRIAL_DAYS} DAY,
           grace_until = NULL, cancel_at_period_end = 0
         WHERE organization_id = :organizationId`,
        { organizationId }
      );
      await query("DELETE FROM usage_counters WHERE organization_id = :organizationId", { organizationId });
    }
    await audit(session, `admin.billing.${action}`, { organizationId });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
