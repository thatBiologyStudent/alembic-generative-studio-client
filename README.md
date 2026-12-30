<p align="center">
  <img src="public/logo.webp" alt="Alembic Generative Studio logo" width="120">
</p>

<h1 align="center">Alembic Generative Studio Client</h1>

<p align="center">Alembic Generative Studio as an app for Windows, macOS and Android. Alpha.</p>

<p align="center">
  <a href="https://github.com/thatBiologyStudent/alembic-generative-studio-client/releases/latest/download/Alembic-Studio-Client-Windows-x64-setup.exe"><img src="https://img.shields.io/badge/Windows-Download-0078D4?style=for-the-badge&logo=windows&logoColor=white" alt="Download for Windows"></a>
  <a href="https://github.com/thatBiologyStudent/alembic-generative-studio-client/releases/latest/download/Alembic-Studio-Client-macOS-arm64.dmg"><img src="https://img.shields.io/badge/macOS-Download-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Download for macOS (Apple Silicon)"></a>
  <a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/thatBiologyStudent/alembic-generative-studio-client"><img src="https://img.shields.io/badge/Android-Add_to_Obtainium-6650a4?style=for-the-badge&logo=android&logoColor=white" alt="Add to Obtainium"></a>
</p>

<p align="center"><a href="https://github.com/thatBiologyStudent/alembic-generative-studio-client/releases">All releases</a> · <a href="https://github.com/thatBiologyStudent/alembic-generative-studio">Web version and full feature guide</a></p>

This is the installable version of [Alembic Generative Studio](https://github.com/thatBiologyStudent/alembic-generative-studio): you chat with an LLM that writes prompts, generates images, checks the results and iterates until they match. You bring your own API keys or local servers. The studio itself (chat, providers, AI check, editing, Animate, sprites, presets) is the same as on the web, so see the [main README](https://github.com/thatBiologyStudent/alembic-generative-studio#readme) for the providers and features.

What the app adds:

- **Saves to a real folder.** Every image and animation goes into one folder per project, on Windows next to the app or in a folder you choose, on macOS in `Pictures/Alembic` or a folder you choose, on Android in `DCIM/alembic` or a folder you choose.
- **Rejected images are kept apart.** Images that fail the AI check go into the project's `rejected` folder. **Approve anyway** moves them back.
- **No web proxy.** Provider requests go straight from your device, so providers that block browsers work without a proxy, and local servers (Ollama, A1111, ComfyUI) need no CORS flags.
- **Updates itself.** Windows installs signed updates from this repo. Android updates through [Obtainium](https://github.com/ImranR98/Obtainium). On macOS you install new versions by hand for now.
- **Coding agents as chat models on Windows.** Mistral Vibe, Gemini CLI, Codex, Copilot CLI and other [ACP](https://agentclientprotocol.com) agents run with your own sign-in (Add provider → Agents (ACP); see the [main README](https://github.com/thatBiologyStudent/alembic-generative-studio#acp-agents-local-only)).
- **Google Flow and Bing Image Creator on Windows** through their browser extensions and a relay tab (see below).

## Install

### Windows

1. Download the installer with the **Windows** button above, or from [Releases](https://github.com/thatBiologyStudent/alembic-generative-studio-client/releases).
2. Run it. Windows SmartScreen may warn because the installer isn't code-signed: **More info → Run anyway**. It installs for your user only, no admin rights needed.
3. Updates: the app checks for a new version on start. **Settings → App updates** shows it and installs it with one click.

Windows 10 and 11 need the Microsoft Edge WebView2 runtime, which is part of current Windows; the installer fetches it if it's missing.

### macOS (12 or newer, Apple Silicon)

1. Download the `.dmg` with the **macOS** button above, or from [Releases](https://github.com/thatBiologyStudent/alembic-generative-studio-client/releases). Intel Macs aren't supported.
2. Open it and drag **Alembic Studio Local** to **Applications**.
3. The first time you open the app, macOS blocks it because it isn't notarized by Apple. Close the message, go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. You only need to do this once per download.
4. Updates: download the new `.dmg` and replace the app. Your projects and settings stay.

### Android (10 or newer)

1. Install [Obtainium](https://github.com/ImranR98/Obtainium) on your phone.
2. On the phone, tap the **Add to Obtainium** button above (or add `https://github.com/thatBiologyStudent/alembic-generative-studio-client` in Obtainium by hand), then **Install**.
3. Obtainium tells you about each new release and installs it. Inside the app, **Settings → App updates → Add to Obtainium** does the same.

You can also download the `.apk` from [Releases](https://github.com/thatBiologyStudent/alembic-generative-studio-client/releases) and install it directly (allow installing unknown apps when Android asks).

## Your data

- Projects, chats, images, providers and keys stay on the device, in the app's own storage. Nothing is uploaded except the requests to the providers you add.
- **Media output** (Settings): every image is also saved as a file, in `<folder>\<project name>\`. The default folder is `projects\` next to the app on Windows, `Pictures/Alembic/` on macOS and `DCIM/alembic/` on Android. **Choose folder…** picks another one (on Android through the system folder picker), **Use default** switches back. New saves go to the current folder; files already saved stay where they are.
- **Deleting** images (one at a time, or several with **Select** in the gallery) or a project also deletes their saved files. Other files you put in those folders stay.
- **Sync over Wi-Fi** between the Windows app and the Android app, with no server in between. The PC shows a 6-digit code, the phone enters it and finds the PC on your home network; the data goes straight from one device to the other, encrypted. Synced projects are saved to the output folder too. See [Sync between PC and phone](#sync-between-pc-and-phone).
- **Backup & restore** works like on the web. To move from the web version: on the website, **Settings → Backup everything**, then in the app **Settings → Backup & restore → Restore**.

## Sync between PC and phone

Move projects (with chats and images), providers and settings between the Windows app and the Android app over your home Wi-Fi.

- **PC → phone:** on the PC, **Sync** (project list) → **Send from this device**, choose what to send, **Create code**. On the phone, **Sync** → **Receive on this device** and enter the code.
- **Phone → PC:** on the PC, **Sync** → **Receive on this device** → **Show a code**. On the phone, **Sync** → **Send from this device**, choose what to send, **Send to my PC** and enter the code.
- **PC → PC** works the same way as PC → phone.

The phone looks for the PC on its own network; if it doesn't find it, enter the address the PC shows. The first time, Windows may ask whether Alembic may use private networks: allow it, or the phone can't reach the PC.

On the receiving device new projects are added, a project it already has is replaced only when the sent copy is newer, providers are added or updated (an existing key is kept when none is sent), and settings are taken over.

How it works: the PC listens on port 47331 while the code is shown, and nothing else is involved. The code is good for 10 minutes and for one device, and the PC stops accepting tries after 5 wrong codes. Everything sent is encrypted (AES-256-GCM) with a key that only the two devices know.

## Google Flow and Bing Image Creator (Windows)

The Flow Sidecar and Bing Image Sidecar extensions run in Chrome or Edge, not inside the app. The Windows app therefore serves a small relay page at `http://127.0.0.1:5178/`:

1. Install the [Flow Sidecar](https://github.com/thatBiologyStudent/flow-sidecar-orchestrator) and/or [Bing Image Sidecar](https://github.com/thatBiologyStudent/bing-image-sidecar-orchestrator) extension in your browser and set it up as described in its README.
2. In the app, add the Google Flow or Bing provider. The provider dialog has an **Open relay tab** button.
3. Keep that relay tab open in the browser that has the extensions. It shows whether the app and each extension are connected.

Only the running app (with a random key per start) can send requests through the relay, and only the newest relay tab is used. Port 5178 is also used by the web version's `start.bat`, so don't run both at once. Android has no relay because the extensions only run in desktop browsers.

## Not in the app (yet)

- OpenArt (its sign-in only works in a browser).
- Google Flow and Bing Image Creator on Android.

## Build from source

Install Node.js 20+ and Rust, then `npm ci`.

| Build | Needs | Command |
| --- | --- | --- |
| Windows installer | Visual Studio C++ build tools, Windows SDK, WebView2 | `npm run tauri -- build --ci` |
| macOS app and DMG | Xcode Command Line Tools | `npm run tauri -- build --ci` |
| Android APK | JDK 17, Android SDK 36, Android NDK, Rust Android targets | `npm run tauri -- android build --ci --apk --target aarch64` |

Output: `src-tauri/target/release/bundle/nsis/` (Windows), `src-tauri/target/release/bundle/dmg/` (macOS) and `src-tauri/gen/android/app/build/outputs/apk/`. Without signing keys, add `--debug` for Android and leave out the updater signature on Windows.

### Releases

Keep the signing files outside the repository and back them up: Android refuses updates signed with another key, and the Windows updater refuses unsigned updates.

1. Raise `version` in `src-tauri/tauri.conf.json`.
2. Windows: set `TAURI_SIGNING_PRIVATE_KEY` (the updater key, as its contents) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, then build. This also writes the installer's `.sig` file.
3. Android: put `src-tauri/gen/android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`; ignored by git) in place, then build.
4. Create a GitHub release (not a pre-release, so `latest` finds it) with the installer as `Alembic-Studio-Client-Windows-x64-setup.exe`, the Mac build as `Alembic-Studio-Client-macOS-arm64.dmg` (the download buttons use these names), the APK, and a `latest.json` that names the version, the installer URL and the contents of its `.sig` file.

### Taking updates from the web version

This repo follows [alembic-generative-studio](https://github.com/thatBiologyStudent/alembic-generative-studio):

```powershell
git remote add upstream https://github.com/thatBiologyStudent/alembic-generative-studio.git
git fetch upstream
git merge upstream/main
npm ci
npm run typecheck
```

Then rebuild both apps and check a project from the previous release before publishing. Keep the Windows product name and the Android application ID unchanged, or existing installs won't update.

## License

Copyright © 2026 thatBiologyStudent. Licensed under the [GNU Affero General Public License v3.0](https://www.gnu.org/licenses/agpl-3.0.html) (AGPL-3.0). The full text is in [LICENSE](LICENSE).
