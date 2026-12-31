// Shared code for the grammar tests: build the vendored parser with the
// tree-sitter CLI, parse a batch of files, and turn the CLI's S-expression
// output into a small tree that the checks can walk.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const HERE = fileURLToPath(new URL('.', import.meta.url))
export const SERVER = join(HERE, '../..')
export const GRAMMAR = join(SERVER, 'vendor/tree-sitter-groovy')
export const TOOLS = join(SERVER, '../tools')
const LIB = join(TOOLS, '.build/groovy.so')

export function treeSitter(args) {
  const r = Bun.spawnSync(['bun', 'run', `--cwd=${TOOLS}`, 'tree-sitter', ...args], { stdout: 'pipe', stderr: 'pipe' })
  return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() }
}

/** Compiles src/parser.c (and scanner.c) if the library is older than them. */
export function build() {
  const sources = ['parser.c', 'scanner.c'].map((f) => join(GRAMMAR, 'src', f)).filter(existsSync)
  const newest = Math.max(...sources.map((f) => statSync(f).mtimeMs))
  if (existsSync(LIB) && statSync(LIB).mtimeMs > newest) return
  mkdirSync(join(TOOLS, '.build'), { recursive: true })
  const r = treeSitter(['build', '-o', LIB, GRAMMAR])
  if (r.code !== 0) throw new Error(`tree-sitter build failed:\n${r.out}${r.err}`)
}

// ---------------------------------------------------------------- tree model

export class Node {
  constructor(type, start, end, missing) {
    Object.assign(this, { type, start, end, missing, field: null, children: [] })
  }
  *walk() {
    yield this
    for (const c of this.children) yield* c.walk()
  }
  child(field) {
    return this.children.find((c) => c.field === field)
  }
  fields(field) {
    return this.children.filter((c) => c.field === field)
  }
  ofType(type) {
    return this.children.filter((c) => c.type === type)
  }
}

/**
 * The CLI prints one tree per file and, only for files with errors, a summary
 * line "path<TAB>Parse: ... (MISSING "x" [r, c] - [r, c])" after the tree. That
 * line matters: a missing anonymous token is not printed inside the tree.
 */
function parseOutput(text) {
  const roots = []
  let tree = []
  const flush = () => { roots.push(...parseSexps(tree.join('\n'))); tree = [] }
  for (const line of text.split('\n')) {
    const summary = /^\/.*\tParse:.*?\((ERROR|MISSING|UNEXPECTED)\b(.*?)\[(\d+), (\d+)\] - \[(\d+), (\d+)\]\)\s*$/.exec(line)
    if (!summary) { tree.push(line); continue }
    flush()
    const root = roots.at(-1)
    if ([...root.walk()].some((n) => n.missing || n.type === 'ERROR' || n.type === 'UNEXPECTED')) continue
    const [, kind, what, r1, c1, r2, c2] = summary
    root.children.push(new Node(what.trim() || kind, { row: +r1, col: +c1 }, { row: +r2, col: +c2 }, true))
  }
  flush()
  return roots
}

function parseSexps(src) {
  let i = 0
  const skip = () => { while (i < src.length && (src[i] === ' ' || src[i] === '\n')) i++ }
  const re = (r) => { r.lastIndex = i; const m = r.exec(src); if (m) i = r.lastIndex; return m }
  const quoted = () => re(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/y)?.[0]
  function node() {
    if (src[i] !== '(') throw new Error(`bad tree output at ${i}: ${src.slice(i, i + 80)}`)
    i++
    let type = re(/[A-Za-z_][A-Za-z_0-9]*/y)?.[0]
    let missing = false
    if (type === 'MISSING') {
      skip()
      type = quoted() ?? re(/[A-Za-z_0-9]+/y)[0]
      missing = true
    } else if (type === 'UNEXPECTED') {
      skip()
      quoted()
    }
    skip()
    const m = re(/\[(\d+), (\d+)\] - \[(\d+), (\d+)\]/y)
    const n = new Node(type, { row: +m[1], col: +m[2] }, { row: +m[3], col: +m[4] }, missing)
    for (;;) {
      skip()
      if (src[i] === ')') { i++; return n }
      const f = re(/([A-Za-z_]+): /y)?.[1] ?? null
      const c = node()
      c.field = f
      n.children.push(c)
    }
  }
  const roots = []
  for (skip(); i < src.length; skip()) roots.push(node())
  return roots
}

/** Source text of a node (columns in the CLI output are byte offsets). */
function attachText(root, buf) {
  const lines = [0]
  for (let k = 0; k < buf.length; k++) if (buf[k] === 10) lines.push(k + 1)
  for (const n of root.walk()) {
    n.from = lines[n.start.row] + n.start.col
    n.to = lines[n.end.row] + n.end.col
    n.text = buf.subarray(n.from, n.to).toString()
  }
}

// --lib FILE parses with an already built library instead (to compare grammars).
const libArg = process.argv.indexOf('--lib')
const OTHER_LIB = libArg < 0 ? null : process.argv.splice(libArg, 2)[1]

/** Parses the files; returns one root per path, in order. */
export function parseFiles(paths) {
  if (!OTHER_LIB) build()
  const dir = mkdtempSync(join(tmpdir(), 'groovy-grammar-list-'))
  try {
    const out = []
    for (let k = 0; k < paths.length; k += 400) {
      const batch = paths.slice(k, k + 400)
      const list = join(dir, `paths-${k}.txt`)
      writeFileSync(list, batch.join('\n') + '\n')
      const r = treeSitter(['parse', '-l', OTHER_LIB ?? LIB, '--lang-name', 'groovy', '--paths', list])
      const roots = parseOutput(r.out)
      if (roots.length !== batch.length) throw new Error(`expected ${batch.length} trees, got ${roots.length}\n${r.err}`)
      roots.forEach((root, j) => attachText(root, readFileSync(batch[j])))
      out.push(...roots)
    }
    return out
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Parses source strings. */
export function parseCodes(codes) {
  const dir = mkdtempSync(join(tmpdir(), 'groovy-grammar-src-'))
  try {
    const paths = codes.map((code, k) => {
      const p = join(dir, `s${String(k).padStart(5, '0')}.groovy`)
      writeFileSync(p, code)
      return p
    })
    return parseFiles(paths)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- queries

export const problems = (root) => [...root.walk()].filter((n) => n.missing || n.type === 'ERROR' || n.type === 'UNEXPECTED')

const DEFS = ['function_definition', 'function_declaration', 'constructor_definition', 'class_definition']

/** Names of definitions anywhere in the tree, including below ERROR nodes. */
export const definedNames = (root) =>
  [...root.walk()].filter((n) => DEFS.includes(n.type)).map((n) => (n.child('name') ?? n.child('function'))?.text)

const lines = (n) => `${n.start.row + 1}-${n.end.row + 1}`
const flat = (s) => s.replace(/\s+/g, ' ')

function parameters(list) {
  return list.ofType('parameter').map((p) => {
    const type = p.child('type')?.text ?? (/^(?:final\s+)?def\b/.test(p.text) ? 'def' : null)
    const value = p.child('value')
    return [type && flat(type), p.child('name')?.text].filter(Boolean).join(' ') + (value ? `=${flat(value.text)}` : '')
  }).join(', ')
}

/** What a language server would index: one line per definition. */
export function outline(node, depth = 0, out = [], inClass = false) {
  const pad = '  '.repeat(depth)
  for (const n of node.children) {
    switch (n.type) {
      case 'function_definition':
      case 'function_declaration':
      case 'constructor_definition': {
        const kind = { function_definition: 'fn', function_declaration: 'decl', constructor_definition: 'ctor' }[n.type]
        const type = n.child('type')?.text
        const head = [kind, type ?? (kind === 'ctor' ? null : 'def'), n.child('function')?.text].filter(Boolean).join(' ')
        out.push(`${pad}${head}(${parameters(n.child('parameters'))}) ${lines(n)}`)
        break
      }
      case 'class_definition': {
        const kw = /(?:^|\s)(@interface|interface|class|enum|trait)\s/.exec(n.text)?.[1]
        const sup = n.fields('superclass').map((c) => c.text)
        const impl = n.fields('interfaces').map((c) => c.text)
        out.push(`${pad}${kw} ${n.child('name')?.text}${sup.length ? ` extends ${sup.join(', ')}` : ''}${impl.length ? ` implements ${impl.join(', ')}` : ''} ${lines(n)}`)
        outline(n.child('body'), depth + 1, out, true)
        break
      }
      case 'enum_constant':
        out.push(`${pad}const ${n.child('name')?.text}`)
        break
      case 'declaration': {
        if (!inClass) break
        const names = n.fields('name').map((c) => c.text)
        if (names.length) out.push(`${pad}field ${flat(n.child('type')?.text ?? 'def')} ${names.join(', ')}`)
        break
      }
      case 'ERROR':
      case 'pipeline':
        if (n.type === 'pipeline') out.push(`${pad}pipeline ${lines(n)}`)
        else outline(n, depth, out, inClass)
        break
    }
  }
  return out
}

const LEAVES = new Set(['identifier', 'number_literal', 'boolean_literal', 'string', 'builtintype', 'access_modifier', 'modifier', 'null', 'quoted_identifier', 'qualified_name'])

/** Compact one-line form: leaves are printed as their source text. */
export function shape(n) {
  if (LEAVES.has(n.type)) return flat(n.text)
  if (n.type === 'comment' || n.type === 'groovy_doc') return ''
  const kids = n.children.map((c) => {
    const s = shape(c)
    return s && (c.field ? `${c.field}:${s}` : s)
  }).filter(Boolean)
  return `${n.missing ? 'MISSING ' : ''}${n.type}(${kids.join(' ')})`
}

// ---------------------------------------------------------------- samples

/** Splits a `=== name` file into [{name, code}]. */
export function readSamples(file) {
  const out = []
  for (const line of readFileSync(join(HERE, 'samples', file), 'utf8').split('\n')) {
    if (line.startsWith('=== ')) out.push({ name: line.slice(4), lines: [] })
    else if (out.length) out.at(-1).lines.push(line)
  }
  return out.map(({ name, lines }) => ({ name, code: lines.join('\n').replace(/\n*$/, '\n') }))
}

/** One construct per line, ⏎ standing for a newline. */
export const readLines = (file) =>
  readFileSync(join(HERE, 'samples', file), 'utf8').split('\n').filter(Boolean)
    .map((l) => ({ name: l, code: l.replaceAll('⏎', '\n') + '\n' }))

/** .groovy files and Jenkinsfiles under dir, sorted. */
export function groovyFiles(dir) {
  const out = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git' || e.name === 'node_modules') continue
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...groovyFiles(p))
    else if (e.isFile() && (/\.(groovy|jenkinsfile|gvy)$/i.test(e.name) || /^Jenkinsfile/.test(e.name))) out.push(p)
  }
  return out.sort()
}
