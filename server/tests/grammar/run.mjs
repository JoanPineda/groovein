// Grammar gate.
//   bun server/tests/grammar/run.mjs [-v] [-q]
// 0. the grammar's own test/corpus (tree-sitter test)
// 1. error counts for every sample set and for the example library tests/acme
// 2. recovery of definitions in half-written files
// 3. structure: function names, parameters, ranges and tree shapes
// Exits with 1 when anything fails.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { GRAMMAR, SERVER, definedNames, groovyFiles, outline, parseCodes, parseFiles, problems, readLines, readSamples, shape, treeSitter } from './lib.mjs'
import { OUTLINES, SHAPES, ACME } from './expect.mjs'

const verbose = process.argv.includes('-v')
const quiet = process.argv.includes('-q')
// --state FILE: report what passed last time and fails now, then update FILE.
const stateArg = process.argv.indexOf('--state')
const stateFile = stateArg < 0 ? null : process.argv[stateArg + 1]
const passing = []
let failures = 0
const fail = (msg) => { failures++; console.log(msg) }

function report(label, names, roots) {
  const bad = []
  roots.forEach((root, k) => {
    const p = problems(root)
    if (p.length) bad.push({ name: names[k], p })
    else passing.push(`${label} ${names[k]}`)
  })
  console.log(`${label.padEnd(8)} ${names.length - bad.length}/${names.length} without errors`)
  for (const { name, p } of bad) {
    if (quiet) { failures++; continue }
    fail(`  FAIL ${name.slice(0, 90)}  (${p.length})`)
    if (verbose) for (const n of p.slice(0, 3)) console.log(`         L${n.start.row + 1} ${n.missing ? 'MISSING ' : ''}${n.type} ${JSON.stringify(n.text.slice(0, 50))}`)
  }
}

// ---- grammar corpus tests
const tests = treeSitter(['test', '-p', GRAMMAR, '--overview-only'])
const testOutput = tests.out.replace(/\x1b\[[0-9;]*m/g, '')
console.log(testOutput.split('\n').find((l) => l.startsWith('Total parses'))?.split('; average')[0] ?? tests.err)
if (tests.code !== 0) {
  for (const l of testOutput.split('\n').filter((l) => l.includes('✗'))) console.log(l)
  fail('  FAIL tree-sitter test')
}

// ---- valid sources
const sets = { valid: readSamples('valid.txt'), large: readSamples('large.txt'), lines: readLines('iso.txt'), extra: readSamples('extra.txt') }
const all = Object.values(sets).flat()
const roots = parseCodes(all.map((s) => s.code))
const byName = new Map()
let at = 0
for (const [label, samples] of Object.entries(sets)) {
  const mine = roots.slice(at, at + samples.length)
  samples.forEach((s, k) => byName.set(s.name.split(' ')[0], { code: s.code, root: mine[k] }))
  report(label, samples.map((s) => s.name), mine)
  at += samples.length
}

// ---- example library
const acmeDir = join(SERVER, 'tests/acme')
const acmeFiles = groovyFiles(acmeDir)
const acmeRoots = parseFiles(acmeFiles)
const acme = new Map(acmeFiles.map((f, k) => [relative(acmeDir, f), acmeRoots[k]]))
const healthy = [...acme].filter(([f]) => !f.startsWith('broken/'))
report('acme', healthy.map(([f]) => f), healthy.map(([, r]) => r))

// ---- half-written files
const broken = readSamples('broken.txt').map((s) => ({ ...s, code: s.code.replace('<CUR>', '') }))
const brokenRoots = parseCodes(broken.map((s) => s.code))
const declared = (code) => [...code.matchAll(/(?:def|String|void|class)\s+(\w+)\s*(?=[({])/g)].map((m) => m[1])
const lost = broken.flatMap((s, k) => {
  const found = definedNames(brokenRoots[k])
  const missing = declared(s.code).filter((n) => !found.includes(n))
  return missing.length ? [`${s.name}: ${missing.join(', ')}`] : []
})
console.log(`broken   ${broken.length - lost.length}/${broken.length} keep every definition`)
// B10: an unclosed triple string swallows the rest of the file.
// B24: an unclosed "(" of a parameter list takes the next signature as its own.
const KNOWN_LOST = ['B10', 'B24']
for (const l of lost) {
  if (KNOWN_LOST.includes(l.split(' ')[0])) console.log(`  known ${l}`)
  else fail(`  FAIL lost ${l}`)
}

// ---- structure
function check(label, actual, expected) {
  if (actual === expected) return 1
  fail(`  FAIL ${label}\n    expected: ${expected.replaceAll('\n', '\n              ')}\n    actual:   ${actual.replaceAll('\n', '\n              ')}`)
  return 0
}

let ok = 0
for (const [id, expected] of Object.entries(OUTLINES)) ok += check(`outline ${id}`, outline(byName.get(id).root).join('\n'), expected.join('\n'))
console.log(`outline  ${ok}/${Object.keys(OUTLINES).length}`)

const shapeRoots = parseCodes(SHAPES.map(([code]) => code.replaceAll('⏎', '\n') + '\n'))
ok = 0
SHAPES.forEach(([code, expected], k) => {
  const actual = shapeRoots[k].children.map(shape).filter(Boolean).join(' ; ')
  ok += check(`shape ${JSON.stringify(code)}`, problems(shapeRoots[k]).length ? `has errors: ${actual}` : actual, expected)
})
console.log(`shape    ${ok}/${SHAPES.length}`)

ok = 0
for (const [file, expected] of Object.entries(ACME)) {
  const root = acme.get(file)
  ok += check(`acme ${file}`, root ? outline(root).join('\n') : 'file not found', expected.join('\n'))
}
console.log(`acme     ${ok}/${Object.keys(ACME).length} outlines`)

if (stateFile) {
  const now = new Set(passing)
  const before = existsSync(stateFile) ? readFileSync(stateFile, 'utf8').split('\n').filter(Boolean) : []
  const gone = before.filter((n) => !now.has(n))
  console.log(gone.length ? `REGRESSIONS:\n  ${gone.join('\n  ')}` : 'no regressions')
  const added = passing.filter((n) => !before.includes(n))
  if (added.length) console.log(`newly passing (${added.length}):\n  ${added.map((n) => n.slice(0, 80)).join('\n  ')}`)
  writeFileSync(stateFile, passing.join('\n') + '\n')
}

console.log(failures ? `\n${failures} failure(s)` : '\nall passed')
process.exit(failures ? 1 : 0)
