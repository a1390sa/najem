// =========================================================================
// منصة نجم — قناة الأرشفة الآلية الآمنة (ingest-knowledge)
// يستدعيها وكيل الأرشفة الذي يقرأ المجلد المشترك ويستخرج المعرفة.
// المصادقة: ترويسة x-ingest-key تطابق السر INGEST_API_KEY (لا يُستخدم المفتاح العام).
// كل سجل يدخل بحالة "بانتظار المراجعة"، ويُرفض المكرر بحسب بصمة الملف.
// =========================================================================
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const FORM_TYPES = new Set(["form1", "form2", "form3", "form4", "form5"]);
const MAX_BATCH = 50;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function safeEqual(a: string, b: string) {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

// تحويل النصوص الفارغة إلى null حتى لا تفشل حقول التاريخ والأرقام
function clean(obj: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj ?? {})) {
    if (k === "id") continue;
    out[k] = typeof v === "string" && v.trim() === "" ? null : v;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const expected = Deno.env.get("INGEST_API_KEY") ?? "";
  const provided = req.headers.get("x-ingest-key") ?? "";
  if (!expected || expected.length < 32 || !safeEqual(provided, expected)) {
    return json({ error: "unauthorized" }, 401);
  }

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }

  const items: any[] = Array.isArray(payload?.items) ? payload.items : [payload];
  if (items.length === 0 || items.length > MAX_BATCH) {
    return json({ error: `items must contain 1..${MAX_BATCH} records` }, 400);
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  const results = [];
  for (const item of items) {
    const formType = String(item?.form_type ?? "");
    if (!FORM_TYPES.has(formType)) {
      results.push({ source_path: item?.source_path ?? null, status: "error", error: "unknown form_type" });
      continue;
    }
    if (!item?.source_path) {
      results.push({ status: "error", error: "source_path is required" });
      continue;
    }
    const { data, error } = await supabase.rpc("ingest_knowledge", {
      p_form_type: formType,
      p_detail: clean(item.detail ?? {}),
      p_steps: Array.isArray(item.steps) ? item.steps : [],
      p_source_path: String(item.source_path),
      p_source_hash: item.source_hash ? String(item.source_hash) : null,
    });
    if (error) {
      results.push({ source_path: item.source_path, status: "error", error: error.message });
    } else {
      results.push({ source_path: item.source_path, ...(data as object) });
    }
  }

  const summary = results.reduce((acc: Record<string, number>, r: any) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    return acc;
  }, {});
  return json({ summary, results });
});
