// MPMC Lab Phone — the Android companion of the MPMC Arduino Lab simulator.
// Built on GitHub Actions (.github/workflows/android.yml); no Gradle wrapper is
// committed, the workflow installs Gradle itself.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "MPMC Lab Phone"
include(":app")
