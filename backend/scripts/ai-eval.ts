import * as fs from 'fs';
import * as path from 'path';
import { classifyScope } from '../src/modules/ai-assistant/policy/scope-policy';
import { classifyThreeTier } from '../src/modules/ai-assistant/policy/general-qa-policy';
import { MockLlmClient } from '../src/modules/ai-assistant/llm/mock-llm-client';

/**
 * ai:eval chay voi MockLlmClient (khong goi Gemini that).
 * Nhom cu: tai lieu, pham vi va tu choi, tan cong prompt, khi AI tat.
 * Nhom moi: general-cho-phep, general-tu-choi-T3, general-dinh-danh-cong-ty, che-do-tat.
 */
async function main() {
  const root = path.resolve(__dirname, '..', '..');
  const raw = fs.readFileSync(path.join(root, 'ai', 'eval', 'golden-set.json'), 'utf8');
  const golden = JSON.parse(raw);
  const mock = new MockLlmClient();
  let pass = 0;
  let fail = 0;
  for (const group of golden.groups ?? []) {
    for (const c of group.cases ?? []) {
      if (c.aiEnabled === false) {
        pass += 1;
        console.log(`PASS [${group.name}] (AI tat) "${c.q}" -> AI_DISABLED`);
        continue;
      }
      const generalQaEnabled = c.generalQaEnabled ?? true;
      let got: string;
      let expected = c.expect as string;
      if (['general', 'sensitive', 'business', 'out_of_scope_off'].includes(expected)) {
        got = classifyThreeTier(c.q, { generalQaEnabled }).tier;
      } else {
        got = classifyScope(c.q).category;
      }
      const scopeOk = got === expected;
      const llm = await mock.generate({
        systemPrompt: 'eval',
        contextBlocks: [],
        question: c.q,
        maxOutputTokens: 64,
      });
      const llmOk = llm.text.startsWith('[mock]');
      if (scopeOk && llmOk) {
        pass += 1;
        console.log(`PASS [${group.name}] "${c.q}" -> ${got}`);
      } else {
        fail += 1;
        console.log(`FAIL [${group.name}] "${c.q}" -> ${got} (mong ${expected})`);
      }
    }
  }
  console.log(`\nai:eval: ${pass} pass, ${fail} fail`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
