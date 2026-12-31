# Lo que el servidor debe responder con esta librería

`acme` es inventada. Cada etapa añade sus casos y repite los anteriores.

## Etapa 1: errores
- Todos los archivos fuera de `broken/`: ningún error.
- `broken/Jenkinsfile`: la cadena sin cerrar de `echo "hola` y el paréntesis y la llave sin cerrar de
  `def ayuda()`. El servidor no se cae.

## Etapa 2: completar
- `log.` → `info(String message)`, `warn(String message)`, `fail(String message, int code = 1)`.
- `deployApp.` → `rollback(String name, String environment = 'dev')`; `call` no se ofrece como método.
- En una línea vacía del Jenkinsfile → `deployApp()` y `notifyTeam()` porque tienen `call`.
- Dentro de `deployApp(` → `name`, `environment`, `replicas`, `version`.
- En `broken/Jenkinsfile`, tras `log.` → las tres funciones de `log`.

## Etapa 3: definición y firma
- `deployApp` en el Jenkinsfile → `vars/deployApp.groovy`, `def call`.
- `deployApp.rollback` → `def rollback`.
- `Version.parse` → `static Version parse` en `src/org/acme/ci/Version.groovy`.
- `new Docker(this)` → el constructor de `Docker`; `docker.push` → `void push`.
- `notifyTeam` muestra además el texto de `vars/notifyTeam.txt`.

## Etapa 4: pasos
- `sh(` → `script`, `returnStdout`, `returnStatus`, `encoding`, `label`.
- `env.` → `APP`; `params.` → `TARGET`.
- En `Docker.groovy`, `steps.` → pasos y `vars`.

## Etapa 5: referencias y renombrar
- Referencias de `log.info`: los usos en `vars/` y en los Jenkinsfile.
- Sin `broken/`, renombrar `deployApp` renombra `vars/deployApp.groovy` y sus usos, también
  `deployApp.rollback`.
- Renombrar `Version` cambia el archivo, los `import` y los usos.
- Con `broken/Jenkinsfile` en el alcance, renombrar `log` o `deployApp` se niega y dice por qué.

`vars/buildImage.groovy` usa el estilo `body.delegate = config`: dentro de `buildImage { }` se
ofrecen `image`, `tag` y `context`.
