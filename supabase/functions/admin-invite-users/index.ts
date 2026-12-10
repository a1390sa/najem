// =========================================================================
// منصة نجم — دعوة الموظفين دفعة واحدة (admin-invite-users)
// يستدعيها مدير المنصة من صفحة المستخدمين والدعوات. وضعان:
// create: إنشاء فوري بكلمة مرور مؤقتة (تُولَّد في متصفح المدير) يُلزم الموظف بتغييرها عند أول دخول
// invite: دعوة بالبريد يعيّن منها الموظف كلمة مروره (يتطلب SMTP)
// =========================================================================
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE_URL = "https://najem-six.vercel.app";
const ROLES = new Set(["employee", "reviewer"]);
const MAX_BATCH = 100;

const cors = {
  "Access-Control-Allow-Origin": SITE_URL,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  // التحقق من أن المستدعي مدير المنصة
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: caller, error: callerErr } = await service.auth.getUser(token);
  if (callerErr || !caller?.user) return json({ error: "unauthorized" }, 401);
  const { data: profile } = await service.from("profiles").select("role").eq("id", caller.user.id).single();
  if (profile?.role !== "admin") return json({ error: "forbidden: admin only" }, 403);

  let payload: any;
  try { payload = await req.json(); } catch { return json({ error: "invalid JSON" }, 400); }
  const people: any[] = Array.isArray(payload?.people) ? payload.people : [];
  if (people.length === 0 || people.length > MAX_BATCH) {
    return json({ error: `people must contain 1..${MAX_BATCH} entries` }, 400);
  }

  const results = [];
  for (const p of people) {
    const email = String(p?.email ?? "").trim().toLowerCase();
    const fullName = String(p?.full_name ?? "").trim();
    const department = String(p?.department ?? "").trim() || null;
    const role = ROLES.has(p?.role) ? p.role : "employee";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || fullName.length < 3) {
      results.push({ email, status: "error", error: "بريد أو اسم غير صالح" });
      continue;
    }

    // وضعان: create = حساب فوري بكلمة مرور مؤقتة يُلزم بتغييرها، invite = دعوة بالبريد
    const mode = payload?.mode === "create" ? "create" : "invite";
    let data: any, error: any;
    if (mode === "create") {
      const password = String(p?.password ?? "");
      if (password.length < 10) {
        results.push({ email, status: "error", error: "كلمة مرور مؤقتة غير صالحة" });
        continue;
      }
      ({ data, error } = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName, must_change_password: true },
      }));
    } else {
      ({ data, error } = await service.auth.admin.inviteUserByEmail(email, {
        data: { full_name: fullName },
        redirectTo: SITE_URL,
      }));
    }

    let userId = data?.user?.id ?? null;
    let status = mode === "create" ? "created" : "invited";
    if (error) {
      if (/already been registered|already exists|already registered/i.test(error.message)) {
        const { data: existing } = await service.from("profiles").select("id").ilike("email", email).maybeSingle();
        userId = existing?.id ?? null;
        status = "exists";
      } else {
        results.push({ email, status: "error", error: error.message });
        continue;
      }
    }

    if (userId) {
      const update: Record<string, unknown> = { full_name: fullName, department };
      // لا يُخفَّض دور مراجع أو مدير موجود إلى موظف
      const { data: cur } = await service.from("profiles").select("role").eq("id", userId).maybeSingle();
      if (!cur || cur.role === "pending" || cur.role === "employee") update.role = role;
      await service.from("profiles").update(update).eq("id", userId);
    }
    results.push({ email, status });
  }

  const summary = results.reduce((acc: Record<string, number>, r: any) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    return acc;
  }, {});
  return json({ summary, results });
});
