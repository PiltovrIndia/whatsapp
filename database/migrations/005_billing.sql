-- Subscriptions billed through Razorpay. Plans and their limits live in lib/plans.js.

CREATE TABLE IF NOT EXISTS subscriptions (
  organization_id CHAR(36) PRIMARY KEY,
  -- trial | starter | growth | internal (comped, no limits)
  plan VARCHAR(16) NOT NULL DEFAULT 'trial',
  -- trialing | active | past_due | cancelled | expired
  status VARCHAR(16) NOT NULL DEFAULT 'trialing',
  trial_ends_at DATETIME NULL,
  razorpay_subscription_id VARCHAR(64) NULL,
  -- Created at checkout and promoted once paid; an abandoned checkout never replaces a live subscription.
  pending_razorpay_subscription_id VARCHAR(64) NULL,
  pending_plan VARCHAR(16) NULL,
  razorpay_status VARCHAR(16) NULL,
  current_period_start DATETIME NULL,
  current_period_end DATETIME NULL,
  cancel_at_period_end TINYINT(1) NOT NULL DEFAULT 0,
  grace_until DATETIME NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_subscriptions_rzp (razorpay_subscription_id),
  KEY idx_subscriptions_pending (pending_razorpay_subscription_id),
  CONSTRAINT fk_subscriptions_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Razorpay plan ids, created on demand. Keyed by amount so a price change makes a new plan.
CREATE TABLE IF NOT EXISTS razorpay_plans (
  plan_code VARCHAR(16) NOT NULL,
  amount_paise INT NOT NULL,
  razorpay_plan_id VARCHAR(64) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (plan_code, amount_paise),
  UNIQUE KEY uniq_razorpay_plan_id (razorpay_plan_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS billing_payments (
  id CHAR(36) PRIMARY KEY,
  organization_id CHAR(36) NOT NULL,
  razorpay_payment_id VARCHAR(64) NOT NULL,
  razorpay_subscription_id VARCHAR(64) NULL,
  razorpay_invoice_id VARCHAR(64) NULL,
  invoice_url VARCHAR(512) NULL,
  plan VARCHAR(16) NULL,
  amount_paise INT NOT NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'INR',
  status VARCHAR(24) NOT NULL,
  paid_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_billing_payment (razorpay_payment_id),
  KEY idx_billing_payments_org (organization_id, paid_at),
  CONSTRAINT fk_billing_payments_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Razorpay webhook deliveries, for idempotency and debugging.
CREATE TABLE IF NOT EXISTS billing_events (
  id VARCHAR(64) PRIMARY KEY,
  event VARCHAR(64) NOT NULL,
  organization_id CHAR(36) NULL,
  payload_json JSON NOT NULL,
  received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_billing_events_org (organization_id, received_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Messages sent from the shared platform number (Piltovr pays Meta for these).
CREATE TABLE IF NOT EXISTS usage_counters (
  organization_id CHAR(36) NOT NULL,
  metric VARCHAR(32) NOT NULL,
  count INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (organization_id, metric),
  CONSTRAINT fk_usage_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Existing workspaces get a fresh 14-day trial from today.
INSERT INTO subscriptions (organization_id, plan, status, trial_ends_at)
SELECT id, 'trial', 'trialing', UTC_TIMESTAMP() + INTERVAL 14 DAY FROM organizations
ON DUPLICATE KEY UPDATE organization_id = organization_id;
