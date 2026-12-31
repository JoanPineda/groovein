# groovein

Servidor de lenguaje (LSP) de Groovy para Jenkins, escrito en [Blood](https://github.com/anomalyco/blood).
Un solo binario que habla por la entrada y la salida estándar. No usa Java ni se conecta a Jenkins.

Lo entiende todo a partir de los archivos: `vars/`, `src/`, `Jenkinsfile` declarativo y pipeline con
script.

## Qué hace

| Función | Qué cubre |
| --- | --- |
| Errores | Cadenas y comentarios sin cerrar; `( [ {` sin cerrar o de más |
| Completar | `nombre.` de `vars/`, `nombre()` si tiene `call()`, claves de `call(Map args)` y de bloques `x { clave = ... }` |
| Pasos | `sh`, `echo`, `stage`, `node`, `dir`, `withEnv`, `withCredentials`, `timeout`, `retry`, `readJSON`, `podTemplate`; secciones declarativas; `env.`, `params.`, `currentBuild.` |
| Definición, ayuda y firma | `vars/` y las clases de `src/`; `vars/nombre.txt` se muestra como ayuda |
| Referencias | Solo los usos que llevan a la misma declaración |
| Renombrar | Funciones, archivos de `vars/`, clases con su archivo e `import`, campos, métodos, variables locales y parámetros |

## Instalar

Hace falta Linux, Clang 16 o más nuevo y Blood 0.0.28. En Ubuntu, `bash instalar.sh` instala lo
que falte (con `apt-get` y el instalador de Blood), compila y corre las pruebas. A mano:

```bash
cd server
mkdir -p build
blood build -o build/groovein
mkdir -p ~/.local/bin                              # o cualquier otra carpeta de tu PATH
install -m755 build/groovein ~/.local/bin/
```

Blood se instala con `tools/install/install.sh --version 0.0.28` de su repositorio; para que
`instalar.sh` lo encuentre, indica su ruta en `BLOOD_INSTALADOR`.

El binario se compiló y probó en Ubuntu 24.04 x86_64. En otra máquina, compílalo allí o cópialo
si su biblioteca de C es igual de nueva.

### Neovim

```bash
mkdir -p ~/.config/nvim/plugin
cp editors/nvim/groovein.lua ~/.config/nvim/plugin/
```

Reconoce `Jenkinsfile`, `Jenkinsfile.*`, `*.jenkinsfile` y `*.groovy`, y toma como raíz la carpeta
que contiene `vars/`. Los atajos son los de LSP que ya tengas configurados
(`vim.lsp.buf.definition`, `references`, `rename`, `hover`; completar con `<C-x><C-o>` o tu plugin).

Si editas pipelines de un repositorio que no trae la librería:

```lua
vim.g.groovein_libraries = { '~/ruta/a/mi-libreria' }  -- la carpeta que contiene vars/
```

### Otros editores

Cualquier cliente LSP: el comando es `groovein`, sin argumentos. Las librerías se buscan en las
carpetas abiertas, en las que están por encima del archivo abierto y en
`initializationOptions.libraryPaths`. Solo se probó con Neovim 0.9.5.

### Desde la terminal

```bash
groovein check Jenkinsfile vars/*.groovy    # archivo:línea:columna: mensaje; sale con 1 si hay alguno
```

## Renombrar

- Cambia la librería y los pipelines **de las carpetas que conoce**. Los de otros repositorios no.
- En Neovim los demás archivos quedan modificados sin guardar: revisa y usa `:wa`.
- Para renombrar un `vars/` entero, pon el cursor en cualquier uso o en su `def call`.
- Los pasos de Jenkins no se renombran.

**Ante la duda se niega y dice dónde está la duda.** Prefiere no cambiar nada a dejar código roto:

- Hay un `.nombre` y no sabe qué es lo de antes (`x.bump()` sin el tipo de `x`).
- El nombre nuevo ya es una variable, una función o un paso que se usa ahí.
- Un miembro se hereda, lleva `@Override`, Groovy lo llama solo (`toString`) o está unido a una
  propiedad (`getTitle()` y `.title`), o se usa como clave en `new Clase(clave: …)`.
- Dos librerías abiertas declaran el mismo `vars/` o la misma clase.
- Un archivo que menciona el nombre tiene errores de sintaxis, no se puede leer o no es UTF-8, o
  cambió en disco.
- No puede abrir alguna carpeta o hay demasiados archivos para revisarlos todos.
- Habría que renombrar un archivo y el editor no sabe hacerlo.

**Si la librería tiene pruebas de JenkinsPipelineUnit** que llaman a los pasos a través de un objeto
(`stepRule.step.miPaso()`), renombrar ese `vars` se niega: esas líneas quedarían rotas y no puede
saber que `step` es el script. En la librería de SAP eso pasa con 85 de 192 `vars`; en las otras
dos librerías probadas se pudieron renombrar todos (21 de 21).

## Límites

- **Errores de sintaxis:** solo lo de la tabla. Una coma que falta o una expresión a medias no se
  marcan: la gramática de Groovy todavía rechaza código válido (66 de 753 archivos de tres librerías
  públicas), y marcarlo llenaría de rojo código que sí funciona.
- **A medio escribir:** el servidor no se cae, pero una cadena `"""` sin cerrar oculta lo que sigue
  y una llave sin cerrar puede hacer que se pierdan definiciones de ese archivo hasta cerrarla.
- **Gramática:** todavía no lee `[*: a, b: 1]`, `"${a}"()` ni `synchronized`.
- Las librerías de `@Library` no se descargan: tienen que estar en disco.
- Al buscar referencias y renombrar no sigue enlaces simbólicos a carpetas, salvo `vars/` y `src/`.
- No conoce los pasos de otros plugins (no los marca como error).
- No revisa tipos ni conoce los métodos propios de Groovy, ni los miembros heredados.
- No resuelve `library('x').com.acme.Foo.new()`, nombres dinámicos ni `@Grab`.
- Sin Gradle, formato ni coloreado.

## Desarrollo

Todo desde `server/`:

```bash
blood build -o build/groovein   # las pruebas del binario y de Neovim usan este archivo
blood test
bun tests/grammar/run.mjs -v     # pruebas de la gramática (usa ../tools)
```

- `tests/acme/` es la librería de ejemplo inventada; `tests/acme/ESPERADO.md` dice qué debe
  responder el servidor.
- `GROOVEIN_CORPUS=/carpeta blood test -k "código ajeno" --show-output --timeout='groovein.código ajeno: ninguna pregunta truena=300'`
  revisa librerías de terceros (solo las lee): que no haya marcas falsas, que ninguna petición
  truene y cuánto tarda. Con las tres probadas, en promedio de 2 a 6 ms por petición; la peor,
  menos de 200 ms, en la de 424 archivos.
- `hazard_tests.blood` junta los casos en los que renombrar podría romper código.
- `vendor/` trae copias de tree-sitter y de la gramática de Groovy. La gramática lleva cambios
  propios: origen, versión y cómo regenerarla en `server/vendor/VENDOR.md`.
- Los mensajes LSP usan un transporte propio y `std.json`.
