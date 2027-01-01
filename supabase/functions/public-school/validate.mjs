// Pure helpers shared by the public-school Edge Function and the Node test-suite.
// Kept dependency-free (no Deno / Supabase imports) so it can be unit-tested outside Deno.

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SLUG_RE = /^[\p{L}0-9][\p{L}0-9_-]{1,80}$/u;
export const PHONE_RE = /^[0-9+\s().-]{8,22}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Columns that only exist once the optional migration has been applied. */
export const OPTIONAL_LEAD_COLUMNS = new Set([
  "email",
  "message",
  "preferred_time",
  "preferred_language",
  "consent_at",
  "updated_at",
]);

/** Contact languages offered by the public form; anything else is dropped, never stored raw. */
export const LEAD_LANGUAGES = new Set(["ar", "fr", "en"]);

/**
 * Escape a user-supplied slug for use inside a PostgreSQL `ilike` pattern.
 * Without this, `_` (allowed in slugs) acts as a single-character wildcard and
 * `%`/`\` could widen the match to a different institution.
 */
export function escapeLikePattern(value) {
  return String(value ?? "").replace(/[\\%_]/g, (ch) => "\\" + ch);
}

const ORG_PUBLIC_FIELDS = ["id", "name", "slug", "city", "phone", "email", "description", "institution_type", "address", "logo_url"];

export function clean(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Whitelist of public institution fields — never leaks owner ids, tokens or internal columns. */
export function publicOrg(row) {
  const out = {};
  for (const key of ORG_PUBLIC_FIELDS) {
    if (row && row[key] != null) out[key] = row[key];
  }
  return out;
}

export function publicCourse(row) {
  const out = { id: row.id, name: row.name };
  if (row.price != null) out.price = row.price;
  if (row.currency != null) out.currency = row.currency;
  if (row.description != null) out.description = row.description;
  return out;
}

/**
 * Validate a public lead submission.
 * @returns {{ignore: true}} for a filled honeypot,
 *          {{error: string}} for invalid input,
 *          {{ok: true, lead: object}} for a validated payload.
 */
export function parseLead(body, allowedCourseIds = []) {
  const input = body && typeof body === "object" ? body : {};
  if (clean(input.website, 80)) return { ignore: true };

  const key = clean(input.slug || input.id, 120);
  const fullName = clean(input.full_name ?? input.name, 100);
  const phone = clean(input.phone, 22);
  const email = clean(input.email, 160);
  const message = clean(input.message, 1000);
  const level = clean(input.current_level ?? input.level, 80);
  // The form historically submitted `preferred_contact_time`; accept both names so
  // already-shared/cached pages never lose the visitor's preferred contact time.
  const preferred = clean(input.preferred_time ?? input.preferred_contact_time, 80);
  const languageRaw = clean(input.preferred_language ?? input.language ?? "", 10).toLowerCase();
  const language = LEAD_LANGUAGES.has(languageRaw) ? languageRaw : "";
  const courseId = clean(input.course_id, 60);
  const consent = input.consent === true || input.consent === "true" || input.consent === "on";

  if (!key) return { error: "missing_slug" };
  if (fullName.length < 2) return { error: "invalid_name" };
  if (!PHONE_RE.test(phone)) return { error: "invalid_phone" };
  if (email && !EMAIL_RE.test(email)) return { error: "invalid_email" };
  if (!consent) return { error: "consent_required" };

  const lead = {
    course_id: courseId && allowedCourseIds.map(String).includes(courseId) ? courseId : null,
    full_name: fullName,
    phone,
    status: "new",
    source: "public",
    consent: true,
    consent_at: new Date().toISOString(),
  };
  if (email) lead.email = email;
  if (message) lead.message = message;
  if (level) lead.current_level = level;
  if (preferred) lead.preferred_time = preferred;
  if (language) lead.preferred_language = language;
  return { ok: true, key, lead };
}

/** Drop columns the live schema may not have yet (used for the retry after a 42703/PGRST204). */
export function withoutOptionalColumns(payload) {
  const out = {};
  for (const [key, value] of Object.entries(payload)) {
    if (key !== "consent_at" && !OPTIONAL_LEAD_COLUMNS.has(key)) out[key] = value;
  }
  return out;
}

export function isUnknownColumnError(error) {
  const code = String((error && error.code) || "");
  const message = String((error && error.message) || "");
  return code === "42703" || code === "PGRST204" || /column .* does not exist|schema cache/i.test(message);
}

export function isValidKey(key) {
  return UUID_RE.test(key) || SLUG_RE.test(key);
}
