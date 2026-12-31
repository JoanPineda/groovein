import org.acme.ci.Docker
import org.acme.ci.Version

/**
 * Despliega una aplicación.
 *
 * @param name nombre de la aplicación (obligatorio)
 * @param environment dev, staging o prod
 * @param replicas copias que se levantan
 */
def call(Map args = [:]) {
    String name = args.name
    String environment = args.environment ?: 'dev'
    int replicas = args.get('replicas', 1) as int

    if (!name) {
        log.fail 'deployApp necesita un nombre'
    }

    def docker = new Docker(this)
    Version version = Version.parse(args.version ?: '0.1.0')

    withCredentials([usernamePassword(credentialsId: 'registry', usernameVariable: 'REG_USER', passwordVariable: 'REG_PASS')]) {
        docker.build("${name}:${version}")
        docker.push("${name}:${version}")
    }
    log.info "Desplegando ${name} en ${environment} con ${replicas} réplicas"
}

def rollback(String name, String environment = 'dev') {
    sh "kubectl --context ${environment} rollout undo deployment/${name}"
}
