// Taalim Smart — public institution endpoint (public-school).
//
// Used by:
//   * Taalim_Smart_AI_Public.html  (GET ?slug=… renders the institution + courses, POST submits a lead)
//   * student.html                 (GET ?slug=… shows saved institutions with their courses)
//
// Security model:
//   * runs with the service role, but only ever returns the public fields of ONE institution and its
//     courses — never members, leads or internal columns (see validate.mjs:publicOrg).
//   * no secret reaches the browser: the publishable key stays the only client-side key.
//   * writes go through strict validation + a honeypot + a per-IP rate limit + a duplicate guard.
//
// Deploy (owner action):  supabase functions deploy public-school --no-verify-jwt
//   --no-verify-jwt is required because pupils submit without a session; the function still
//   authenticates itself with the service role and never trusts the caller.
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are injected by the platform.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  clean,
  escapeLikePattern,
  isUnknownColumnError,
  isValidKey,
  parseLead,
  publicCourse,
  publicOrg,
  withoutOptionalColumns,
} from "./validate.mjs";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Cache-Control": "no-store",
};

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 8;
const DUPLICATE_WINDOW_MS = 60 * 1000;

// Best-effort, per-instance throttle (Edge Functions are stateless; still stops naive floods).
const hits = new Map<string, number[]>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  return forwarded.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}

// deno-lint-ignore no-explicit-any
async function loadOrgAndCourses(admin: any, key: string) {
  let query = admin.from("organizations").select("*");
  // Slugs may contain `_`, which is a wildcard inside LIKE patterns: escape it (and `%`/`\`)
  // so a crafted slug can never match a different institution.
  query = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)
    ? query.eq("id", key)
    : query.ilike("slug", escapeLikePattern(key));
  const { data: org, error } = await query.maybeSingle();
  if (error) throw error;
  if (!org) return null;

  const { data: courses, error: coursesError } = await admin
    .from("courses")
    .select("*")
    .eq("organization_id", org.id)
    .order("created_at", { ascending: true });
  if (coursesError) throw coursesError;

  const visible = (courses || []).filter((course: Record<string, unknown>) => course && course.is_active !== false);
  return { organization: publicOrg(org), courses: visible.map(publicCourse) };
}

// deno-lint-ignore no-explicit-any
async function insertLead(admin: any, payload: Record<string, unknown>) {
  const first = await admin.from("leads").insert(payload).select("id").maybeSingle();
  if (!first.error) return first;
  if (!isUnknownColumnError(first.error)) return first;
  // The optional migration is not applied yet: retry with the base columns only.
  return admin.from("leads").insert(withoutOptionalColumns(payload)).select("id").maybeSingle();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const url = new URL(req.url);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "server_error" }, 500);
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  if (req.method === "GET") {
    const key = clean(url.searchParams.get("slug") || url.searchParams.get("id"), 120);
    if (!key) return json({ error: "missing_slug" }, 400);
    if (!isValidKey(key)) return json({ error: "invalid_slug" }, 400);
    try {
      const result = await loadOrgAndCourses(admin, key);
      if (!result) return json({ error: "not_found" }, 404);
      return json(result);
    } catch (err) {
      console.error("public-school GET failed", (err as Error).message);
      return json({ error: "server_error" }, 500);
    }
  }

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (rateLimited(clientIp(req))) return json({ error: "rate_limited" }, 429);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  try {
    const key = clean(body.slug || body.id, 120);
    if (!key) return json({ error: "missing_slug" }, 400);
    if (!isValidKey(key)) return json({ error: "invalid_slug" }, 400);

    const target = await loadOrgAndCourses(admin, key);
    if (!target) return json({ error: "not_found" }, 404);

    const parsed = parseLead(body, target.courses.map((course) => String(course.id)));
    if ("ignore" in parsed) return json({ ok: true, message: "lead_saved" });
    if ("error" in parsed) return json({ error: parsed.error }, 400);

    const orgId = String(target.organization.id);
    const since = new Date(Date.now() - DUPLICATE_WINDOW_MS).toISOString();
    const { data: recent } = await admin
      .from("leads")
      .select("id")
      .eq("organization_id", orgId)
      .eq("phone", parsed.lead.phone)
      .gte("created_at", since)
      .limit(1);
    if (recent && recent.length) return json({ ok: true, message: "lead_saved" });

    const inserted = await insertLead(admin, { organization_id: orgId, ...parsed.lead });
    if (inserted.error) {
      console.error("public-school insert failed", inserted.error.code, inserted.error.message);
      return json({ error: "save_failed" }, 500);
    }
    return json({ ok: true, message: "lead_saved" }, 201);
  } catch (err) {
    console.error("public-school POST failed", (err as Error).message);
    return json({ error: "server_error" }, 500);
  }
});
