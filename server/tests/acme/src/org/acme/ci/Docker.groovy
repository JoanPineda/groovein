package org.acme.ci

class Docker implements Serializable {
    private final def steps
    String registry = 'registry.acme.invalid'

    Docker(def steps) {
        this.steps = steps
    }

    void build(String image, String context = '.') {
        steps.sh "docker build -t ${registry}/${image} ${context}"
    }

    void push(String image) {
        steps.retry(3) {
            steps.sh(script: "docker push ${registry}/${image}", label: 'push')
        }
    }
}
