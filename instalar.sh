#!/usr/bin/env bash
# Instala lo necesario para groovein (Clang, Neovim y Blood 0.0.28), lo compila y corre sus
# pruebas. Se puede repetir sin problema.
#
#   bash instalar.sh
#
# La salida queda también en server/logs/instalar.log
set -euo pipefail

RAIZ=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
PROYECTO=$RAIZ/server
# Instalador de Blood: tools/install/install.sh de https://github.com/anomalyco/blood
INSTALADOR=${BLOOD_INSTALADOR:-}
VERSION=0.0.28

mkdir -p "$PROYECTO/logs"
exec > >(tee "$PROYECTO/logs/instalar.log") 2>&1
trap 'echo "FALLÓ en la línea $LINENO: $BASH_COMMAND" >&2' ERR
date

echo "==> 1/3 Clang y Neovim"
if ! command -v clang >/dev/null || ! command -v nvim >/dev/null; then
  apt-get update
  apt-get install -y clang neovim
fi
clang --version | head -1
nvim --version | head -1
if [ "$(clang -dumpversion | cut -d. -f1)" -lt 16 ]; then
  echo "Blood necesita Clang 16 o superior." >&2
  exit 1
fi

echo "==> 2/3 Blood $VERSION"
export PATH="$HOME/.blood/bin:$PATH"
if ! blood --version 2>/dev/null | grep -qF "$VERSION"; then
  if [ ! -f "$INSTALADOR" ]; then
    echo "Falta Blood $VERSION: indica en BLOOD_INSTALADOR la ruta de su tools/install/install.sh" >&2
    exit 1
  fi
  sh "$INSTALADOR" --version "$VERSION"
fi
blood --version

echo "==> 3/3 Compilar y probar"
cd "$PROYECTO"
blood check
mkdir -p build
time blood build -o build/groovein
# Sin caché de resultados: las pruebas del binario y de Neovim dependen de archivos ya compilados.
export BLOOD_NO_VERDICT_CACHE=1
time blood test
# Opcional: librerías de Jenkins de terceros para probar contra código ajeno. Solo se leen.
CORPUS=${GROOVEIN_CORPUS:-}
if [ -d "$CORPUS" ]; then
  GROOVEIN_CORPUS="$CORPUS" blood test -k "código ajeno" --show-output --timeout='groovein.código ajeno: ninguna pregunta truena=300'
fi
blood test -k Neovim --show-output
blood lint || echo "(blood lint dejó avisos; no detienen la compilación)"
echo "LISTO"
