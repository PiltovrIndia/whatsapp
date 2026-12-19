import assert from "node:assert/strict";
import test from "node:test";
import { TRIAL_DAYS, chargePaise, estimateMonthly, evaluateSubscription, inactiveMessage, mapRazorpayStatus, planFor } from "../lib/plans.js";

const now = new Date("2026-11-12T10:00:00Z");
const future = "2026-11-20T00:00:00Z";
const past = "2026-11-01T00:00:00Z";

test("charges include 18% GST in paise", () => {
  assert.equal(chargePaise("starter"), 117882);
  assert.equal(chargePaise("growth"), 235882);
  assert.equal(chargePaise("scale"), 471882);
  assert.equal(chargePaise("trial"), 0);
});

test("unknown plan codes fall back to the trial", () => {
  assert.equal(planFor("nope").code, "trial");
  assert.equal(planFor("growth").limits.api, true);
  assert.equal(planFor("starter").limits.api, false);
  assert.equal(planFor("trial").limits.api, true);
  assert.equal(planFor("trial").limits.ownNumber, false);
});

test("trial is active until it ends", () => {
  assert.deepEqual(evaluateSubscription({ plan: "trial", status: "trialing", trial_ends_at: future }, now), { active: true, reason: null });
  assert.deepEqual(evaluateSubscription({ plan: "trial", status: "trialing", trial_ends_at: past }, now), { active: false, reason: "trial_ended" });
});

test("past_due works only during the grace period", () => {
  assert.equal(evaluateSubscription({ plan: "starter", status: "past_due", grace_until: future }, now).active, true);
  assert.equal(evaluateSubscription({ plan: "starter", status: "past_due", grace_until: future }, now).inGrace, true);
  assert.deepEqual(evaluateSubscription({ plan: "starter", status: "past_due", grace_until: past }, now), { active: false, reason: "payment_failed" });
});

test("cancelled works until the paid period ends", () => {
  assert.equal(evaluateSubscription({ plan: "growth", status: "cancelled", current_period_end: future }, now).active, true);
  assert.equal(evaluateSubscription({ plan: "growth", status: "cancelled", current_period_end: past }, now).active, false);
  assert.equal(evaluateSubscription({ plan: "growth", status: "expired" }, now).active, false);
});

test("internal and active are always on; missing row is off", () => {
  assert.equal(evaluateSubscription({ plan: "internal", status: "expired" }, now).active, true);
  assert.equal(evaluateSubscription({ plan: "starter", status: "active" }, now).active, true);
  assert.equal(evaluateSubscription(null, now).active, false);
});

test("maps Razorpay statuses", () => {
  assert.equal(mapRazorpayStatus("authenticated"), "active");
  assert.equal(mapRazorpayStatus("active"), "active");
  assert.equal(mapRazorpayStatus("pending"), "past_due");
  assert.equal(mapRazorpayStatus("halted"), "past_due");
  assert.equal(mapRazorpayStatus("cancelled"), "cancelled");
  assert.equal(mapRazorpayStatus("completed"), "expired");
  assert.equal(mapRazorpayStatus("created"), null);
});

test("inactive messages point to billing", () => {
  assert.match(inactiveMessage("trial_ended"), /trial has ended/);
  assert.match(inactiveMessage("payment_failed"), /payment failed/);
});

test("trial is 7 days and every plan has unlimited team members", () => {
  assert.equal(TRIAL_DAYS, 7);
  for (const code of ["trial", "starter", "growth", "scale"]) assert.equal(planFor(code).limits.members, Infinity);
});

test("estimate: 10,000 utility + 3,000 marketing on Growth", () => {
  const e = estimateMonthly({ plan: "growth", utility: 10000, marketing: 3000 });
  assert.equal(e.planFee, 1999);
  assert.equal(e.messages, 4290);
  assert.equal(e.gst, 1132.02);
  assert.equal(e.total, 7421.02);
});

test("estimate: 1,000 free service messages per business number", () => {
  assert.equal(estimateMonthly({ service: 1200, numbers: 1 }).messages, 26.4);
  assert.equal(estimateMonthly({ service: 1200, numbers: 2 }).messages, 0);
  assert.equal(estimateMonthly({ service: 1000 }).messages, 0);
  assert.equal(estimateMonthly({ authentication: 1 }).messages, 0.132);
});
