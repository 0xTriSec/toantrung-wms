/**
 * May tinh noi bo cho ke toan (Tier 1, khong goi LLM).
 * Chi tinh bieu thuc so hoc thuan tuy: + - * / % ^ ( ) .
 * Khong dung eval/Function, phan tich bang shunting-yard de tranh code injection.
 */

const MAX_EXPR_LEN = 100;

function normalizeOperators(input: string): string {
  let s = (input ?? '').toLowerCase();
  // Tieng Viet: cong/tru/nhan/chia -> ky hieu.
  s = s.replace(/cộng|cọng/g, '+');
  s = s.replace(/trừ|trư/g, '-');
  s = s.replace(/nhân|nhan/g, '*');
  s = s.replace(/chia/g, '/');
  s = s.replace(/[×x×]/g, '*');
  s = s.replace(/[÷]/g, '/');
  s = s.replace(/,/g, '.');
  return s;
}

const ALLOWED_WORDS_RE =
  /^(tính|tinh|giúp|giup|cho|hoi|hỏi|bằng|bang|bao|nhieu|nhiêu|kết|ket|quả|qua|la|là|phep|phép|cộng|cọng|trừ|trư|nhân|nhan|chia|với|voi|and|please|what|is|equal|equals|\s)*$/;

function stripWrapperWords(s: string): string {
  let t = normalizeOperators(s).trim();
  // Bo dau hoi, dau cham than, dau cham cuoi cau.
  t = t.replace(/[?!.,;]+$/g, '').trim();
  // Bo tien to hoi toan thong dung.
  t = t.replace(/^(t[ií]nh|gi[uú]p|cho|hỏi|hoi)\s+/i, '').trim();
  t = t.replace(/^(kết\s*quả|ket\s*qua|bang|bằng)\s+/i, '').trim();
  // Bo duoi kieu "bang bao nhieu", "la bao nhieu", "= ?".
  t = t.replace(/\s*(bằng|bang)\s*(bao\s*nhiêu|bao\s*nhieu)?\s*\??$/i, '').trim();
  t = t.replace(/\s*(là|la)\s*(bao\s*nhiêu|bao\s*nhieu|mấy|may)?\s*\??$/i, '').trim();
  t = t.replace(/\s*(kết\s*quả|ket\s*qua)\s*(là|la)?\s*\??$/i, '').trim();
  t = t.replace(/=\s*\??$/g, '').trim();
  // Chi giu lai phan bieu thuc o cuoi neu cau dai (vd "1+1 bang may" -> "1+1").
  const m = t.match(/([0-9][0-9+\-*/().\s%^]*[0-9)\]])\s*$/);
  if (m) t = m[1].trim();
  return t;
}

/** Tach bieu thuc toan thuan tuy tu cau hoi, tra null neu khong phai toan. */
export function tryExtractMathExpression(message: string): string | null {
  const raw = (message ?? '').trim();
  if (!raw || raw.length > 200) return null;
  const cleaned = stripWrapperWords(raw);
  if (!cleaned || cleaned.length < 3 || cleaned.length > MAX_EXPR_LEN) return null;
  if (/[a-zA-Z_đĐà-ỹÀ-Ỹ]/.test(cleaned)) return null;
  if (!/[0-9]/.test(cleaned)) return null;
  if (!/[+\-*/%^()]/.test(cleaned)) return null;
  if (!/^[0-9+\-*/().\s%^]+$/.test(cleaned)) return null;
  // Chan so diem thap phan vo nghia, ngoac lech.
  if (/\.\./.test(cleaned)) return null;
  const open = (cleaned.match(/\(/g) ?? []).length;
  const close = (cleaned.match(/\)/g) ?? []).length;
  if (open !== close) return null;
  if (/^[+\-*/%^)]/.test(cleaned.replace(/\s+/g, ''))) {
    // Cho phep dau am dau bieu thuc: -5+3.
    const nospace = cleaned.replace(/\s+/g, '');
    if (!/^-[0-9(]/.test(nospace)) return null;
  }
  // Kiem tra phan chu con lai (ngoai bieu thuc) chi la tu hoi toan vo hai.
  const withoutExpr = normalizeOperators(raw).replace(cleaned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ' ');
  const leftover = withoutExpr.replace(/[0-9+\-*/().\s%^=?!.,;:]+/g, ' ').trim().toLowerCase();
  if (leftover && !ALLOWED_WORDS_RE.test(leftover)) return null;
  return cleaned.replace(/\s+/g, ' ').trim();
}

type Token = { kind: 'num'; value: number } | { kind: 'op'; op: string } | { kind: 'paren'; p: '(' | ')' };

function tokenize(expr: string): Token[] | null {
  const s = expr.replace(/\s+/g, '');
  const tokens: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[0-9.]/.test(c)) {
      let j = i + 1;
      while (j < s.length && /[0-9.]/.test(s[j])) j += 1;
      const numStr = s.slice(i, j);
      if (!/^\d+(\.\d+)?$/.test(numStr)) return null;
      const v = Number(numStr);
      if (!Number.isFinite(v)) return null;
      tokens.push({ kind: 'num', value: v });
      i = j;
      continue;
    }
    if (c === '(' || c === ')') {
      tokens.push({ kind: 'paren', p: c });
      i += 1;
      continue;
    }
    if ('+-*/%^'.includes(c)) {
      // Dau am don ngoi: -5, (-3+2), 5*-2.
      const prev = tokens[tokens.length - 1];
      const isUnaryMinus =
        c === '-' &&
        (!prev || (prev.kind === 'op') || (prev.kind === 'paren' && prev.p === '('));
      if (isUnaryMinus) {
        let j = i + 1;
        while (j < s.length && /[0-9.]/.test(s[j])) j += 1;
        if (j === i + 1) return null;
        const numStr = s.slice(i, j);
        if (!/^-\d+(\.\d+)?$/.test(numStr)) return null;
        const v = Number(numStr);
        if (!Number.isFinite(v)) return null;
        tokens.push({ kind: 'num', value: v });
        i = j;
        continue;
      }
      tokens.push({ kind: 'op', op: c });
      i += 1;
      continue;
    }
    return null;
  }
  return tokens;
}

function toRpn(tokens: Token[]): Token[] | null {
  const out: Token[] = [];
  const stack: Token[] = [];
  const prec: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '^': 3 };
  const rightAssoc = new Set(['^']);
  for (const t of tokens) {
    if (t.kind === 'num') {
      out.push(t);
    } else if (t.kind === 'op') {
      while (stack.length) {
        const top = stack[stack.length - 1];
        if (top.kind !== 'op') break;
        const pTop = prec[top.op] ?? 0;
        const pCur = prec[t.op] ?? 0;
        if (pTop > pCur || (pTop === pCur && !rightAssoc.has(t.op))) {
          out.push(stack.pop() as Token);
        } else break;
      }
      stack.push(t);
    } else {
      if (t.p === '(') stack.push(t);
      else {
        let found = false;
        while (stack.length) {
          const top = stack.pop() as Token;
          if (top.kind === 'paren' && top.p === '(') {
            found = true;
            break;
          }
          out.push(top);
        }
        if (!found) return null;
      }
    }
  }
  while (stack.length) {
    const top = stack.pop() as Token;
    if (top.kind === 'paren') return null;
    out.push(top);
  }
  return out;
}

function evalRpn(rpn: Token[]): number | null {
  const stack: number[] = [];
  for (const t of rpn) {
    if (t.kind === 'num') {
      stack.push(t.value);
      continue;
    }
    if (t.kind === 'op') {
      if (stack.length < 2) return null;
      const b = stack.pop() as number;
      const a = stack.pop() as number;
      let r = 0;
      switch (t.op) {
        case '+': r = a + b; break;
        case '-': r = a - b; break;
        case '*': r = a * b; break;
        case '/':
          if (b === 0) return null;
          r = a / b;
          break;
        case '%':
          if (b === 0) return null;
          r = a % b;
          break;
        case '^': r = Math.pow(a, b); break;
        default: return null;
      }
      if (!Number.isFinite(r) || Math.abs(r) > 1e15) return null;
      stack.push(r);
      continue;
    }
    return null;
  }
  if (stack.length !== 1) return null;
  return stack[0];
}

/** Tinh bieu thuc so hoc, tra null neu khong hop le hoac chia cho 0. */
export function evaluateMathExpression(expr: string): number | null {
  const tokens = tokenize(expr);
  if (!tokens || !tokens.length) return null;
  const rpn = toRpn(tokens);
  if (!rpn) return null;
  const v = evalRpn(rpn);
  if (v === null || !Number.isFinite(v)) return null;
  // Lam tron sai so float (0.1+0.2).
  const rounded = Math.round(v * 1e10) / 1e10;
  return rounded;
}

export function formatMathResult(value: number): string {
  const rounded = Math.round(value * 1e10) / 1e10;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded).replace(/\.?0+$/, '');
}
