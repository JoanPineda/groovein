# Plan de groovein: servidor de lenguaje (LSP) de Groovy para Jenkins, en Blood

Estado: **aprobado el 2026-12-31; etapas 0 a 5 hechas y probadas el mismo día**. Cómo instalarlo y
sus límites, en `README.md`. Se usará en Linux con Neovim.
Lo de abajo es el plan tal como se aprobó: sale de leer código y documentación y de probar la
gramática en su versión para navegador, antes de compilar nada en Blood.

Cambios sobre el plan:
- Los mensajes LSP usan un transporte propio y `std.json`, no `pkg/jsonrpc`.
- La etapa 1 sigue marcando solo lo que está sin cerrar o sobra: la gramática todavía rechaza 66 de
  753 archivos válidos de librerías públicas.

## Antes de aprobar

1. **«Ningún editor lo entiende» ya no es del todo cierto.** `groovyfmt` (Rust, sin Java) da ir a
   la definición, referencias y ayuda al pasar el cursor para `vars/` desde el 28-12-2026; dice no
   tener autocompletado ni renombrado. Jenkins Workbench (sólo VS Code) ya completa. Lo que no vi
   en ninguno: renombrar un paso junto con su archivo, y un solo servidor sin Java que complete
   `vars/`, firmas y pasos en varios editores.
2. **El riesgo principal es la gramática.** La mejor de las dos (`murtaza64/tree-sitter-groovy`)
   lee sin error 84 de 107 ejemplos válidos de Jenkins. Falla, entre otras cosas, con `enum`,
   `implements`, constructores con tipo, un segundo `catch` y código después de `pipeline {}`.
3. **Faltan las herramientas.** No había Blood ni Clang 16+ (compilador de C) instalados.

## Cómo se arma

Un solo binario: Blood, más la librería de tree-sitter (analizador de código escrito en C), más la
gramática de Groovy parcheada, más una capa intermedia en C que entrega el árbol como una lista de
números. Los mensajes LSP usan `pkg/jsonrpc` de Blood.

## Etapas

No se pasa a la siguiente sin cumplir la prueba de la anterior.

**0. Herramientas y riesgos.** Instalar. Compilar un binario mínimo que una Blood y tree-sitter, dos
veces para medir el tiempo. Regenerar la gramática sin cambios, añadirle `enum` y correr sus pruebas
y los 107 ejemplos (que pasan al repositorio). Abrirlo desde un Neovim real.
*Si no enlaza, o la gramática no se deja corregir con un esfuerzo acotado, paro y decidimos.*

**1. Arranca, abre, actualiza y marca errores.** Marca cadenas, comentarios y llaves o paréntesis
sin cerrar con un detector propio. Los errores del árbol de tree-sitter se activan por tipo de
construcción, conforme pasen un conjunto de prueba que incluya código de Jenkins que no escribí yo.
*Prueba:* los 107 ejemplos sin errores falsos **y** con las funciones, parámetros y posiciones
esperadas (un árbol puede salir «sin error» y estar mal).

**2. `vars/`.** Al escribir `nombre.` salen sus funciones con parámetros; los que tienen `call()` se
completan como `nombre()`. Para `call(Map args)` las claves salen de `args.clave` y de `@param`, y
también se completan dentro de bloques como `deployApp { name = 'x' }`. Un archivo con errores aporta
lo que sí se pudo leer. El índice se refresca si el disco cambia
(por ejemplo, tras `git pull`). Las librerías se buscan en el espacio de trabajo, en las carpetas
superiores del archivo abierto y en rutas que configures.

**3. Definición y firma** para `vars/` y las clases de `src/` (por `import`, mismo paquete,
`new X()`, tipo declarado o método estático). `vars/nombre.txt` se muestra como ayuda. Dentro de
`src/`, `steps.` y `script.` ofrecen los pasos y los `vars`.

**4. Pasos de Jenkins:** los 11 que pediste y las credenciales de `withCredentials`, con argumentos
con nombre; las secciones del pipeline declarativo; y `env.`, `params.` y `currentBuild.`. Si un
`vars` se llama igual que un paso, gana el `vars`, como en Jenkins.

**5. Referencias y renombrar:** funciones de `vars`, el archivo `vars` completo (también renombra el
archivo si el editor lo permite; si no, se niega), clases de `src/` con su archivo y sus `import`,
sus campos y métodos cuando se conoce el tipo, y variables locales y parámetros. Se niega a renombrar si algún archivo implicado tiene errores o
cambió en disco.

## Pruebas

- Librería inventada `acme`: `vars/`, `src/`, `resources/`, un Jenkinsfile declarativo, uno con
  script y uno roto.
- Pruebas que arrancan el binario y le mandan mensajes LSP reales. Un solo script compila y después
  prueba, para no probar un binario viejo. Cada etapa repite las anteriores.
- Blood no puede atrapar ciertos fallos, que cierran el programa. Por eso: cortes en cada carácter,
  acentos y emoji, posiciones fuera de rango, anidamiento profundo y archivos que no son UTF-8.

## Qué queda fuera

- Descargar librerías desde git: `@Library` sólo resuelve carpetas locales.
- Pasos de otros plugins (un nombre desconocido nunca se marca como error).
- Errores de tipos, «ese método no existe» y el tipo de lo que devuelve una función.
- Métodos propios de Groovy (`collect`, `trim`…).
- Errores como una coma que falta, hasta que la gramática lo permita.
- Miembros heredados.
- `library('x').com.acme.Foo.new()`, nombres dinámicos y `@Grab`.
- Gradle, formato y coloreado.
- Binarios para Windows y macOS, y las extensiones de VS Code y Zed (usas Neovim en Linux).
- Al renombrar no se actualizan pipelines de repositorios que no estén abiertos.
- Sincronización por partes: en cada cambio se envía el archivo entero.

**Un límite sobre tu regla «no perder lo demás»:** una cadena `"""` sin cerrar oculta lo que sigue,
y una llave sin cerrar en un `pipeline {}` deja el árbol entero marcado como error. El servidor no se
cae y conserva lo último que leyó bien, pero no puedo prometer más en esos dos casos.

## Decisiones tomadas (2026-12-31)

1. Linux con Neovim.
2. La etapa 1 empieza marcando sólo lo que está sin cerrar.
3. Se hace completo, aunque `groovyfmt` cubra una parte.
