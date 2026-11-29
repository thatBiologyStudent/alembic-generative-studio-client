# Alembic Studio Local

This branch packages Alembic Generative Studio as a Windows app and an Android app. Both builds share the original UI, provider code, gallery and backup format. The website still builds with `npm run build`.

## Build the apps

Install Node.js and Rust, then run `npm ci`. For Windows, install the Visual Studio C++ build tools, the Windows SDK, and the WebView2 runtime. For Android, install JDK 17, Android SDK platform 36, the Android NDK and the Rust Android targets.

| Build | Command |
| --- | --- |
| Windows per-user installer | `npm run tauri -- build --ci` |
| Android preview APK | `npm run tauri -- android build --ci --debug --apk --target aarch64` |

The default output paths are `src-tauri/target/release/bundle/nsis/` for Windows and `src-tauri/gen/android/app/build/outputs/apk/` for Android. The debug APK is for testing. Set up release signing before sharing a production APK.

## Projects and media

- Windows saves output at `<installation folder>\projects\<project name>\` by default. The app's WebView profile lives under `data\` in the same installation.
- Android 10 and later save output at `DCIM/alembic/<project name>/` through the system media library by default. The gallery database and settings stay in the app's private storage.
- **Settings → Media output → Choose folder…** picks another folder on either platform (Android uses the system folder picker and keeps the permission). New saves go there; files already saved stay where they are. **Use default** switches back.
- Alembic assigns a folder when the project first saves media. It keeps that folder when you rename the project. Names that resolve to the same folder get a numbered suffix.
- The gallery keeps its own media copy so it can reopen projects and produce compatible ZIP backups. Deleting images or a project in Alembic also deletes their saved files (other files in those folders stay).
- Images that fail the AI check are moved into the project's `rejected` subfolder. **Approve anyway** in the gallery or viewer moves them back into the project folder.
- Copy existing data into the app through **Settings → Backup & restore**. Restore a full backup to retain project IDs. Single-project ZIPs intentionally import as new copies. Open **Settings → Media output** to see the destination and retry any failed writes.

Native HTTP handles normal provider API calls directly. On Android, use the backend PC's LAN address to connect to a server on that PC. OpenArt browser sign-in requires separate work for the installed app.

## Flow and Bing sidecar extensions (Windows only)

The extensions can't run inside the app, so the Windows app serves a relay page at `http://127.0.0.1:5178/`. Open it in the browser that has Flow Sidecar or Bing Image Sidecar installed (the provider dialog has an **Open relay tab** button) and keep that tab open. The extensions inject their bridge into that page, and the page passes messages to the app over a local WebSocket. Only the app, which holds a random per-run token, can send requests through it, and only the newest relay tab is used. Port 5178 is the same port as `start.bat`, so close a running `start.bat` before starting the app. Android has no relay because the extensions only run in desktop browsers.

## Merge future Alembic updates

Run these commands from the local fork.

```powershell
git switch local-app
git fetch upstream
git merge upstream/main
npm ci
npm run typecheck
npm run build
```

Then rebuild both apps and check a project from the previous release before distributing the updates. Keep the Windows installation path and Android application ID stable. Once you have a release signing key, use it for subsequent Android builds and increase the Android version code on each release.

## Updates

- **Windows:** the app checks GitHub releases on start and in **Settings → App updates**, then installs the update and restarts. Updates are signed; the app only accepts files signed with the release key.
- **Android:** install [Obtainium](https://github.com/ImranR98/Obtainium), then use **Settings → App updates → Add to Obtainium** (or add `https://github.com/thatBiologyStudent/alembic-generative-studio-client` in Obtainium). Obtainium installs the APK from each new release.

## Publish a release

Keep the signing files outside the repository and back them up. Losing them means users must reinstall: Android refuses updates with another key, and the Windows updater refuses unsigned updates.

1. Raise `version` in `src-tauri/tauri.conf.json`.
2. Windows: set `TAURI_SIGNING_PRIVATE_KEY` (the updater key, its contents or path) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, then run `npm run tauri -- build --ci`. This produces the NSIS installer and its `.sig` file.
3. Android: put `src-tauri/gen/android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`) in place and run `npm run tauri -- android build --ci --apk --target aarch64`.
4. Create a GitHub release with the installer, the APK and a `latest.json` that names the version, the installer's download URL and the contents of its `.sig` file.
