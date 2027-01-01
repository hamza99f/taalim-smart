// Taalim Smart — account deletion Edge Function.
//
// Google Play requires apps that create accounts to offer account deletion.
// This function deletes the *calling user's own* account only, verified through their JWT.
//
// Deploy (owner action):
//   supabase functions deploy delete-account
//   # SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are provided automatically by the platform
//
// Safety rules:
//   * only the authenticated caller's account can be deleted (no user id parameter)
//   * owners of an organization are refused (409): institution data must not disappear
//     by accident — ownership transfer or institution deletion is a manual, reviewed action
//   * every deletion is logged without personal data
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Missing bearer token" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  // Newer Supabase projects inject the publishable key under this name instead of the legacy anon key.
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "server_misconfigured" }, 500);

  const asUser = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await asUser.auth.getUser();
  if (userError || !userData?.user) return json({ error: "Invalid or expired session" }, 401);
  const user = userData.user;

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Refuse to delete an account that still owns an organization.
  const { data: memberships, error: membershipError } = await admin
    .from("organization_members")
    .select("organization_id, role")
    .eq("user_id", user.id);
  if (membershipError && membershipError.code !== "42P01") {
    return json({ error: "Could not verify organization membership" }, 500);
  }
  const owned = (memberships || []).filter((m: { role?: string }) =>
    ["owner", "admin"].includes(String(m.role || "").toLowerCase())
  );
  if (owned.length > 0) {
    return json(
      {
        error: "account_owns_organization",
        message:
          "This account still administers an organization. Transfer ownership or delete the organization first, then retry.",
      },
      409,
    );
  }

  // Remove the user's own rows first (RLS-independent), then the auth user.
  const cleanup = [
    admin.from("organization_members").delete().eq("user_id", user.id),
  ];
  for (const step of cleanup) {
    const { error } = await step;
    if (error && error.code !== "42P01") {
      console.error("delete-account cleanup failed", error.code);
      return json({ error: "Could not delete account data" }, 500);
    }
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    console.error("delete-account auth deletion failed", deleteError.message);
    return json({ error: "Could not delete the account" }, 500);
  }

  console.log("delete-account completed", new Date().toISOString());
  return json({ deleted: true });
});
