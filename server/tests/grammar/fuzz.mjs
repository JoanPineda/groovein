// Recovery stress test (report only, not part of the gate):
//   bun tests/grammar/fuzz.mjs [-v] [--lib FILE]
// Types a half-written fragment after every line of some healthy files and
// counts the cases where a definition is no longer where the server looks for
// it: the top level, class bodies and ERROR nodes, but not function bodies.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SERVER, groovyFiles, parseCodes, readSamples } from './lib.mjs'

const verbose = process.argv.includes('-v')
const FRAGMENTS = [
  'utils.', 'def x = utils.', 'x = utils.', 'utils.dep', 'utils.deploy(', 'utils.deploy(name: ',
  'def y =', 'if (a.', 'sh script:', 'def z = sh ', 'new ', 'x = [a:', 'List<', 'env.', 'echo ',
  'for (String s', 'a.each {', 'if (x) {', "sh '", 'echo "${',
]
// these open something that the rest of the file can close or be swallowed by
const OPENERS = new Set(['a.each {', 'if (x) {', "sh '", 'echo "${'])

const sources = [
  ...readSamples('large.txt'),
  ...readSamples('valid.txt').filter((s) => /^(D17|D18|C05|C06|C10|C13|C16|C17|V04|V13) /.test(s.name)),
  ...groovyFiles(join(SERVER, 'tests/acme')).filter((f) => !f.includes('/broken/'))
    .map((f) => ({ name: f.split('/acme/')[1], code: readFileSync(f, 'utf8') })),
]

const DEFS = new Set(['function_definition', 'function_declaration', 'constructor_definition', 'class_definition'])
function reachable(node, prefix = '', out = []) {
  for (const n of node.children) {
    if (DEFS.has(n.type)) {
      const name = prefix + (n.child('name') ?? n.child('function'))?.text
      out.push(name)
      if (n.type === 'class_definition' && n.child('body')) reachable(n.child('body'), `${name}.`, out)
    } else if (n.type === 'ERROR') {
      reachable(n, prefix, out)
    }
  }
  return out
}

const baseRoots = parseCodes(sources.map((s) => s.code))
const base = baseRoots.map((r) => reachable(r))
// definitions whose lines contain the place being typed at
const enclosing = (k, row) => new Set([...baseRoots[k].walk()]
  .filter((n) => DEFS.has(n.type) && n.start.row <= row && n.end.row > row)
  .map((n) => (n.child('name') ?? n.child('function'))?.text))
const cases = []
sources.forEach((s, k) => {
  if (!base[k].length) return
  const lines = s.code.replace(/\n$/, '').split('\n')
  lines.forEach((line, i) => {
    // only between statements inside a body
    const indent = /^\s*/.exec(lines[i + 1] ?? '')[0]
    if (!indent || /(\.|\(|,|\[|^\s*\*|\/\*\*)\s*$/.test(line) || /^\s*(\.|\*|case|default)/.test(lines[i + 1] ?? '')) return
    for (const fragment of FRAGMENTS) {
      cases.push({ k, i, fragment, code: [...lines.slice(0, i + 1), indent + fragment, ...lines.slice(i + 1)].join('\n') + '\n' })
    }
  })
})

const roots = parseCodes(cases.map((c) => c.code))
const stats = new Map(FRAGMENTS.map((f) => [f, { total: 0, lost: 0, others: 0, gone: 0, example: null }]))
cases.forEach((c, j) => {
  const found = new Set(reachable(roots[j]))
  const missing = base[c.k].filter((n) => !found.has(n))
  const around = enclosing(c.k, c.i + 1)
  const others = missing.filter((n) => !around.has(n.split('.').at(-1)))
  // "gone": not even listed under another parent (a method that drifted out of
  // its class is still found)
  const names = new Set([...found].map((n) => n.split('.').at(-1)))
  const gone = others.filter((n) => !names.has(n.split('.').at(-1)))
  const s = stats.get(c.fragment)
  s.total++
  if (missing.length) s.lost++
  if (others.length) s.others++
  if (gone.length) {
    s.gone++
    s.example ??= `${sources[c.k].name.slice(0, 40)} after line ${c.i + 1}: ${gone.join(', ')}`
  }
})

const sum = (keep, key) => [...stats].filter(([f]) => keep(f)).reduce((a, [, s]) => [a[0] + s.total - s[key], a[1] + s.total], [0, 0])
console.log(`${'fragment'.padEnd(24)} all kept   others kept   others found somewhere`)
for (const [f, s] of stats) {
  const col = (key) => `${s.total - s[key]}/${s.total}`
  console.log(`${JSON.stringify(f).padEnd(24)} ${col('lost').padEnd(10)} ${col('others').padEnd(13)} ${col('gone')}${verbose && s.example ? `   e.g. ${s.example}` : ''}`)
}
for (const [label, keep] of [['balanced fragments', (f) => !OPENERS.has(f)], ['openers ({ and quotes)', (f) => OPENERS.has(f)]]) {
  const pct = (key) => { const [a, b] = sum(keep, key); return `${a}/${b} (${((100 * a) / b).toFixed(1)}%)` }
  console.log(`${label}: all kept ${pct('lost')}, others kept ${pct('others')}, others found somewhere ${pct('gone')}`)
}
