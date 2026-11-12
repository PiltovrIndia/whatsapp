import { getCurrentSession, publicSession } from "@/lib/server/auth";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { isPlatformAdmin } from "@/lib/server/admin";

export async function GET() {
  try {
    const session = await getCurrentSession();
    const user = publicSession(session);
    return jsonOk({ user: user ? { ...user, isPlatformAdmin: isPlatformAdmin(session) } : null });
  } catch (error) {
    return handleApiError(error);
  }
}
