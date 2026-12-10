<img src="assets/icon.png" width="72" height="72" alt="">

# Rion Player

Watch your Jellyfin library from a desktop app for Windows and Linux. If your server uses Bonfire, you can pick the same family profile you use on the TV.

## Download

| Device | What to use |
| --- | --- |
| Windows 10 or 11, x64 | Download the **.exe** installer from the [latest release](https://github.com/V3rsayk/rion-player/releases/latest) and run it. |
| Linux, x86-64 | Download the **.AppImage** from the [latest release](https://github.com/V3rsayk/rion-player/releases/latest), make it executable, and open it. |
| Smart TV | Use the Jellyfin app for your TV. Follow the [Smart TV guide](docs/SMART-TV.md). |

On Linux, open the file’s properties and allow it to run as a program, or run `chmod +x Rion-Player-*-linux-x86_64.AppImage` in your downloads folder. If your system lacks FUSE, launch the AppImage with `--appimage-extract-and-run`. The app needs the Chromium sandbox, supported on Linux with unprivileged user namespaces enabled.

The Windows installer is unsigned, so Windows may show a SmartScreen prompt. You can compare the download against `SHA256SUMS.txt` on the release page.

## Sign in

1. Open **Rion Player** and enter the HTTPS address your server owner gave you.
2. Sign in with the Jellyfin account they shared with you.
3. Pick your family profile under **Who’s watching?** if the server offers profiles. You can switch again from the Jellyfin header.

Choose **Server → Change Server** (press `Alt` or right-click anywhere) to switch servers, or toggle **View → Rion Cinema Theme** between the obsidian desktop theme and default Jellyfin.

## What’s new

Rion Player opens a release sheet on launch once per version and whenever a newer GitHub release is published. Reopen it any time from **Help → What’s New** or by pressing `F1`. Published updates link directly to their download page, and installed versions keep their notes offline.

## Build from source

Use [Node.js](https://nodejs.org/) 24 or newer. From a clone, run `npm ci`, `npm test`, and `npm start`. See [Releasing](docs/RELEASING.md) to build the downloads and publish an update.

Rion Player is a community desktop client for a Jellyfin server you can already access. It uses the server’s web interface and is distributed under the [MIT license](LICENSE).
