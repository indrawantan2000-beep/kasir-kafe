import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method tidak didukung." }, 405);

  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Sesi login tidak ditemukan." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Konfigurasi server Supabase belum lengkap." }, 500);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Sesi login tidak valid." }, 401);
  const caller = authData.user;

  let body: { action?: string; fullName?: string; email?: string; password?: string; role?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "Permintaan tidak valid." }, 400);
  }

  const { data: callerProfile, error: profileError } = await admin
    .from("profiles").select("role").eq("id", caller.id).maybeSingle();
  if (profileError) return json({ error: "Profil akun tidak dapat dibaca." }, 500);
  const callerIsAdmin = callerProfile?.role === "owner" || callerProfile?.role === "manager";

  if (body.action === "status" || body.action === "bootstrap") {
    const [{ data: profiles, error: profilesError }, { data: usersData, error: usersError }] = await Promise.all([
      admin.from("profiles").select("id,role"),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);
    if (profilesError || usersError) return json({ error: "Status akun belum dapat diperiksa." }, 500);
    const hasAdmin = (profiles || []).some((profile) => profile.role === "owner" || profile.role === "manager");
    const bootstrapEligible = !hasAdmin && usersData.users.length === 1 && usersData.users[0].id === caller.id;

    if (body.action === "status") return json({ bootstrapEligible, isAdmin: callerIsAdmin });
    if (callerIsAdmin) return json({ ok: true, role: callerProfile.role });
    if (!bootstrapEligible) return json({ error: "Hanya akun pertama yang boleh mengaktifkan Admin awal." }, 403);

    const { error } = await admin.from("profiles").upsert({
      id: caller.id,
      full_name: caller.user_metadata?.full_name || caller.email || "Admin",
      role: "owner",
    });
    if (error) return json({ error: "Hak Admin awal gagal disimpan." }, 500);
    return json({ ok: true, role: "owner" });
  }

  if (!callerIsAdmin) return json({ error: "Aksi ini hanya dapat dilakukan Admin." }, 403);

  if (body.action === "list") {
    const [{ data: profiles, error: profilesError }, { data: usersData, error: usersError }] = await Promise.all([
      admin.from("profiles").select("id,full_name,role,created_at").order("created_at"),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);
    if (profilesError || usersError) return json({ error: "Daftar akun tidak dapat dimuat." }, 500);
    const usersById = new Map(usersData.users.map((user) => [user.id, user]));
    const accounts = (profiles || []).map((profile) => ({
      id: profile.id,
      full_name: profile.full_name,
      role: profile.role,
      created_at: profile.created_at,
      email: usersById.get(profile.id)?.email || "",
    }));
    return json({ accounts });
  }

  if (body.action === "create") {
    const fullName = body.fullName?.trim();
    const email = body.email?.trim().toLowerCase();
    const password = body.password || "";
    const role = body.role;
    if (!fullName || !email || !email.includes("@") || password.length < 8 || !["owner", "cashier"].includes(role || "")) {
      return json({ error: "Nama, email, password minimal 8 karakter, dan jenis akun harus diisi dengan benar." }, 400);
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (createError || !created.user) return json({ error: createError?.message || "Akun gagal dibuat." }, 400);

    const { error: saveError } = await admin.from("profiles").upsert({
      id: created.user.id,
      full_name: fullName,
      role,
    });
    if (saveError) {
      await admin.auth.admin.deleteUser(created.user.id);
      return json({ error: "Akun Auth berhasil dibuat tetapi profilnya gagal disimpan; akun dibatalkan." }, 500);
    }
    return json({ account: { id: created.user.id, full_name: fullName, email, role } }, 201);
  }

  return json({ error: "Aksi tidak dikenal." }, 400);
});
