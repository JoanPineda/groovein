# groovein

Servidor de lenguaje (LSP) de Groovy para **Jenkins**: autocompletado, navegación, referencias y
renombrado en pipelines y librerías compartidas.

En una librería compartida, cada `vars/nombre.groovy` se usa desde los pipelines como `nombre()` o
`nombre.funcion()`, una convención que los editores no suelen entender. groovein la resuelve leyendo
solo los archivos: no necesita Java ni se conecta a Jenkins.

> **Estado:** versión 0.1.0. Está escrito en [Blood](https://github.com/anomalyco/blood), un lenguaje
> en fase pre-alpha, y se ha probado en Ubuntu 24.04 x86_64 con Neovim 0.9.5.

**Contenido:** [Características](#características) · [Requisitos](#requisitos) ·
[Instalación](#instalación) · [Editor](#configurar-el-editor) · [Renombrar](#renombrar) ·
[Límites](#límites) · [Desarrollo](#desarrollo) · [Licencia](#licencia)

## Características

| Función | Qué cubre |
| --- | --- |
| Diagnósticos | Cadenas y comentarios sin cerrar; `( [ {` sin cerrar o sobrantes |
| Autocompletado | Funciones de `vars/`, claves de `call(Map args)` y de bloques `nombre { clave = ... }`, pasos de Jenkins |
| Definición, ayuda y firma | `vars/` y clases de `src/`; `vars/nombre.txt` se muestra como ayuda |
| Referencias | Solo los usos que llevan a la misma declaración |
| Renombrar | Funciones, archivos de `vars/`, clases (con su archivo e `import`), campos, métodos, variables locales y parámetros |

Funciona con `Jenkinsfile` declarativo, pipelines con script y librerías compartidas (`vars/` y
`src/`). Conoce los pasos `sh`, `echo`, `stage`, `node`, `dir`, `withEnv`, `withCredentials`,
`timeout`, `retry`, `readJSON`, `podTemplate`, `container` y `script`, las secciones declarativas y
`env.`, `params.` y `currentBuild.`.

## Requisitos

| Requisito | Versión | Nota |
| --- | --- | --- |
| Linux | x86_64 | Blood también admite arm64 y macOS, pero groovein no se ha probado ahí |
| Clang | 16 o superior | En Ubuntu 24.04 basta el paquete `clang` |
| Blood | 0.0.28 | Se instala en el paso 2 |
| `git` y `curl` | | Para descargar |

## Instalación

Ejecuta los pasos en orden y en la misma terminal. Sirven igual para una persona que para un agente:
cada uno indica cómo comprobarlo y ninguno hace preguntas (salvo la contraseña de `sudo`).

### 1. Dependencias (Ubuntu o Debian)

```bash
sudo apt-get update
sudo apt-get install -y git curl clang
clang --version        # debe ser 16 o superior
```

### 2. Blood

```bash
curl -fsSL https://blood-lang.org/install.sh | sh -s -- --version 0.0.28
export PATH="$HOME/.blood/bin:$PATH"
blood --version        # debe empezar con: blood 0.0.28
```

Para que `blood` siga disponible en otras terminales, añade la línea `export` a tu `~/.bashrc`.
Si ya usas Blood, omite este paso: el proyecto fija la versión 0.0.28 y Blood la descarga al compilar.

### 3. Descargar y compilar

```bash
git clone https://github.com/JoanPineda/groovein.git
cd groovein/server
mkdir -p build
blood build -o build/groovein
```

Termina con `ok: built groovein.main -> build/groovein`. El código de tree-sitter y la gramática de
Groovy vienen incluidos en el repositorio.

### 4. Instalar el binario

```bash
mkdir -p ~/.local/bin
install -m755 build/groovein ~/.local/bin/
export PATH="$HOME/.local/bin:$PATH"
cd ..
```

### 5. Comprobar

```bash
printf 'pipeline {\n  agent any\n' > /tmp/prueba.jenkinsfile
groovein check /tmp/prueba.jenkinsfile
echo "salida: $?"
```

Debe mostrar una línea que termina en `'{' sin cerrar` y después `salida: 1`.

> Sin argumentos, `groovein` es el servidor LSP y se queda esperando mensajes por la entrada
> estándar. Para comprobar la instalación usa `groovein check`.

### Actualizar y desinstalar

```bash
# Actualizar, desde la carpeta del repositorio
git pull
cd server && blood build -o build/groovein && install -m755 build/groovein ~/.local/bin/

# Desinstalar
rm ~/.local/bin/groovein ~/.config/nvim/plugin/groovein.lua
```

## Configurar el editor

### Neovim 0.9 o superior

Desde la carpeta del repositorio:

```bash
mkdir -p ~/.config/nvim/plugin
cp editors/nvim/groovein.lua ~/.config/nvim/plugin/
```

Para probarlo, abre el ejemplo incluido: `nvim server/tests/acme/Jenkinsfile`.

Se activa en `Jenkinsfile`, `Jenkinsfile.*`, `*.jenkinsfile` y `*.groovy`, y toma como raíz la
carpeta que contiene `vars/`.

| Acción | Cómo |
| --- | --- |
| Completar | `<C-x><C-o>` en modo inserción, o tu plugin de autocompletado |
| Ir a la definición | `:lua vim.lsp.buf.definition()` |
| Buscar referencias | `:lua vim.lsp.buf.references()` |
| Ver la ayuda | `:lua vim.lsp.buf.hover()` |
| Renombrar | `:lua vim.lsp.buf.rename()` |

Opciones, en tu `init.lua`:

```lua
-- Si el binario no está en tu PATH
vim.g.groovein_cmd = { '/ruta/a/groovein' }
-- Librerías que están fuera del repositorio que editas (la carpeta que contiene vars/)
vim.g.groovein_libraries = { '~/ruta/a/mi-libreria' }
```

### Otros editores

Sirve cualquier cliente LSP, aunque solo se ha probado con Neovim:

| Ajuste | Valor |
| --- | --- |
| Comando | `groovein` (entrada y salida estándar; acepta `--stdio`) |
| Archivos | Groovy y `Jenkinsfile` |
| Raíz del proyecto | La carpeta que contiene `vars/` |
| `initializationOptions` (opcional) | `{"libraryPaths": ["/ruta/a/mi-libreria"]}` |

### Desde la terminal

```bash
groovein check Jenkinsfile vars/*.groovy
```

Imprime `archivo:línea:columna: mensaje` por cada problema de sintaxis y termina con 1 si encontró
alguno.

## Renombrar

- Cambia la librería y los pipelines **de las carpetas que conoce**, no los de otros repositorios.
- En Neovim, los demás archivos quedan modificados sin guardar: revísalos y usa `:wa`.
- Para renombrar un `vars/` completo, pon el cursor en cualquiera de sus usos o en su `def call`.
- Los pasos de Jenkins no se renombran.

**Ante la duda, no cambia nada** y explica por qué. Ocurre, por ejemplo, si:

- hay un `.nombre` sobre algo cuyo tipo no conoce;
- el nombre nuevo ya es una variable, una función o un paso que se usa ahí;
- un miembro se hereda, lleva `@Override`, Groovy lo llama por su cuenta (`toString`), está ligado a
  una propiedad (`getTitle()` y `.title`) o se usa como clave en `new Clase(clave: …)`;
- dos librerías abiertas declaran el mismo `vars/` o la misma clase;
- un archivo afectado tiene errores de sintaxis, no se puede leer, no es UTF-8 o cambió en disco;
- el editor no permite renombrar archivos y la operación lo requiere.

Un caso habitual: si las pruebas de JenkinsPipelineUnit de tu librería llaman a los pasos a través
de un objeto (`stepRule.step.miPaso()`), ese `vars` no se renombra, porque esas líneas quedarían
rotas. En [SAP/jenkins-library](https://github.com/SAP/jenkins-library) ocurre con 85 de 192 `vars`.

## Límites

- Solo marca los errores de sintaxis de la tabla. Una coma que falta o una expresión a medias no se
  señalan, porque la gramática todavía rechaza algo de código válido.
- Un archivo a medio escribir no detiene el servidor, pero una cadena `"""` o una llave sin cerrar
  pueden ocultar definiciones de ese archivo hasta que se cierren.
- La gramática aún no lee `[*: a, b: 1]`, `"${a}"()` ni `synchronized`.
- Las librerías de `@Library` no se descargan: deben estar en disco.
- No revisa tipos, ni conoce los métodos propios de Groovy, los miembros heredados o los pasos de
  otros plugins (tampoco los marca como error).
- No resuelve `library('x').com.acme.Foo.new()`, nombres dinámicos ni `@Grab`.
- Al buscar referencias y renombrar solo sigue enlaces simbólicos en `vars/` y `src/`.
- No cubre Gradle, formato ni coloreado.

## Desarrollo

| Ruta | Contenido |
| --- | --- |
| `server/` | Código del servidor en Blood; `c/` es el puente con tree-sitter |
| `server/tests/acme/` | Librería de ejemplo inventada; `ESPERADO.md` describe las respuestas |
| `server/tests/grammar/` | Pruebas de la gramática |
| `server/vendor/` | tree-sitter y la gramática de Groovy, con cambios propios ([VENDOR.md](server/vendor/VENDOR.md)) |
| `editors/nvim/` | Configuración de Neovim y su prueba |
| `tools/` | Herramientas de la gramática (Bun) |

### Pruebas del servidor

Desde `server/`. Compila antes, porque algunas pruebas ejecutan el binario:

```bash
mkdir -p build
blood build -o build/groovein
blood test
```

Todas deben pasar (`failed=0`). Una abre Neovim: sin `nvim` instalado, esa falla.

### Pruebas de la gramática

Necesitan [Bun](https://bun.sh) y un compilador de C (`cc`). Desde `server/`:

```bash
(cd ../tools && bun install)
bun tests/grammar/run.mjs -v
```

Hoy termina con `4 failure(s)` y código 1. Son casos conocidos: `[*: a]` en mapas (dos pruebas),
`"${a}"()` y `synchronized`. Cualquier otro fallo es un error.

### Pruebas con librerías reales

Comprueban, sobre código de terceros que solo se lee, que no haya errores falsos ni caídas:

```bash
mkdir -p /tmp/corpus
git -C /tmp/corpus clone --depth 1 https://github.com/jenkins-infra/pipeline-library
git -C /tmp/corpus clone --depth 1 https://github.com/SAP/jenkins-library
git -C /tmp/corpus clone --depth 1 https://github.com/wcm-io-devops/jenkins-pipeline-library

# desde server/, con el binario ya compilado
GROOVEIN_CORPUS=/tmp/corpus blood test -k "código ajeno" --show-output \
  --timeout='groovein.código ajeno: ninguna pregunta truena=300'
```

En diciembre de 2026, con 753 archivos: ningún error de sintaxis falso, de 2 a 7 ms de promedio por
petición y menos de 200 ms en la más lenta.

## Licencia

Copyright (C) 2026 Joan Pineda.

groovein es software libre: puedes redistribuirlo y modificarlo bajo los términos de la Licencia
Pública General de GNU (GPL), versión 3 (`GPL-3.0-only`). El texto completo está en
[LICENSE](LICENSE). Se distribuye sin ninguna garantía.

El código de terceros en `server/vendor/` conserva su licencia MIT.
