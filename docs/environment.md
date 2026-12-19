# Environment

The versions every result in this repository is valid for. Recorded 2026-10-20 (stage 0). Device runs
(stage 3 onward) also record their versions in each result file. When a version here changes, the
affected results are re-run. The stack moved to Appium 4 on 2026-12-17: the edge cases and the whole real-world fuzz
(random, rare and matrix screens) ran again on Android 16 with the same verdicts
([compare-appium4.md](../audit/device/results/compare-appium4.md); results in `s-run-appium4.json` and
`r-fuzz-appium4.json`, rewritten on 2026-12-18 for 2.0.0 with the class-pattern cases). The files without a suffix and those with `-api37` come from the previous stack, Appium 3.8.0
with driver 8.7.0, server 10.6.6 and `androidx.test.uiautomator` 2.3.0.

## Appium stack (pinned)

| Item | Version | Source |
| --- | --- | --- |
| `appium` | 4.0.1 | npm, local devDependency (not global); needs Node `^22.22.2`, `^24.15.0` or `>=26` |
| `appium-uiautomator2-driver` | 10.1.0 | npm, local devDependency |
| UiAutomator2 server (`io.appium.uiautomator2.server`) | 11.5.0 | pinned by the driver; tag `appium-uiautomator2-server@11.5.0` of `appium/appium-android` |
| `androidx.test.uiautomator` | 2.4.1 | the server's `gradle/libs.versions.toml` |
| XPath engine | PsychoPath XPath 2.0 (Eclipse WTP), package `xpath2-processor` 2.0.7, upstream commit `544c11abef504b53b698636a366e249057eed7cd` | the server's `libs.versions.toml`; the package's `SOURCE_COMMIT` |

The server evaluates XPath with PsychoPath (XPath 2.0) unless the `enforceXPath1` setting is on, in
which case it uses `javax.xml.xpath` (XPath 1.0): `AccessibilityNodeInfoDumper.findNodes`. This project
assumes the default (see [settings.md](settings.md)).

## Device

Same emulator as the [benchmark](https://github.com/domovou69/appium-android-locator-benchmark/blob/main/docs/environment.md):

| Item | Value |
| --- | --- |
| AVD | `AOSP_API_36`: `system-images;android-36;default;arm64-v8a` rev. 2 (AOSP Android 16, no Google services) |
| Screen / CPU / RAM | 1080×2400, 420 dpi / 4 cores / 4 GB |
| Start | `emulator -avd AOSP_API_36 -no-window -no-snapshot-load -no-boot-anim -no-audio` |
| Power | AC only, macOS Low Power Mode off |

A second Android version, to show the results do not depend on it (with the previous stack): the edge cases and the matrix slice of the
real-world fuzz also ran on the Google Play AVD already on the host, compared pair by pair with API 36 in
[compare-api37.md](../audit/device/results/compare-api37.md). Its Google Play services work in the background,
which slows a run but does not change what a lookup returns.

| Item | Value |
| --- | --- |
| AVD | `Medium_Phone_API_37.0`: `system-images;android-37.0;google_apis_playstore;arm64-v8a` rev. 6 (Android 17 with Google Play, build `CE2A.260420.019`) |
| Screen / CPU / RAM | the same: 1080×2400, 420 dpi / 4 cores / 4 GB |
| Start | `emulator -avd Medium_Phone_API_37.0 -no-window -no-snapshot-load -no-boot-anim -no-audio` |
| Results | `--out api37`: `s-run-api37.json`, `s-summary-api37.md`, `r-fuzz-api37.json`, `r-fuzz-summary-api37.md` |

Older versions than Android 16 were not run.

## Host

| Item | Value |
| --- | --- |
| Machine | Apple M1 Pro, 16 GB |
| macOS | 26.6.2 |
| Node / npm | 24.21.0 / 12.2.0 (the package itself supports Node 20+; CI runs 20, 22, 24 and 26) |
| JDK, Android SDK | as in the benchmark: JDK bundled with Android Studio, `~/Library/Android/sdk`; Appium needs `ANDROID_HOME` and `JAVA_HOME` exported |

## Oracle app

| Item | Version |
| --- | --- |
| LocatorLab (`audit/device/LocatorLab/`) | Gradle 9.8.1, Android Gradle Plugin 9.4.1 (built-in Kotlin 2.2.10), compileSdk / targetSdk 37, minSdk 30, debug build |
| LocatorLab, Compose screen (`ComposeActivity`) | Compose compiler plugin `org.jetbrains.kotlin.plugin.compose` 2.2.10 (the Kotlin of AGP 9.4.1), Compose BOM 2026.09.00 (UI 1.12.1), `androidx.activity:activity-compose` 1.13.1, `compose.foundation`, `compose.material3`. BOM 2026.12.00 (UI 1.13.1) needs compileSdk 37.1, which is not installed; the JSON-built screens (`LabActivity`) use no library |
