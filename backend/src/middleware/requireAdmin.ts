import type { FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { getAuthUser } from '../db/supabase.js';

export type AdminCheckResult =
  | { ok: true; userId: string; email: string }
  | { ok: false; status: 401 | 403; error: string };

export function isAdminEmail(email?: string | null): boolean {
  const configuredAdmin = config.adminEmail.trim().toLowerCase();
  if (!configuredAdmin || !email) return false;
  return email.trim().toLowerCase() === configuredAdmin;
}

export async function requireAdmin(request: FastifyRequest): Promise<AdminCheckResult> {
  const user = await getAuthUser(request.headers.authorization);
  if (!user) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }

  if (!config.adminEmail.trim()) {
    return {
      ok: false,
      status: 403,
      error: 'ADMIN_EMAIL is not configured on the backend',
    };
  }

  if (!isAdminEmail(user.email)) {
    return { ok: false, status: 403, error: 'Forbidden: admin access required' };
  }

  return { ok: true, userId: user.id, email: user.email! };
}
