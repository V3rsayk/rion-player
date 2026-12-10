# Release Rion Player

Each GitHub release includes a Windows x64 installer, a Linux x86-64 AppImage, updater metadata (`latest.yml`, `latest-linux.yml`, `.blockmap`), and SHA-256 checksums. Build Windows on Windows and Linux on Linux or WSL.

1. Update `app/release-notes.txt` with the changes to show in **What’s New**.
2. Bump the version with `npm version patch --no-git-tag-version`. Use `minor` or `major` when appropriate.
3. Run `npm ci` and `npm test`. Run `npm run build:windows` on Windows and `npm run build:linux` on Linux. Collect the versioned **.exe**, **.exe.blockmap**, **latest.yml**, **.AppImage**, and **latest-linux.yml** in `dist/`.
4. Commit and push the source to GitHub. Create a tag that matches the version, such as `v1.2.1`, and push it.
5. Create a GitHub release for the tag. Use the text from `app/release-notes.txt` as its body and attach all build files, update metadata (`latest.yml`, `latest-linux.yml`, `*.blockmap`), and `SHA256SUMS.txt`.

Generate the checksum file from the directory containing the two downloads. On Linux, run `sha256sum Rion-Player-*.exe Rion-Player-*.AppImage > SHA256SUMS.txt`.

The app uses `electron-updater` against the latest published stable GitHub release on startup. Drafts and prereleases stay out of automatic updates. The repository must be **public** for installed copies to download updates automatically.

Keep the shared Jellyfin login, Bonfire PIN, and personal server address out of the repo and its release notes. The app asks the viewer for a server address on first launch.
