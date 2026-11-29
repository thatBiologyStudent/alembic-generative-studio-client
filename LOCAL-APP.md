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

- Windows saves output at `<installation folder>\projects\<project name>\`. The app's WebView profile lives under `data\` in the same installation.
- Android 10 and later save output at `DCIM/alembic/<project name>/` through the system media library. The gallery database and settings stay in the app's private storage.
- Alembic assigns a folder when the project first saves media. It keeps that folder when you rename the project. Names that resolve to the same folder get a numbered suffix.
- The gallery keeps its own media copy so it can reopen projects and produce compatible ZIP backups. Deleting an item from the gallery leaves its exported file on disk.
- Copy existing data into the app through **Settings → Backup & restore**. Restore a full backup to retain project IDs. Single-project ZIPs intentionally import as new copies. Open **Settings → Media output** to see the destination and retry any failed writes.

Native HTTP handles normal provider API calls directly. On Android, use the backend PC's LAN address to connect to a server on that PC. Flow and Bing Chrome add-on integration and OpenArt browser sign-in require separate work for the installed app.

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
