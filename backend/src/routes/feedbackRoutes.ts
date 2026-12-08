import type { FastifyInstance, FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { getAuthUser, getAuthUserId, getSupabase } from '../db/supabase.js';

async function requireAdmin(request: FastifyRequest): Promise<
  | { ok: true; userId: string; email: string }
  | { ok: false; status: 401 | 403; error: string }
> {
  const user = await getAuthUser(request.headers.authorization);
  if (!user) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }

  const configuredAdmin = config.adminEmail.trim().toLowerCase();
  if (!configuredAdmin) {
    return {
      ok: false,
      status: 403,
      error: 'ADMIN_EMAIL is not configured on the backend',
    };
  }

  if (!user.email || user.email.trim().toLowerCase() !== configuredAdmin) {
    return { ok: false, status: 403, error: 'Forbidden: admin access required' };
  }

  return { ok: true, userId: user.id, email: user.email };
}

export async function registerFeedbackRoutes(app: FastifyInstance): Promise<void> {
  app.post<{
    Body: {
      category?: string;
      rating?: number | null;
      message?: string;
      current_track_id?: string | null;
      device_info?: string | null;
      page_url?: string | null;
    };
  }>('/api/feedback', async (request, reply) => {
    const userId = await getAuthUserId(request.headers.authorization);
    if (!userId) {
      return reply.status(401).send({ error: 'Authentication required to submit feedback' });
    }

    const body = request.body ?? {};
    const message = body.message?.trim() ?? '';
    if (!message) {
      return reply.status(400).send({ error: 'Missing required field: message' });
    }

    let rating: number | null = null;
    if (body.rating !== undefined && body.rating !== null) {
      const parsed = Math.round(Number(body.rating));
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 5) {
        return reply.status(400).send({ error: 'rating must be between 1 and 5' });
      }
      rating = parsed;
    }

    const supabase = getSupabase();
    if (!supabase) {
      return reply.status(503).send({ error: 'Database unavailable' });
    }

    const { data, error } = await supabase
      .from('beta_feedback')
      .insert({
        user_id: userId,
        category: body.category?.trim() || 'bug',
        rating,
        message,
        current_track_id: body.current_track_id ?? null,
        device_info: body.device_info ?? request.headers['user-agent'] ?? null,
        page_url: body.page_url ?? null,
        status: 'open',
      })
      .select()
      .single();

    if (error) {
      return reply.status(400).send({ error: error.message });
    }

    return reply.status(201).send({ feedback: data });
  });

  app.get<{
    Querystring: { status?: string; category?: string; limit?: string };
  }>('/api/admin/feedback', async (request, reply) => {
    const authCheck = await requireAdmin(request);
    if (!authCheck.ok) {
      return reply.status(authCheck.status).send({ error: authCheck.error });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return reply.status(503).send({ error: 'Database unavailable' });
    }

    let query = supabase
      .from('beta_feedback')
      .select('*')
      .order('created_at', { ascending: false });

    if (request.query.status?.trim()) {
      query = query.eq('status', request.query.status.trim());
    }
    if (request.query.category?.trim()) {
      query = query.eq('category', request.query.category.trim());
    }

    const limit = request.query.limit ? Number.parseInt(request.query.limit, 10) : 100;
    const { data, error } = await query.limit(Number.isFinite(limit) ? limit : 100);
    if (error) return reply.status(500).send({ error: error.message });

    return reply.send({ items: data ?? [] });
  });

  app.patch<{
    Params: { id: string };
    Body: { status?: string };
  }>('/api/admin/feedback/:id', async (request, reply) => {
    const authCheck = await requireAdmin(request);
    if (!authCheck.ok) {
      return reply.status(authCheck.status).send({ error: authCheck.error });
    }

    const status = request.body?.status?.trim();
    if (!status) {
      return reply.status(400).send({ error: 'Missing required field: status' });
    }

    const supabase = getSupabase();
    if (!supabase) {
      return reply.status(503).send({ error: 'Database unavailable' });
    }

    const { data, error } = await supabase
      .from('beta_feedback')
      .update({ status })
      .eq('id', request.params.id)
      .select()
      .maybeSingle();

    if (error) return reply.status(400).send({ error: error.message });
    if (!data) return reply.status(404).send({ error: 'Feedback entry not found' });

    return reply.send({ feedback: data });
  });
}
