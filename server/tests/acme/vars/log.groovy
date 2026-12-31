/**
 * Mensajes con prefijo para que se distingan en la consola.
 */
def info(String message) {
    echo "[INFO] ${message}"
}

def warn(String message) {
    echo "[AVISO] ${message}"
}

def fail(String message, int code = 1) {
    error "[ERROR ${code}] ${message}"
}
