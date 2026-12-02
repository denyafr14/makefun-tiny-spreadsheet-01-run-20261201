// A tiny spreadsheet evaluator: the formula subset SPEC.md states, written
// from that spec. One program answers a whole set: it reads every workbook
// under /input/<id>/workbook.txt and writes /output/<id>/values.txt.
// Node 22, standard library only, no network, no clock: the same input
// always gives the same bytes.
//
// Local run: mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const IN = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---------------------------------------------------------------- errors

const err = (code) => ({ code });
const isErr = (v) => v !== null && typeof v === 'object' && typeof v.code === 'string';
const MIN_SERIAL = 61;
const MAX_SERIAL = 2958465;

// ---------------------------------------------------------------- workbook text

function literalOf(content) {
  if (content.startsWith("'")) return content.slice(1);
  if (content === 'TRUE') return true;
  if (content === 'FALSE') return false;
  if (/^-?\d+(\.\d+)?$/.test(content)) return Number(content);
  return content;
}

function parseWorkbook(text) {
  const cells = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    const tab = line.indexOf('\t');
    const m = /^([A-Z])([1-9]\d{0,2})$/.exec(line.slice(0, tab));
    if (tab < 0 || m === null) throw new Error('workbook.txt: bad line ' + JSON.stringify(line.slice(0, 40)));
    cells.push({ ref: m[0], c: m[1].charCodeAt(0) - 64, r: Number(m[2]), content: line.slice(tab + 1) });
  }
  return cells;
}

// ---------------------------------------------------------------- scanner

const TWO_CHAR_OPS = new Set(['<>', '<=', '>=']);
const ONE_CHAR_OPS = new Set(['-', '+', '*', '/', '^', '&', '=', '<', '>', '%', '(', ')', ',']);

function isSpace(ch) {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
}
function isDigit(ch) {
  return ch >= '0' && ch <= '9';
}
function isLetter(ch) {
  return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z');
}
function isWordChar(ch) {
  return isLetter(ch) || isDigit(ch) || ch === '_' || ch === '.';
}

/** One `$?L$?D` cell at src[j..], or null; used for both corners of a range. */
function scanOneCell(src, j) {
  if (src[j] === '$') j++;
  const col = src[j];
  if (!(col >= 'A' && col <= 'Z')) return null;
  j++;
  if (src[j] === '$') j++;
  if (!(src[j] >= '1' && src[j] <= '9')) return null;
  const first = j;
  while (j < src.length && isDigit(src[j]) && j - first < 3) j++;
  return { c: col.charCodeAt(0) - 64, r: Number(src.slice(first, j)), end: j };
}

/** A reference or range token at src[i..], or null when the text is no reference. */
function scanRef(src, i) {
  const a = scanOneCell(src, i);
  if (a === null) return null;
  let b = a;
  let j = a.end;
  if (src[j] === ':') {
    const q = scanOneCell(src, j + 1);
    if (q === null) return null;
    b = q;
    j = q.end;
  }
  const next = src[j];
  if (next !== undefined && (isLetter(next) || isDigit(next) || next === '_' || next === '.' || next === '(')) return null;
  if (a.c === b.c && a.r === b.r) return { tok: { k: 'cell', c: a.c, r: a.r }, end: j };
  return {
    tok: { k: 'rect', c1: Math.min(a.c, b.c), r1: Math.min(a.r, b.r), c2: Math.max(a.c, b.c), r2: Math.max(a.r, b.r) },
    end: j,
  };
}

function scan(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (isSpace(ch)) {
      i++;
      continue;
    }
    if (isDigit(ch)) {
      let j = i;
      while (j < src.length && isDigit(src[j])) j++;
      if (src[j] === '.' && isDigit(src[j + 1])) {
        j++;
        while (j < src.length && isDigit(src[j])) j++;
      }
      toks.push({ k: 'num', v: Number(src.slice(i, j)) });
      i = j;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      let s = '';
      for (;;) {
        if (j >= src.length) throw new SyntaxError('unterminated string in ' + JSON.stringify(src));
        if (src[j] === '"') {
          if (src[j + 1] === '"') {
            s += '"';
            j += 2;
          } else {
            j++;
            break;
          }
        } else {
          s += src[j];
          j++;
        }
      }
      toks.push({ k: 'str', v: s });
      i = j;
      continue;
    }
    if (ch === '$' || (ch >= 'A' && ch <= 'Z')) {
      const ref = scanRef(src, i);
      if (ref !== null) {
        toks.push(ref.tok);
        i = ref.end;
        continue;
      }
      if (ch === '$') throw new SyntaxError('no token at ' + i + ' of ' + JSON.stringify(src));
    }
    if (isLetter(ch) || ch === '_') {
      let j = i;
      while (j < src.length && isWordChar(src[j])) j++;
      toks.push({ k: 'id', v: src.slice(i, j).toUpperCase() });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      toks.push({ k: 'op', v: two });
      i += 2;
      continue;
    }
    if (ONE_CHAR_OPS.has(ch)) {
      toks.push({ k: 'op', v: ch });
      i++;
      continue;
    }
    throw new SyntaxError('no token at ' + i + ' of ' + JSON.stringify(src));
  }
  return toks;
}

// ---------------------------------------------------------------- parser

function parseFormula(src) {
  const ts = scan(src);
  let p = 0;
  const at = (v) => ts[p] !== undefined && ts[p].k === 'op' && ts[p].v === v;
  const take = (v) => {
    if (!at(v)) throw new SyntaxError('expected ' + v + ' in ' + JSON.stringify(src));
    p++;
  };
  const chain = (down, ops) => () => {
    let left = down();
    while (ts[p] !== undefined && ts[p].k === 'op' && ops.includes(ts[p].v)) {
      const op = ts[p++].v;
      left = { t: 'bin', op, l: left, r: down() };
    }
    return left;
  };
  const atom = () => {
    const tk = ts[p++];
    if (tk === undefined) throw new SyntaxError('unexpected end of ' + JSON.stringify(src));
    if (tk.k === 'num') return { t: 'num', v: tk.v };
    if (tk.k === 'str') return { t: 'txt', v: tk.v };
    if (tk.k === 'cell') return { t: 'cell', c: tk.c, r: tk.r };
    if (tk.k === 'rect') return { t: 'rect', c1: tk.c1, r1: tk.r1, c2: tk.c2, r2: tk.r2 };
    if (tk.k === 'id') {
      if (at('(')) {
        p++;
        const args = [];
        if (!at(')')) {
          args.push(cmp());
          while (at(',')) {
            p++;
            args.push(cmp());
          }
        }
        take(')');
        return { t: 'call', fn: tk.v, args };
      }
      if (tk.v === 'TRUE') return { t: 'bool', v: true };
      if (tk.v === 'FALSE') return { t: 'bool', v: false };
      return { t: 'name', v: tk.v };
    }
    if (tk.k === 'op' && tk.v === '(') {
      const e = cmp();
      take(')');
      return e;
    }
    throw new SyntaxError('unexpected ' + tk.v + ' in ' + JSON.stringify(src));
  };
  const sign = () => {
    if (at('-') || at('+')) {
      const op = ts[p++].v;
      return { t: 'un', op, x: sign() };
    }
    return atom();
  };
  const pct = () => {
    let x = sign();
    while (at('%')) {
      p++;
      x = { t: 'pct', x };
    }
    return x;
  };
  const pow = chain(pct, ['^']);
  const mul = chain(pow, ['*', '/']);
  const add = chain(mul, ['+', '-']);
  const cat = chain(add, ['&']);
  const cmp = chain(cat, ['=', '<>', '<', '>', '<=', '>=']);
  const tree = cmp();
  if (p < ts.length) throw new SyntaxError('trailing ' + ts[p].v + ' in ' + JSON.stringify(src));
  return tree;
}

/** Every cell a tree names: single cells and every cell of every range. */
function collectRefs(node, singles, rects) {
  switch (node.t) {
    case 'cell':
      singles.push(node);
      break;
    case 'rect':
      rects.push(node);
      break;
    case 'bin':
      collectRefs(node.l, singles, rects);
      collectRefs(node.r, singles, rects);
      break;
    case 'un':
    case 'pct':
      collectRefs(node.x, singles, rects);
      break;
    case 'call':
      for (const a of node.args) collectRefs(a, singles, rects);
      break;
  }
}

// ---------------------------------------------------------------- coercions

const NUM_TEXT = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(%?)\s*$/;

function asNumber(v) {
  if (typeof v === 'number') return v;
  if (v === null) return 0;
  if (isErr(v)) return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const m = NUM_TEXT.exec(v);
  if (m === null) return err('#VALUE!');
  return m[2] === '%' ? Number(m[1]) / 100 : Number(m[1]);
}

function numAsText(n) {
  if (n === 0) return '0';
  return String(Number(n.toPrecision(15)));
}

function asText(v) {
  if (typeof v === 'string') return v;
  if (v === null) return '';
  if (isErr(v)) return v;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return numAsText(v);
}

function asBool(v) {
  if (typeof v === 'boolean') return v;
  if (isErr(v)) return v;
  if (v === null) return false;
  if (typeof v === 'number') return v !== 0;
  const u = v.toUpperCase();
  if (u === 'TRUE') return true;
  if (u === 'FALSE') return false;
  return err('#VALUE!');
}

function finiteOrNum(x) {
  return Number.isFinite(x) ? x : err('#NUM!');
}

function rankOf(v) {
  return typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2;
}

/** -1, 0 or 1: a before b in the comparison order (numbers, then text case-folded, then FALSE and TRUE). */
function compareVals(a, b) {
  if (a === null || b === null) {
    if (a === null && b === null) return 0;
    if (a === null) a = typeof b === 'number' ? 0 : typeof b === 'string' ? '' : false;
    else b = typeof a === 'number' ? 0 : typeof a === 'string' ? '' : false;
  }
  const ra = rankOf(a);
  const rb = rankOf(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 1) {
    const la = a.toLowerCase();
    const lb = b.toLowerCase();
    return la < lb ? -1 : la > lb ? 1 : 0;
  }
  const x = Number(a);
  const y = Number(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

function sameKind(a, b) {
  return a !== null && b !== null && !isErr(a) && !isErr(b) && rankOf(a) === rankOf(b);
}

function rectOf(node) {
  if (node.t === 'rect') return node;
  if (node.t === 'cell') return { c1: node.c, r1: node.r, c2: node.c, r2: node.r };
  return null;
}

// ---------------------------------------------------------------- dates

/** Proleptic Gregorian day numbers, 1970 = 0 (Howard Hinnant's civil algorithms). */
function daysFromCivil(y, m, d) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = m > 2 ? m - 3 : m + 9;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
  const zz = z + 719468;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return [m <= 2 ? y + 1 : y, m, d];
}

/** Serial 0's day number: the thirtieth of December 1899, so serial 61 is the first of March 1900, as in Excel. */
const EPOCH_DAYS = daysFromCivil(1899, 12, 30);

// ---------------------------------------------------------------- the sheet

class Sheet {
  constructor(cells) {
    this.byKey = new Map();
    for (const cell of cells) {
      const isFormula = cell.content.startsWith('=');
      this.byKey.set(cell.r * 32 + cell.c, {
        ref: cell.ref,
        c: cell.c,
        r: cell.r,
        formula: isFormula,
        tree: isFormula ? parseFormula(cell.content.slice(1)) : null,
        value: isFormula ? undefined : literalOf(cell.content),
      });
    }
    this.formulas = [...this.byKey.values()].filter((x) => x.formula);
    this.cyclic = this.findCycles();
  }

  /** Tarjan's strongly connected components over the static reference graph; a component of two or more cells, or a cell naming itself, is circular. */
  findCycles() {
    const deps = new Map();
    for (const f of this.formulas) {
      const singles = [];
      const rects = [];
      collectRefs(f.tree, singles, rects);
      const out = new Set();
      for (const s of singles) {
        const g = this.byKey.get(s.r * 32 + s.c);
        if (g !== undefined && g.formula) out.add(g);
      }
      for (const q of rects) {
        for (const g of this.formulas) {
          if (g.c >= q.c1 && g.c <= q.c2 && g.r >= q.r1 && g.r <= q.r2) out.add(g);
        }
      }
      deps.set(f, [...out]);
    }
    const cyclic = new Set();
    const index = new Map();
    const low = new Map();
    const onStack = new Set();
    const stack = [];
    let n = 0;
    for (const start of this.formulas) {
      if (index.has(start)) continue;
      const work = [[start, 0]];
      while (work.length > 0) {
        const frame = work[work.length - 1];
        const v = frame[0];
        if (frame[1] === 0) {
          index.set(v, n);
          low.set(v, n);
          n++;
          stack.push(v);
          onStack.add(v);
        }
        const nbrs = deps.get(v);
        if (frame[1] < nbrs.length) {
          const w = nbrs[frame[1]++];
          if (!index.has(w)) {
            work.push([w, 0]);
          } else if (onStack.has(w)) {
            low.set(v, Math.min(low.get(v), index.get(w)));
          }
        } else {
          work.pop();
          if (work.length > 0) {
            const parent = work[work.length - 1][0];
            low.set(parent, Math.min(low.get(parent), low.get(v)));
          }
          if (low.get(v) === index.get(v)) {
            const comp = [];
            let w;
            do {
              w = stack.pop();
              onStack.delete(w);
              comp.push(w);
            } while (w !== v);
            if (comp.length > 1 || deps.get(v).includes(v)) for (const x of comp) cyclic.add(x);
          }
        }
      }
    }
    return cyclic;
  }

  /** A cell's value: a number, text, a boolean, an error or null (blank). */
  valueOf(c, r) {
    const x = this.byKey.get(r * 32 + c);
    if (x === undefined) return null;
    if (!x.formula) return x.value;
    if (this.cyclic.has(x)) return err('#CIRC!');
    if (x.value === undefined) x.value = settle(this.eval(x.tree));
    return x.value;
  }

  cellsIn(q) {
    const out = [];
    for (let r = q.r1; r <= q.r2; r++) {
      for (let c = q.c1; c <= q.c2; c++) out.push(this.valueOf(c, r));
    }
    return out;
  }

  /** The numbers SUM, AVERAGE, MIN and MAX read: a reference's numbers (its first error stops them), a value coerced. */
  numbersOf(args) {
    const out = [];
    for (const a of args) {
      const q = rectOf(a);
      if (q !== null) {
        for (const v of this.cellsIn(q)) {
          if (isErr(v)) return v;
          if (typeof v === 'number') out.push(v);
        }
      } else {
        const v = asNumber(this.eval(a));
        if (isErr(v)) return v;
        out.push(v);
      }
    }
    return out;
  }

  /** The position (0-based) MATCH and VLOOKUP find for v in list by match type t (0, 1 or -1), -1 when none. */
  findPos(v, list, t) {
    let found = -1;
    for (let k = 0; k < list.length; k++) {
      const x = list[k];
      if (!sameKind(x, v)) continue;
      const o = compareVals(x, v);
      if (t === 0) {
        if (o === 0) return k;
      } else if (t === 1 ? o <= 0 : o >= 0) found = k;
      else break;
    }
    return found;
  }

  whole(v) {
    return isErr(v) ? v : Math.trunc(v);
  }

  side(args, left) {
    if (args.length < 1 || args.length > 2) return err('#VALUE!');
    const t = asText(this.eval(args[0]));
    if (isErr(t)) return t;
    const n = args.length === 2 ? this.whole(asNumber(this.eval(args[1]))) : 1;
    if (isErr(n)) return n;
    if (n < 0) return err('#VALUE!');
    return left ? t.slice(0, n) : n === 0 ? '' : t.slice(-n);
  }

  datePart(args, k) {
    if (args.length !== 1) return err('#VALUE!');
    let n = asNumber(this.eval(args[0]));
    if (isErr(n)) return n;
    n = Math.floor(n);
    if (n < MIN_SERIAL || n > MAX_SERIAL) return err('#NUM!');
    return civilFromDays(n + EPOCH_DAYS)[k];
  }

  callFn(name, args) {
    switch (name) {
      case 'SUM': {
        const xs = this.numbersOf(args);
        if (isErr(xs)) return xs;
        let s = 0;
        for (const x of xs) s += x;
        return finiteOrNum(s);
      }
      case 'AVERAGE': {
        const xs = this.numbersOf(args);
        if (isErr(xs)) return xs;
        if (xs.length === 0) return err('#DIV/0!');
        let s = 0;
        for (const x of xs) s += x;
        return finiteOrNum(s / xs.length);
      }
      case 'MIN': {
        const xs = this.numbersOf(args);
        if (isErr(xs)) return xs;
        let m = xs.length === 0 ? 0 : xs[0];
        for (const x of xs) if (x < m) m = x;
        return m;
      }
      case 'MAX': {
        const xs = this.numbersOf(args);
        if (isErr(xs)) return xs;
        let m = xs.length === 0 ? 0 : xs[0];
        for (const x of xs) if (x > m) m = x;
        return m;
      }
      case 'COUNT': {
        let n = 0;
        for (const a of args) {
          const q = rectOf(a);
          if (q !== null) {
            for (const v of this.cellsIn(q)) if (typeof v === 'number') n++;
            continue;
          }
          const v = this.eval(a);
          if (typeof v === 'number') n++;
          else if (typeof v === 'boolean' || (typeof v === 'string' && !isErr(asNumber(v)))) n++;
        }
        return n;
      }
      case 'IF': {
        if (args.length < 2 || args.length > 3) return err('#VALUE!');
        const c = asBool(this.eval(args[0]));
        if (isErr(c)) return c;
        if (c) return this.eval(args[1]);
        return args.length === 3 ? this.eval(args[2]) : false;
      }
      case 'VLOOKUP': {
        if (args.length < 3 || args.length > 4) return err('#VALUE!');
        const v = this.eval(args[0]);
        if (isErr(v)) return v;
        if (v === null) return err('#N/A');
        const q = rectOf(args[1]);
        if (q === null) return err('#VALUE!');
        const col = this.whole(asNumber(this.eval(args[2])));
        if (isErr(col)) return col;
        const approx = args.length === 4 ? asBool(this.eval(args[3])) : true;
        if (isErr(approx)) return approx;
        if (col < 1) return err('#VALUE!');
        if (col > q.c2 - q.c1 + 1) return err('#REF!');
        const keys = this.cellsIn({ c1: q.c1, r1: q.r1, c2: q.c1, r2: q.r2 });
        const k = this.findPos(v, keys, approx ? 1 : 0);
        if (k < 0) return err('#N/A');
        return this.valueOf(q.c1 + col - 1, q.r1 + k);
      }
      case 'INDEX': {
        if (args.length < 2 || args.length > 3) return err('#VALUE!');
        const q = rectOf(args[0]);
        if (q === null) return err('#VALUE!');
        let row = this.whole(asNumber(this.eval(args[1])));
        if (isErr(row)) return row;
        let col = 1;
        if (args.length === 3) {
          col = this.whole(asNumber(this.eval(args[2])));
          if (isErr(col)) return col;
        } else if (q.r1 === q.r2 && q.c2 > q.c1) {
          col = row;
          row = 1;
        }
        if (row < 1 || col < 1) return err('#VALUE!');
        if (row > q.r2 - q.r1 + 1 || col > q.c2 - q.c1 + 1) return err('#REF!');
        return this.valueOf(q.c1 + col - 1, q.r1 + row - 1);
      }
      case 'MATCH': {
        if (args.length < 2 || args.length > 3) return err('#VALUE!');
        const v = this.eval(args[0]);
        if (isErr(v)) return v;
        if (v === null) return err('#N/A');
        const q = rectOf(args[1]);
        if (q === null) return err('#VALUE!');
        let t = 1;
        if (args.length === 3) {
          t = this.whole(asNumber(this.eval(args[2])));
          if (isErr(t)) return t;
          t = Math.sign(t);
        }
        if (q.r1 !== q.r2 && q.c1 !== q.c2) return err('#N/A');
        const k = this.findPos(v, this.cellsIn(q), t);
        return k < 0 ? err('#N/A') : k + 1;
      }
      case 'CONCAT': {
        let s = '';
        for (const a of args) {
          const q = rectOf(a);
          const vs = q !== null ? this.cellsIn(q) : [this.eval(a)];
          for (const v of vs) {
            const t = asText(v);
            if (isErr(t)) return t;
            s += t;
          }
        }
        return s;
      }
      case 'LEFT':
        return this.side(args, true);
      case 'RIGHT':
        return this.side(args, false);
      case 'LEN': {
        if (args.length !== 1) return err('#VALUE!');
        const t = asText(this.eval(args[0]));
        return isErr(t) ? t : t.length;
      }
      case 'DATE': {
        if (args.length !== 3) return err('#VALUE!');
        const p = [];
        for (const a of args) {
          const x = this.whole(asNumber(this.eval(a)));
          if (isErr(x)) return x;
          p.push(x);
        }
        const [y, m, d] = p;
        if (y < 1900 || y > 9999) return err('#NUM!');
        const months = y * 12 + (m - 1);
        const yy = Math.floor(months / 12);
        const serial = daysFromCivil(yy, months - yy * 12 + 1, 1) + (d - 1) - EPOCH_DAYS;
        if (serial < MIN_SERIAL || serial > MAX_SERIAL) return err('#NUM!');
        return serial;
      }
      case 'YEAR':
        return this.datePart(args, 0);
      case 'MONTH':
        return this.datePart(args, 1);
      case 'DAY':
        return this.datePart(args, 2);
      default:
        return err('#NAME?');
    }
  }

  binary(op, a, b) {
    if (op === '&') {
      const s = asText(a);
      if (isErr(s)) return s;
      const t = asText(b);
      return isErr(t) ? t : s + t;
    }
    if (op === '=' || op === '<>' || op === '<' || op === '>' || op === '<=' || op === '>=') {
      if (isErr(a)) return a;
      if (isErr(b)) return b;
      const o = compareVals(a, b);
      return op === '=' ? o === 0 : op === '<>' ? o !== 0 : op === '<' ? o < 0 : op === '>' ? o > 0 : op === '<=' ? o <= 0 : o >= 0;
    }
    const x = asNumber(a);
    if (isErr(x)) return x;
    const y = asNumber(b);
    if (isErr(y)) return y;
    if (op === '+') return finiteOrNum(x + y);
    if (op === '-') return finiteOrNum(x - y);
    if (op === '*') return finiteOrNum(x * y);
    if (op === '/') return y === 0 ? err('#DIV/0!') : finiteOrNum(x / y);
    if (x === 0 && y === 0) return err('#NUM!');
    if (x === 0 && y < 0) return err('#DIV/0!');
    const p = Math.pow(x, y);
    return Number.isNaN(p) ? err('#NUM!') : finiteOrNum(p);
  }

  /** A tree's value in a value context (a range there is #VALUE!). */
  eval(node) {
    switch (node.t) {
      case 'num':
      case 'txt':
      case 'bool':
        return node.v;
      case 'cell':
        return this.valueOf(node.c, node.r);
      case 'rect':
        return err('#VALUE!');
      case 'name':
        return err('#NAME?');
      case 'un': {
        const v = this.eval(node.x);
        if (node.op === '+') return v;
        const x = asNumber(v);
        return isErr(x) ? x : x === 0 ? 0 : -x;
      }
      case 'pct': {
        const x = asNumber(this.eval(node.x));
        return isErr(x) ? x : x / 100;
      }
      case 'call':
        return this.callFn(node.fn, node.args);
      case 'bin': {
        const a = this.eval(node.l);
        const b = this.eval(node.r);
        return this.binary(node.op, a, b);
      }
    }
    throw new Error('no node ' + node.t);
  }
}

/** A formula's value settled for a cell: a blank is 0, anything unsettled is #VALUE!. */
function settle(v) {
  return v === null ? 0 : v === undefined ? err('#VALUE!') : v;
}

// ---------------------------------------------------------------- answers

/** A value as values.txt writes it: a number in JavaScript's shortest form, text as a JSON string, TRUE, FALSE or an error code. */
function showValue(v) {
  if (isErr(v)) return v.code;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === null) return '0';
  return String(v === 0 ? 0 : v);
}

/** Every formula cell of workbook.txt and its value, in file order. */
function answerWorkbook(text) {
  const cells = parseWorkbook(text);
  const sheet = new Sheet(cells);
  return cells
    .filter((x) => x.content.startsWith('='))
    .map((x) => `${x.ref}\t${showValue(sheet.valueOf(x.c, x.r))}\n`)
    .join('');
}

for (const id of readdirSync(IN, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort()) {
  mkdirSync(join(OUT, id), { recursive: true });
  writeFileSync(join(OUT, id, 'values.txt'), answerWorkbook(readFileSync(join(IN, id, 'workbook.txt'), 'utf8')));
}
