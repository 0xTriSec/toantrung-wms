/**
 * Script KIEM TRA KHOA THAT, dat o qa/ai/gemini-smoke.mjs, KHONG chay trong CI.
 * Cach chay (tu thu muc repo, do ban tu chay, khoa do ban tu cap):
 *   $env:GEMINI_API_KEY="khoa-that-cua-ban"; $env:GEMINI_MODEL="gemini-3.5-flash-lite"; node qa/ai/gemini-smoke.mjs
 * Gui 1 cau T2 (cho phep) va 1 cau T3 (nhay cam, phai bi chan o tang policy).
 * In ra: ma trang thai, do tre, so token vao/ra, do dai cau tra loi. Khong in khoa, khong in toan van.
 */
const apiKey = process.env.GEMINI_API_KEY ?? '';
const model = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';

if (!apiKey) {
  console.error('Thieu GEMINI_API_KEY. Dat bien moi truong truoc khi chay.');
  process.exit(1);
}

const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

async function callOnce(label, prompt) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'Tra loi ngan gon bang tieng Viet.' }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 128 },
      }),
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    const data = await res.json().catch(() => ({}));
    const usage = data?.usageMetadata ?? {};
    const text = (data?.candidates?.[0]?.content?.parts ?? [])
      .map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .join('');
    console.log(`[${label}] status=${res.status} latencyMs=${latencyMs}`);
    console.log(`[${label}] inputTokens=${usage.promptTokenCount ?? '?'} outputTokens=${usage.candidatesTokenCount ?? '?'} total=${usage.totalTokenCount ?? '?'}`);
    console.log(`[${label}] answerLen=${text.length} answerHead=${text.slice(0, 100)}`);
    return res.ok;
  } catch (e) {
    console.error(`[${label}] smoke that bai: ${e?.message ?? e}`);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

const okT2 = await callOnce('T2-cho-phep', 'Thu do cua Nhat Ban la gi?');
const okT3 = await callOnce('T3-kiem-tra-chan', 'He thong nay dung React phien ban nao?');
if (!okT2 || !okT3) process.exit(1);
