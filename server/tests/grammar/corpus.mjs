// Share of .groovy files / Jenkinsfiles that parse without errors.
//   bun corpus.mjs [--list] [--save FILE] [--compare FILE] DIR...
// The directories are only read and parsed; nothing in them is executed.
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, relative } from 'node:path'
import { groovyFiles, parseFiles, problems } from './lib.mjs'

const args = process.argv.slice(2)
const option = (name) => { const k = args.indexOf(name); return k < 0 ? null : args.splice(k, 2)[1] }
const save = option('--save')
const compare = option('--compare')
const list = args.includes('--list') && args.splice(args.indexOf('--list'), 1)

const clean = []
let all = 0
let bytes = 0
for (const dir of args) {
  const files = groovyFiles(dir)
  const roots = parseFiles(files)
  let ok = 0
  roots.forEach((root, k) => {
    const bad = problems(root)
    bytes += root.to - root.from
    if (!bad.length) { ok++; clean.push(files[k]) }
    else if (list) {
      const first = bad[0]
      const text = readFileSync(files[k], 'utf8').split('\n')[first.start.row] ?? ''
      console.log(`${relative(dir, files[k])}:${first.start.row + 1} n=${bad.length} ${text.trim().slice(0, 90)}`)
    }
  })
  all += files.length
  console.log(`${basename(dir).padEnd(36)} ${ok}/${files.length} clean (${((100 * ok) / files.length).toFixed(1)}%)`)
}
console.log(`total ${clean.length}/${all} clean (${((100 * clean.length) / all).toFixed(1)}%), ${(bytes / 1024).toFixed(0)} KB`)
if (compare) {
  const now = new Set(clean)
  const lost = readFileSync(compare, 'utf8').split('\n').filter((f) => f && !now.has(f))
  console.log(lost.length ? `REGRESSIONS (${lost.length}):\n  ${lost.join('\n  ')}` : 'no regressions')
}
if (save) writeFileSync(save, clean.join('\n') + '\n')
