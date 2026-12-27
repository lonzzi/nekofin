# Nekofin

[简体中文](README.md) · [English](README.en.md)

<div align="center">
  <img src="docs/images/readme-banner.png" width="640" height="320" alt="Nekofin banner" />
  <p><strong>Your self-hosted media library in your pocket.</strong></p>
  <p>An iOS and Android client for Jellyfin and Emby · Expo · React Native · MPV</p>
</div>

Nekofin connects to your self-hosted media servers so you can browse movies and shows, search your library, explore details, and pick up where you left off with MPV. It also supports multiple server accounts, synced playback progress, audio and subtitle track selection, danmaku (on-screen comments), and light and dark themes.

## App preview

Take a look around the app. Posters and library content depend on the media server you connect to.

<div align="center">
<table width="100%">
  <tbody>
    <tr>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/home.webp" width="180" alt="Library home in the light theme" /><br /><sub>Library · Light</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/home-dark.webp" width="180" alt="Library home in the dark theme" /><br /><sub>Library · Dark</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/detail.webp" width="180" alt="Series details and continue watching" /><br /><sub>Series details</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/movie.webp" width="180" alt="Movie details" /><br /><sub>Movie details</sub></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/servers.webp" width="180" alt="Managing multiple server accounts" /><br /><sub>Server management</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/favorite.webp" width="180" alt="Favorite movies and shows" /><br /><sub>Favorites</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/search.webp" width="180" alt="Search across connected servers" /><br /><sub>Cross-server search</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/player.webp" width="180" alt="MPV player in landscape mode" /><br /><sub>MPV player</sub></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/settings.webp" width="180" alt="App settings and theme options" /><br /><sub>Settings</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/transcoding.webp" width="180" alt="Playback orientation and video transcoding options" /><br /><sub>Transcoding settings</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/danmaku.webp" width="180" alt="Danmaku display, layout, and timing settings" /><br /><sub>Danmaku settings</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/cache.webp" width="180" alt="Media cache categories and cleanup" /><br /><sub>Cache management</sub></td>
    </tr>
  </tbody>
</table>
</div>

## Features

- **Connect your library**: Manage multiple Jellyfin and Emby accounts, and browse movies, shows, favorites, and continue watching
- **Find something to watch**: Search the current server or all connected media servers
- **Explore details**: View movie, show, and episode information, and manage favorites and watched status
- **Continue watching**: Sync playback progress with the MPV player, and choose audio tracks, subtitles, playback speed, and aspect ratio
- **Customize danmaku**: Search for on-screen comments and adjust the font, opacity, speed, display area, and density
- **Android picture-in-picture**: Return to your device’s home screen while playing to keep watching video and danmaku. Enabled by default; turn it off in “Settings → Playback and quality → Picture in picture”
- **Choose your theme**: Use a light or dark theme, or follow your system settings
- **App updates**: Go to “Help and about → Check for updates” to check for both app and resource updates, with an option to download automatically. On Android, updates download in the background before prompting you to install; reminders wait until playback ends

> The default danmaku API provides Chinese-language comments only.

## Getting started

Download an available build from [GitHub Releases](https://github.com/lonzzi/nekofin/releases). Add your Jellyfin or Emby account, then open a library to browse and search. Open a movie or show to start or resume playback.

## Local development

Requires Bun, plus Xcode for iOS builds. Xcode 27 or later is recommended: apps built with older Xcode versions may have compatibility issues on iOS 27. The project includes a native player and Expo native modules, so use a development client to build and run it.

```sh
bun install
bun run ios:dev
```

Android picture-in-picture requires rebuilding the native app; an OTA update alone cannot enable it.

### Try NekoFin on Mac

Install Xcode 27, CocoaPods, Node.js and Bun on an Apple silicon Mac. From the repository root, run the following command.

```sh
bun run macos
```

This experimental Mac Catalyst build uses the iPad interface and MPV player. The first run installs dependencies and compiles the native modules in `~/workspace/Codex/nekofin-macos/work`, then opens `~/workspace/Codex/nekofin-macos/nekofin.app`. You can reopen it directly without Metro. Run the command again to pick up source changes. The app uses a local ad hoc signature and stores accounts and preferences separately from mobile builds.

Press Space to pause or resume playback. Use the left and right arrow keys to skip backward or forward, or click the timeline to seek. In windowed mode, use **Fit Window to Video** on the right of the title bar to match the video’s aspect ratio without cropping. Click again to restore the window size.

### Run checks

```sh
bun run typecheck
bun run test
```

## Tech stack

React Native · Expo · Expo Router · MPV · TypeScript

## Downloads

- **Stable**: [Latest stable release](https://github.com/lonzzi/nekofin/releases/latest)
- **Pre-release**: Builds marked as Pre-release in the [release list](https://github.com/lonzzi/nekofin/releases)
- **CNB downloads**: [CNB Releases](https://cnb.cool/lonzzi/nekofin/-/releases). Each mirrored version also includes CNB release and installer links in its GitHub release notes.

### iOS sideloading sources

Tap an image on iPhone or iPad to add the source to AltStore Classic 2.2 or later, or LiveContainer with Sources support. Beta includes prereleases and stable builds; Stable includes stable builds only. Choose Beta while no stable build is available.

| Source · Channel                                                                               | AltStore Classic                                                                                                                                                                                                                                                                                                                        | LiveContainer                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CNB · Beta](https://cnb.cool/lonzzi/nekofin/-/releases/download/app-sources/beta.json)        | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=beta&tool=altstore&source=cnb"><img src="https://raw.githubusercontent.com/altstoreio/FAQ/bcbf9fc229391828e7bd7c47ad3a0cacc5c9ac06/.gitbook/assets/DownloadBadge_dark%20(1).png" width="175" height="56" align="middle" alt="Download on AltStore" /></a>      | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=beta&tool=livecontainer&source=cnb"><img src="assets/readme/download-on-livecontainer.svg" width="175" height="56" align="middle" alt="Add source to LiveContainer" /></a>      |
| [CNB · Stable](https://cnb.cool/lonzzi/nekofin/-/releases/download/app-sources/stable.json)    | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=stable&tool=altstore&source=cnb"><img src="https://raw.githubusercontent.com/altstoreio/FAQ/bcbf9fc229391828e7bd7c47ad3a0cacc5c9ac06/.gitbook/assets/DownloadBadge_dark%20(1).png" width="175" height="56" align="middle" alt="Download on AltStore" /></a>    | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=stable&tool=livecontainer&source=cnb"><img src="assets/readme/download-on-livecontainer.svg" width="175" height="56" align="middle" alt="Add source to LiveContainer" /></a>    |
| [GitHub · Beta](https://github.com/lonzzi/nekofin/releases/download/app-sources/beta.json)     | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=beta&tool=altstore&source=github"><img src="https://raw.githubusercontent.com/altstoreio/FAQ/bcbf9fc229391828e7bd7c47ad3a0cacc5c9ac06/.gitbook/assets/DownloadBadge_dark%20(1).png" width="175" height="56" align="middle" alt="Download on AltStore" /></a>   | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=beta&tool=livecontainer&source=github"><img src="assets/readme/download-on-livecontainer.svg" width="175" height="56" align="middle" alt="Add source to LiveContainer" /></a>   |
| [GitHub · Stable](https://github.com/lonzzi/nekofin/releases/download/app-sources/stable.json) | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=stable&tool=altstore&source=github"><img src="https://raw.githubusercontent.com/altstoreio/FAQ/bcbf9fc229391828e7bd7c47ad3a0cacc5c9ac06/.gitbook/assets/DownloadBadge_dark%20(1).png" width="175" height="56" align="middle" alt="Download on AltStore" /></a> | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=stable&tool=livecontainer&source=github"><img src="assets/readme/download-on-livecontainer.svg" width="175" height="56" align="middle" alt="Add source to LiveContainer" /></a> |

Tap an image to open the sideloading app; iOS may ask for confirmation. If it does not open, copy the corresponding JSON source URL above and add it in your sideloading app. In NekoFin, “Help and about → Update source” selects GitHub or CNB for app and resource update checks, downloads, and automatic updates. Your sideloading tool downloads, signs, and installs iOS packages.

Version tags generate Chinese and English release notes, set the build version, and publish an APK, an unsigned IPA, and checksum files. After a successful release, the version number is synced back to `main`. Resource updates are published separately through GitHub Actions. See the [release process](docs/releasing.md) for details.

## Acknowledgments

[Streamyfin](https://github.com/streamyfin/streamyfin) · [Jellyfin](https://jellyfin.org/) · [Dandanplay](https://www.dandanplay.com/) · [expo-libvlc-player](https://github.com/cornejobarraza/expo-libvlc-player)

## License

[MPL-2.0](LICENSE)
