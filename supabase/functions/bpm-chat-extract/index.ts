// BP Master: WhatsApp chat extraction. Receives anonymised messages plus the module field lists, asks Claude to route each message
// to a module and fill its fields, and returns JSON for the review screen. Needs the ANTHROPIC_API_KEY secret. JWT is verified by Supabase.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Content-Type": "application/json" };
const MODEL = Deno.env.get("CHAT_MODEL") || "claude-haiku-5-5";
const reply = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: CORS });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const key = (Deno.env.get("ANTHROPIC_API_KEY") || "").trim().replace(/^["']|["']$/g, "");
  if (!key) return reply({ error: "no_key", message: "The ANTHROPIC_API_KEY secret is not set for this function." }, 501);
  let body: any; try { body = await req.json(); } catch { return reply({ error: "bad_json" }, 400); }
  const msgs = (body.messages || []).slice(0, 120), mods = body.modules || [];
  if (!msgs.length || !mods.length) return reply({ results: [] });
  const catalogue = mods.map((m: any) => `- ${m.key}: ${m.label}. Fields: ${m.fields.map((f: any) => `${f.name} (${f.type}${f.hint ? ", " + f.hint : ""})`).join("; ")}`).join("\n");
  const system = `You clean and categorise hatchery/nursery farm records posted in a WhatsApp group (Victory Farms, tilapia). For each message decide which module it belongs to and extract that module's fields.
Rules:
- Use only the module keys and field names listed. If a message is chat, a greeting, a question or not a record, return module null.
- One message can contain several records (for example several ponds or hapas): return one result object per record, repeating the message id.
- Dates: return ISO yyyy-mm-dd. Resolve "today", "yesterday" and day/month dates (day first, Kenya) against the message date given. Leave a date out if it is not stated and the module's date is the message date.
- Numbers: plain numbers, no units or thousands separators. Percentages as fractions (95% -> 0.95). Never invent values: omit a field when the message does not say it.
- Keep pond and hapa names as written (for example "H1-03", "A3"). Hapa size like "80s" or "20 m2" as written.
- confidence is 0 to 1: how sure you are about the module and values.
Return ONLY a JSON array: [{"id":"...","module":"key or null","confidence":0.9,"fields":{"field_name":value}}]`;
  const user = `Modules:\n${catalogue}\n\nMessages (id | message date | text):\n${msgs.map((m: any) => `${m.id} | ${m.date} | ${String(m.text).replace(/\s+/g, " ").slice(0, 600)}`).join("\n")}`;
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: 8000, system, messages: [{ role: "user", content: user }] }) });
  if (!r.ok) return reply({ error: "model_error", status: r.status, message: (await r.text()).slice(0, 300) + ` [the function sees a key starting "${key.slice(0, 10)}" with ${key.length} characters; Anthropic API keys start "sk-ant-api"]` }, 502);
  const j = await r.json(), text = (j.content || []).map((c: any) => c.text || "").join("");
  const a = text.indexOf("["), b = text.lastIndexOf("]");
  try { return reply({ results: JSON.parse(text.slice(a, b + 1)) }); } catch { return reply({ error: "unparseable", message: "The model reply could not be read." }, 502); }
});
