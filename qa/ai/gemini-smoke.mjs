/**
 * Script KIEM TRA KHOA THAT, dat o qa/ai/gemini-smoke.mjs, KHONG chay trong CI.
 * Cach chay (tu thu muc repo, do ban tu chay, khoa do ban tu cap):
 *   $env:GEMINI_API_KEY="khoa-that-cua-ban"; $env:GEMINI_MODEL="gemini-3.6-flash"; node qa/ai/gemini-smoke.mjs
 * In ra: ma trang thai, do tre, so token vao/ra, 100 ky tu dau cau tra loi. Khong in khoa.
 */
const apiKey = process.env.GEMINI_API_KEY ?? '';
const model = process.env.GEMINI_MODEL ?? 'gemini-3.6-flash';

if (!apiKey) {
  console.error('Thieu GEMINI_API_KEY. Dat bien moi truong truoc khi chay.');
  process.exit(1);
}

const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
const started = Date.now();
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 30000);

try {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: 'Tra loi ngan gon bang tieng Viet.' }] },
      contents: [{ role: 'user', parts: [{ text: 'Module P2.5 la gi?' }] }],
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
  console.log(`status=${res.status} latencyMs=${latencyMs}`);
  console.log(`inputTokens=${usage.promptTokenCount ?? '?'} outputTokens=${usage.candidatesTokenCount ?? '?'} total=${usage.totalTokenCount ?? '?'}`);
  console.log(`answerHead=${text.slice(0, 100)}`);
  if (!res.ok) process.exit(1);
} catch (e) {
  console.error(`smoke that bai: ${e?.message ?? e}`);
  process.exit(1);
} finally {
  clearTimeout(timer);
}
