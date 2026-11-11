import * as fs from 'fs';
import * as path from 'path';
import { normalizeVietnamese } from '../policy/scope-policy';

export interface KnowledgeChunk {
  file: string;
  section: string;
  title: string;
  text: string;
  normalized: string;
}

export interface KnowledgeHit extends KnowledgeChunk {
  score: number;
}

function parseFrontMatter(content: string): { access: string; title: string; body: string } {
  if (!content.startsWith('---')) return { access: 'noi-bo', title: '', body: content };
  const end = content.indexOf('---', 3);
  if (end < 0) return { access: 'noi-bo', title: '', body: content };
  const head = content.slice(3, end);
  const body = content.slice(end + 3);
  const access = /access\s*:\s*([^\s]+)/.exec(head)?.[1]?.trim() ?? 'noi-bo';
  const title = /title\s*:\s*(.+)/.exec(head)?.[1]?.trim() ?? '';
  return { access, title, body };
}

function splitSections(body: string): { section: string; text: string }[] {
  const lines = body.split('\n');
  const sections: { section: string; text: string }[] = [];
  let current = 'Mo dau';
  let buf: string[] = [];
  for (const line of lines) {
    const m = /^(#{1,4})\s+(.*)/.exec(line.trim());
    if (m) {
      if (buf.join('\n').trim()) sections.push({ section: current, text: buf.join('\n').trim() });
      current = m[2].trim();
      buf = [];
    } else {
      buf.push(line);
    }
  }
  if (buf.join('\n').trim()) sections.push({ section: current, text: buf.join('\n').trim() });
  return sections.slice(0, 500);
}

/** Doc ai/knowledge tu dia, chi nap tep access hop le (noi-bo, cong-khai). */
export function loadKnowledgeChunks(knowledgeDir: string): KnowledgeChunk[] {
  const chunks: KnowledgeChunk[] = [];
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        const content = fs.readFileSync(full, 'utf8');
        const { access, title, body } = parseFrontMatter(content);
        if (!['noi-bo', 'cong-khai', 'internal', 'public'].includes(access)) continue;
        const rel = path.relative(knowledgeDir, full).replace(/\\/g, '/');
        for (const s of splitSections(body)) {
          const text = `${title}\n${s.section}\n${s.text}`.slice(0, 4000);
          chunks.push({
            file: rel,
            section: s.section.slice(0, 200),
            title: title.slice(0, 200),
            text,
            normalized: normalizeVietnamese(text),
          });
        }
      }
    }
  };
  walk(knowledgeDir);
  return chunks;
}

function tokenize(text: string): string[] {
  return text.split(/[^a-z0-9_đà-ỹ]+/i).filter((t) => t.length > 1).slice(0, 500);
}

/** BM25 don gian trong bo nho, ho tro tieng Viet co dau va khong dau. */
export function searchKnowledge(chunks: KnowledgeChunk[], query: string, topK = 3): KnowledgeHit[] {
  const qNorm = normalizeVietnamese(query);
  const qTerms = tokenize(qNorm);
  if (!qTerms.length) return [];
  const docCount = chunks.length || 1;
  const df = new Map<string, number>();
  for (const c of chunks) {
    const seen = new Set(tokenize(c.normalized));
    for (const t of qTerms) if (seen.has(t)) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const k1 = 1.2;
  const b = 0.75;
  const avgLen = chunks.reduce((s, c) => s + tokenize(c.normalized).length, 0) / docCount || 1;
  const scored = chunks.map((c) => {
    const tokens = tokenize(c.normalized);
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const t of qTerms) {
      const f = tf.get(t) ?? 0;
      if (!f) continue;
      const n = df.get(t) ?? 0;
      const idf = Math.log(1 + (docCount - n + 0.5) / (n + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * tokens.length) / avgLen)));
    }
    return { ...c, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, topK);
}
