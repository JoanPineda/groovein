def call(String channel = '#ci', Closure body = null) {
    try {
        if (body) {
            body()
        }
        success(channel: channel)
    } catch (IOException e) {
        log.warn "Sin red: ${e.message}"
    } catch (Exception e) {
        failure(channel, e.message)
        throw e
    }
}

def success(Map args) {
    echo "OK en ${args.channel}"
}

def failure(String channel, String reason) {
    echo "Falló en ${channel}: ${reason}"
}
