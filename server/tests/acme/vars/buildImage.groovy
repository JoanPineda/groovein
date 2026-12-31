/**
 * Construye una imagen con la configuración que se pone en el bloque.
 *
 * @param image nombre de la imagen
 * @param tag etiqueta; por omisión latest
 */
def call(Closure body) {
    def config = [:]
    body.resolveStrategy = Closure.DELEGATE_FIRST
    body.delegate = config
    body()

    sh "docker build -t ${config.image}:${config.tag ?: 'latest'} ${config.context}"
}
