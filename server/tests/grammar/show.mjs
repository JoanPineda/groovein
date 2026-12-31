// Debug helper: print what the vendored grammar makes of some code.
//   bun tests/grammar/show.mjs 'def a() {⏎ x.⏎}' ...     (⏎ stands for a newline)
//   bun tests/grammar/show.mjs --file path/to/File.groovy ...
// For each input: errors, the outline a language server would index, and the
// compact tree shape.
import { resolve } from 'node:path'
import { outline, parseCodes, parseFiles, problems, shape } from './lib.mjs'

const args = process.argv.slice(2)
const fromFiles = args[0] === '--file' && args.shift()
// the CLI runs in another directory, so paths must be absolute
const roots = fromFiles ? parseFiles(args.map((a) => resolve(a))) : parseCodes(args.map((a) => a.replaceAll('⏎', '\n') + '\n'))

roots.forEach((root, k) => {
  console.log(`--- ${args[k]}`)
  for (const p of problems(root).slice(0, 5)) {
    console.log(`  L${p.start.row + 1} ${p.missing ? 'MISSING ' : ''}${p.type} ${JSON.stringify(p.text.slice(0, 60))}`)
  }
  const out = outline(root)
  if (out.length) console.log(out.map((l) => `  | ${l}`).join('\n'))
  if (!fromFiles) console.log(`  ${root.children.map(shape).filter(Boolean).join(' ; ')}`)
})
