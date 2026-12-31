package org.acme.ci

/** Versión mayor.menor.parche. */
class Version implements Serializable {
    final int major
    final int minor
    final int patch

    Version(int major, int minor, int patch) {
        this.major = major
        this.minor = minor
        this.patch = patch
    }

    static Version parse(String text) {
        def (a, b, c) = text.tokenize('.')
        return new Version(a as int, b as int, c as int)
    }

    Version bump(Level level) {
        switch (level) {
            case Level.MAJOR:
                return new Version(major + 1, 0, 0)
            case Level.MINOR:
                return new Version(major, minor + 1, 0)
            default:
                return new Version(major, minor, patch + 1)
        }
    }

    @Override
    String toString() {
        "${major}.${minor}.${patch}"
    }

    enum Level { MAJOR, MINOR, PATCH }
}
