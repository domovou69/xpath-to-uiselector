plugins {
    id("com.android.application") version "9.4.1"
    // the same Kotlin as the one built into AGP 9.4.1
    id("org.jetbrains.kotlin.plugin.compose") version "2.2.10"
}

android {
    namespace = "io.github.domovou69.locatorlab"
    compileSdk = 37

    defaultConfig {
        applicationId = "io.github.domovou69.locatorlab"
        minSdk = 30
        targetSdk = 37
        versionCode = 1
        versionName = "0.1"
    }
}

dependencies {
    // Jetpack Compose screen (ComposeActivity); the JSON-built screens (LabActivity) use no library
    implementation(platform("androidx.compose:compose-bom:2026.09.00"))
    implementation("androidx.activity:activity-compose:1.13.1")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
}
