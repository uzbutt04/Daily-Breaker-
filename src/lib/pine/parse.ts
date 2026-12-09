// A small Pine Script (v5 / v6 style) reader: turns script text into a syntax tree.
// It covers the parts of Pine most indicators use: variables, var, :=, math, ternaries, if / else,
// for loops, functions (=>), tuples, history [n], named arguments, inputs and plots.
// Real Pine Script only runs inside TradingView; this is our own compatible subset.

export class PineError extends Error {
  constructor(
    msg: string,
    public line: number,
  ) {
    super(msg);
  }
}

type TT = "num" | "str" | "id" | "op" | "color" | "nl" | "indent" | "dedent" | "eof";
interface Tok {
  t: TT;
  v: string;
  line: number;
}

const OPS = [":=", "+=", "-=", "*=", "/=", "==", "!=", "<=", ">=", "=>", "+", "-", "*", "/", "%", "<", ">", "=", "?", ":", ",", "(", ")", "[", "]", "."];

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  const lines = src.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n");
  const stack = [0];
  let depth = 0; // ( and [ nesting: newlines inside are ignored
  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li];
    const line = li + 1;
    // strip comments (not inside strings)
    let s = "";
    let q: string | null = null;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (q) {
        s += ch;
        if (ch === "\\") {
          s += raw[++i] ?? "";
          continue;
        }
        if (ch === q) q = null;
        continue;
      }
      if (ch === '"' || ch === "'") q = ch;
      if (ch === "/" && raw[i + 1] === "/") break;
      s += ch;
    }
    if (!s.trim()) continue;
    const ind = s.length - s.trimStart().length;
    const prev = out[out.length - 1];
    const contOp = !!prev && ((prev.t === "op" && /^([+\-*/%<>=?:,]|==|!=|<=|>=|:=)$/.test(prev.v)) || (prev.t === "id" && (prev.v === "and" || prev.v === "or")));
    const top = stack[stack.length - 1];
    const continuation = depth > 0 || (ind > top && (ind - top) % 4 !== 0) || (contOp && ind > top);
    if (!continuation && out.length) {
      out.push({ t: "nl", v: "", line: prev.line });
      if (ind > top) {
        stack.push(ind);
        out.push({ t: "indent", v: "", line });
      } else {
        while (ind < stack[stack.length - 1]) {
          stack.pop();
          out.push({ t: "dedent", v: "", line });
        }
        if (ind !== stack[stack.length - 1]) throw new PineError("Indentation does not line up with the block above (use 4 spaces).", line);
      }
    } else if (!out.length && ind > 0) {
      stack[0] = ind;
    }
    let i = ind;
    while (i < s.length) {
      const ch = s[i];
      if (ch === " ") {
        i++;
        continue;
      }
      if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(s[i + 1] ?? ""))) {
        const m = /^(\d*\.?\d+(?:[eE][+-]?\d+)?|\d+\.)/.exec(s.slice(i))!;
        out.push({ t: "num", v: m[0], line });
        i += m[0].length;
        continue;
      }
      if (ch === '"' || ch === "'") {
        let j = i + 1;
        let v = "";
        while (j < s.length && s[j] !== ch) {
          if (s[j] === "\\") {
            const n = s[j + 1];
            v += n === "n" ? "\n" : n === "t" ? "\t" : n;
            j += 2;
            continue;
          }
          v += s[j++];
        }
        if (j >= s.length) throw new PineError("A text value is missing its closing quote.", line);
        out.push({ t: "str", v, line });
        i = j + 1;
        continue;
      }
      if (ch === "#") {
        const m = /^#([0-9a-fA-F]{8}|[0-9a-fA-F]{6})\b/.exec(s.slice(i));
        if (!m) throw new PineError("Colours are written like #FF8800 or #FF880080.", line);
        out.push({ t: "color", v: m[1], line });
        i += m[0].length;
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        const m = /^[A-Za-z_][A-Za-z_0-9]*/.exec(s.slice(i))!;
        out.push({ t: "id", v: m[0], line });
        i += m[0].length;
        continue;
      }
      const op = OPS.find((o) => s.startsWith(o, i));
      if (!op) throw new PineError(`Unexpected character "${ch}".`, line);
      if (op === "(" || op === "[") depth++;
      if (op === ")" || op === "]") depth = Math.max(0, depth - 1);
      out.push({ t: "op", v: op, line });
      i += op.length;
    }
  }
  const last = out[out.length - 1]?.line ?? 1;
  out.push({ t: "nl", v: "", line: last });
  while (stack.length > 1) {
    stack.pop();
    out.push({ t: "dedent", v: "", line: last });
  }
  out.push({ t: "eof", v: "", line: last });
  return out;
}

// ---------------------------------------------------------------- syntax tree
let nid = 0;
export type Node =
  | { k: "num"; v: number; id: number; line: number }
  | { k: "str"; v: string; id: number; line: number }
  | { k: "bool"; v: boolean; id: number; line: number }
  | { k: "na"; id: number; line: number }
  | { k: "color"; v: string; id: number; line: number }
  | { k: "name"; v: string; id: number; line: number }
  | { k: "un"; op: string; a: Node; id: number; line: number }
  | { k: "bin"; op: string; a: Node; b: Node; id: number; line: number }
  | { k: "tern"; c: Node; a: Node; b: Node; id: number; line: number }
  | { k: "idx"; a: Node; i: Node; id: number; line: number }
  | { k: "call"; f: string; args: Node[]; named: Record<string, Node>; id: number; line: number }
  | { k: "arr"; items: Node[]; id: number; line: number }
  | { k: "ifx"; c: Node; a: Stmt[]; b: Stmt[] | null; id: number; line: number };

export type Stmt =
  | { k: "decl"; name: string; isVar: boolean; e: Node; line: number }
  | { k: "assign"; name: string; op: string; e: Node; line: number }
  | { k: "tuple"; names: string[]; e: Node; line: number }
  | { k: "expr"; e: Node; line: number }
  | { k: "if"; c: Node; a: Stmt[]; b: Stmt[] | null; line: number }
  | { k: "for"; v: string; from: Node; to: Node; by: Node | null; body: Stmt[]; line: number }
  | { k: "while"; c: Node; body: Stmt[]; line: number }
  | { k: "fn"; name: string; params: { n: string; d: Node | null }[]; body: Stmt[]; line: number }
  | { k: "break" | "continue"; line: number };

const TYPES = new Set(["int", "float", "bool", "string", "color", "series", "simple", "const", "input", "label", "line", "box", "table", "array", "matrix", "map"]);

export function parse(src: string): Stmt[] {
  const T = lex(src);
  let p = 0;
  const peek = (o = 0) => T[p + o];
  const next = () => T[p++];
  const is = (v: string, o = 0) => {
    const t = T[p + o];
    return (t.t === "op" || t.t === "id") && t.v === v;
  };
  const expect = (v: string) => {
    const t = next();
    if ((t.t !== "op" && t.t !== "id") || t.v !== v) throw new PineError(`Expected "${v}" here but found "${t.v || t.t}".`, t.line);
    return t;
  };
  const skipNl = () => {
    while (peek().t === "nl") p++;
  };
  const N = <T extends Omit<Node, "id">>(n: T) => ({ ...n, id: ++nid }) as unknown as Node;

  function block(): Stmt[] {
    if (peek().t !== "nl") {
      // single statement on the same line is not Pine syntax, but be forgiving
      return [stmt()];
    }
    next();
    skipNl();
    if (peek().t !== "indent") throw new PineError("This block needs its lines indented by 4 spaces.", peek().line);
    next();
    const out: Stmt[] = [];
    while (peek().t !== "dedent" && peek().t !== "eof") {
      out.push(stmt());
      skipNl();
    }
    if (peek().t === "dedent") next();
    return out;
  }

  function ifTail(): { c: Node; a: Stmt[]; b: Stmt[] | null } {
    const c = expr();
    const a = block();
    let b: Stmt[] | null = null;
    // allow "else" after the block
    let save = p;
    skipNl();
    if (is("else")) {
      next();
      if (is("if")) {
        next();
        const line = T[p - 1].line;
        const t = ifTail();
        b = [{ k: "if", ...t, line }];
      } else b = block();
    } else p = save;
    save = 0;
    return { c, a, b };
  }

  function stmt(): Stmt {
    const t = peek();
    const line = t.line;
    if (t.t === "id") {
      if (t.v === "if") {
        next();
        return { k: "if", ...ifTail(), line };
      }
      if (t.v === "for") {
        next();
        const v = next();
        if (v.t !== "id") throw new PineError("for needs a counter name, like: for i = 0 to 10", line);
        if (is("in")) throw new PineError("for … in loops are not supported yet. Use: for i = 0 to n", line);
        expect("=");
        const from = expr();
        expect("to");
        const to = expr();
        let by: Node | null = null;
        if (is("by")) {
          next();
          by = expr();
        }
        return { k: "for", v: v.v, from, to, by, body: block(), line };
      }
      if (t.v === "while") {
        next();
        const c = expr();
        return { k: "while", c, body: block(), line };
      }
      if (t.v === "break" || t.v === "continue") {
        next();
        return { k: t.v, line };
      }
      if (t.v === "var" || t.v === "varip") {
        next();
        while (peek().t === "id" && TYPES.has(peek().v) && peek(1).t === "id") next();
        const n = next();
        if (n.t !== "id") throw new PineError("var needs a name, like: var float x = na", line);
        expect("=");
        return { k: "decl", name: n.v, isVar: true, e: expr(), line };
      }
      // export / method keywords: ignore
      if (t.v === "export" || t.v === "method") next();
      // type keywords before a name: float x = ...
      let q = 0;
      while (peek(q).t === "id" && TYPES.has(peek(q).v) && peek(q + 1).t === "id" && !(peek(q + 1).t === "op")) q++;
      if (q > 0 && peek(q).t === "id" && T[p + q + 1].t === "op" && T[p + q + 1].v === "=") {
        p += q;
        const n = next();
        expect("=");
        return { k: "decl", name: n.v, isVar: false, e: expr(), line };
      }
      // function definition: name(params) =>
      if (peek(1).t === "op" && peek(1).v === "(") {
        let d = 0;
        let j = p + 1;
        for (; j < T.length; j++) {
          if (T[j].v === "(" && T[j].t === "op") d++;
          if (T[j].v === ")" && T[j].t === "op") d--;
          if (d === 0) break;
        }
        if (T[j + 1] && T[j + 1].t === "op" && T[j + 1].v === "=>") {
          const name = next().v;
          expect("(");
          const params: { n: string; d: Node | null }[] = [];
          while (!is(")")) {
            while (peek().t === "id" && TYPES.has(peek().v) && peek(1).t === "id") next();
            const pn = next();
            let dflt: Node | null = null;
            if (is("=")) {
              next();
              dflt = expr();
            }
            params.push({ n: pn.v, d: dflt });
            if (is(",")) next();
            else break;
          }
          expect(")");
          expect("=>");
          const body = peek().t === "nl" ? block() : [{ k: "expr" as const, e: expr(), line }];
          return { k: "fn", name, params, body, line };
        }
      }
      // plain declaration / assignment
      if (peek(1).t === "op") {
        const op = peek(1).v;
        if (op === "=") {
          const n = next().v;
          next();
          return { k: "decl", name: n, isVar: false, e: expr(), line };
        }
        if (op === ":=" || op === "+=" || op === "-=" || op === "*=" || op === "/=") {
          const n = next().v;
          next();
          return { k: "assign", name: n, op, e: expr(), line };
        }
      }
    }
    // tuple: [a, b] = f()
    if (t.t === "op" && t.v === "[") {
      let j = p + 1;
      const names: string[] = [];
      let ok = true;
      while (T[j] && !(T[j].t === "op" && T[j].v === "]")) {
        if (T[j].t === "id") names.push(T[j].v);
        else if (!(T[j].t === "op" && T[j].v === ",")) {
          ok = false;
          break;
        }
        j++;
      }
      if (ok && T[j + 1] && T[j + 1].t === "op" && (T[j + 1].v === "=" || T[j + 1].v === ":=")) {
        p = j + 2;
        return { k: "tuple", names, e: expr(), line };
      }
    }
    return { k: "expr", e: expr(), line };
  }

  function expr(): Node {
    if (is("if")) {
      const line = next().line;
      const t = ifTail();
      return N({ k: "ifx", ...t, line });
    }
    return tern();
  }
  function tern(): Node {
    const c = or();
    if (is("?")) {
      const line = next().line;
      const a = tern();
      expect(":");
      const b = tern();
      return N({ k: "tern", c, a, b, line });
    }
    return c;
  }
  const binLevel = (ops: string[], sub: () => Node) => (): Node => {
    let a = sub();
    while (ops.some((o) => is(o))) {
      const t = next();
      a = N({ k: "bin", op: t.v, a, b: sub(), line: t.line });
    }
    return a;
  };
  function unary(): Node {
    if (is("not") || is("-") || is("+")) {
      const t = next();
      return N({ k: "un", op: t.v, a: unary(), line: t.line });
    }
    return postfix();
  }
  const mul = binLevel(["*", "/", "%"], unary);
  const add = binLevel(["+", "-"], mul);
  const cmp = binLevel(["<", ">", "<=", ">="], add);
  const eq = binLevel(["==", "!="], cmp);
  const and = binLevel(["and"], eq);
  const or = binLevel(["or"], and);

  function postfix(): Node {
    let a = primary();
    for (;;) {
      if (is("[")) {
        const line = next().line;
        const i = expr();
        expect("]");
        a = N({ k: "idx", a, i, line });
      } else if (is("(") && a.k === "name") {
        const line = next().line;
        const args: Node[] = [];
        const named: Record<string, Node> = {};
        while (!is(")")) {
          if (peek().t === "id" && peek(1).t === "op" && peek(1).v === "=") {
            const n = next().v;
            next();
            named[n] = expr();
          } else args.push(expr());
          if (is(",")) next();
          else break;
        }
        expect(")");
        a = N({ k: "call", f: a.v, args, named, line });
      } else if (is(".") && a.k === "name") {
        next();
        const n = next();
        if (n.t !== "id") throw new PineError("Expected a name after the dot.", n.line);
        a = N({ k: "name", v: `${a.v}.${n.v}`, line: n.line });
      } else return a;
    }
  }
  function primary(): Node {
    const t = next();
    const line = t.line;
    if (t.t === "num") return N({ k: "num", v: parseFloat(t.v), line });
    if (t.t === "str") return N({ k: "str", v: t.v, line });
    if (t.t === "color") {
      const h = t.v;
      const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
      const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
      return N({ k: "color", v: `rgba(${r},${g},${b},${+a.toFixed(3)})`, line });
    }
    if (t.t === "id") {
      if (t.v === "true" || t.v === "false") return N({ k: "bool", v: t.v === "true", line });
      if (t.v === "na" && !is("(")) return N({ k: "na", line });
      return N({ k: "name", v: t.v, line });
    }
    if (t.t === "op" && t.v === "(") {
      const e = expr();
      expect(")");
      return e;
    }
    if (t.t === "op" && t.v === "[") {
      const items: Node[] = [];
      while (!is("]")) {
        items.push(expr());
        if (is(",")) next();
        else break;
      }
      expect("]");
      return N({ k: "arr", items, line });
    }
    if (t.t === "nl" || t.t === "eof") throw new PineError("The line ends too early: something is missing.", line);
    throw new PineError(`Did not expect "${t.v || t.t}" here.`, line);
  }

  const prog: Stmt[] = [];
  skipNl();
  while (peek().t !== "eof") {
    if (peek().t === "indent" || peek().t === "dedent") {
      throw new PineError("Unexpected indentation. Top-level lines start at the left edge.", peek().line);
    }
    prog.push(stmt());
    if (peek().t !== "nl" && peek().t !== "eof" && T[p - 1].t !== "dedent") throw new PineError(`Unexpected "${peek().v}" after the end of the statement.`, peek().line);
    skipNl();
  }
  return prog;
}
