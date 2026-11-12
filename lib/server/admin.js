import { httpError } from "@/lib/server/http";

/** Platform operators, by email (PLATFORM_ADMIN_EMAILS, comma-separated). */
export function isPlatformAdmin(session) {
  const admins = String(process.env.PLATFORM_ADMIN_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(session?.email && admins.includes(session.email.toLowerCase()));
}

export function requirePlatformAdmin(session) {
  if (!isPlatformAdmin(session)) throw httpError(404, "Not found.");
}
