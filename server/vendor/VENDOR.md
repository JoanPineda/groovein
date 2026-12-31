# Código de terceros

Las dos carpetas van en git como archivos normales del proyecto, para que compile sin descargar
nada. De la gramática se dejó fuera `treesexpy/`, que traía un binario compilado y no se usa.

| Carpeta | Origen | Versión | Licencia |
| --- | --- | --- | --- |
| `tree-sitter/` | https://github.com/tree-sitter/tree-sitter | v0.27.3 (`a1e07467b9bcfffe154936c496450ef0f7c0e80a`) | MIT |
| `tree-sitter-groovy/` | https://github.com/murtaza64/tree-sitter-groovy | `2a6ddd558b6aa39c5b77d8db9fe9baf817486b2c`, con cambios | MIT |

De `tree-sitter/` en git solo están `lib/include/`, `lib/src/` y la licencia: es lo que se compila.

## Cambios a la gramática

`groovein-grammar.patch` muestra lo cambiado en `grammar.js` y en las pruebas de `test/corpus/`
respecto al origen. Además hay tres archivos de pruebas nuevos, `test/corpus/jenkins_*.test`.

`src/parser.c`, `src/grammar.json`, `src/node-types.json` y `src/tree_sitter/` se generan a partir
de `grammar.js`; no se editan a mano.

## Regenerar el analizador

Tras tocar `grammar.js`, desde `server/` (necesita [Bun](https://bun.sh)):

```bash
(cd ../tools && bun install)
bun run --cwd=../tools tree-sitter generate --js-runtime native \
  --output ../server/vendor/tree-sitter-groovy/src \
  ../server/vendor/tree-sitter-groovy/grammar.js
bun tests/grammar/run.mjs -v
```
