# Nekofin

[简体中文](README.md) · [English](README.en.md)

<div align="center">
  <img src="docs/images/readme-banner.png" width="640" height="320" alt="Nekofin 项目头图" />
  <p><strong>把自建媒体库装进口袋。</strong></p>
  <p>面向 Jellyfin 与 Emby 的 iOS、Android 客户端 · Expo · React Native · MPV</p>
</div>

Nekofin 帮你连接自建媒体服务器，在手机上浏览电影与剧集、搜索片库、查看详情，并用 MPV 接着观看。它也支持多服务器账号、播放进度同步、音轨与字幕切换、弹幕和深浅色主题。

## 应用预览

下面是应用界面预览。海报和片库内容会随连接的媒体服务器变化。

<div align="center">
<table width="100%">
  <tbody>
    <tr>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/home.webp" width="180" alt="浅色主题下的片库首页" /><br /><sub>片库首页 · 浅色</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/home-dark.webp" width="180" alt="暗色主题下的片库首页" /><br /><sub>片库首页 · 暗色</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/detail.webp" width="180" alt="剧集详情与继续观看" /><br /><sub>剧集详情</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/movie.webp" width="180" alt="电影详情页" /><br /><sub>电影详情</sub></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/servers.webp" width="180" alt="多服务器账号管理" /><br /><sub>服务器管理</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/favorite.webp" width="180" alt="收藏的电影与剧集" /><br /><sub>我的收藏</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/search.webp" width="180" alt="跨服务器搜索入口" /><br /><sub>聚合搜索</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/player.webp" width="180" alt="横屏 MPV 播放器" /><br /><sub>MPV 播放器</sub></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/settings.webp" width="180" alt="应用设置与主题选项" /><br /><sub>设置</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/transcoding.webp" width="180" alt="播放方向与视频转码选项" /><br /><sub>转码设置</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/danmaku.webp" width="180" alt="弹幕显示、排布与同步设置" /><br /><sub>弹幕设置</sub></td>
      <td align="center" valign="top" width="25%"><img src="docs/screenshots/cache.webp" width="180" alt="媒体缓存分类与清理" /><br /><sub>缓存管理</sub></td>
    </tr>
  </tbody>
</table>
</div>

## 功能

- **连接片库**：管理多个 Jellyfin、Emby 账号，浏览电影、剧集、收藏和继续观看
- **查找内容**：搜索当前服务器，或聚合搜索已连接的媒体服务器
- **查看详情**：浏览影片、剧集与单集信息，并管理收藏和观看状态
- **继续观看**：通过 MPV 播放器同步进度，选择音轨、字幕、倍速和画面比例
- **调整弹幕**：搜索弹幕，控制字体、透明度、速度、显示区域与密度
- **Android 画中画**：播放时返回桌面继续观看视频和弹幕；可在「设置 → 播放与画质 → 画中画」关闭，默认开启
- **切换外观**：使用浅色、暗色或跟随系统主题
- **应用更新**：「帮助与关于 → 检查更新」同时检查安装包与资源更新，支持自动下载开关；Android 后台下载完成后再提示安装，播放期间延后提醒

> 默认弹幕 API 提供的都是中文弹幕。

## 开始使用

从 [GitHub Releases](https://github.com/lonzzi/nekofin/releases) 获取可用版本。添加 Jellyfin 或 Emby 账号后，进入媒体库即可浏览与搜索；打开影片或剧集详情可以继续播放。

## 本地开发

本地开发需要 Bun，iOS 构建还需安装 Xcode。推荐使用 Xcode 27 或更新版本；旧版 Xcode 构建的应用在 iOS 27 上可能出现兼容性问题。项目包含原生播放器与 Expo 原生模块，请使用开发客户端构建运行。

```sh
bun install
bun run ios:dev
```

Android 画中画需要重新构建原生安装包，不能仅通过 OTA 启用。

### 桌面版安装与发布

在 [GitHub Releases](https://github.com/lonzzi/nekofin/releases) 中选择含桌面安装包的版本。Windows x64 可使用 Setup 安装到当前用户，也可以完整解压 Portable ZIP 后打开 Nekofin.exe。两者共用当前用户的账号和设置。Apple 芯片 Mac 使用 DMG，打开后将 NekoFin 拖到「应用程序」。Windows 包未签名，Mac 版使用临时签名，未经 Apple 公证，系统可能阻止运行。

推送到 `codex/desktop` 时只运行[类型检查和测试](.github/workflows/desktop.yml)。推送版本标签（如 `v0.2.0-beta.1`）后，[Release 工作流](.github/workflows/release.yml) 将 Windows、macOS、Android 和 iOS 安装包与 `SHA256SUMS` 发布到同一个版本。

### 在 Mac 上试运行

在 Apple 芯片 Mac 上安装 Xcode 27、CocoaPods、Node.js 和 Bun 后，在仓库根目录运行以下命令。

```sh
bun run macos
```

这个实验版通过 Mac Catalyst 复用 iPad 界面和 MPV 播放器。首次构建会在 `~/workspace/Codex/nekofin-macos/work` 中安装依赖并编译原生模块。成功后会自动打开 `~/workspace/Codex/nekofin-macos/nekofin.app`。以后可以直接双击应用，无需启动 Metro。源码更新后重新运行命令即可。应用使用本机临时签名，账号和设置与移动版分开保存。仅制作磁盘映像可运行 `bash script/build_and_run.sh --dmg`，文件默认保存在 `~/workspace/Codex/nekofin-macos/dist`，不会重启现有窗口。

播放时按空格键暂停或继续，按左右方向键后退或快进，也可以用鼠标点击进度条定位。播放器默认在当前窗口内按原比例显示完整画面，画面与窗口比例不同时会保留黑边。

### 运行检查

```sh
bun run typecheck
bun run test
```

### Windows x64 预览版

`desktop` 使用独立的 React Native Windows 依赖，通过 Metro 直接加载 `app/(tabs)` 下的页面和共用的媒体服务。窗口左侧的 WinUI 3 侧栏沿用 iPad 的导航顺序，窄窗口会自动收起。首页和详情页的封面延伸到系统标题栏。将指针停在首页轮播图上，可以用触控板双指横滑或按住鼠标左键拖动切换封面。

点击首页右上角的头像可切换聚合视图和服务器，也可以在「切换账号」中添加、选择和管理同一台服务器上的账号。侧栏显示每台服务器当前使用的账号头像。重启后会恢复上次使用的账号、每台服务器选中的账号和首页视图。其他已登录账号仍可从菜单切换。点击头像菜单中的「首页轮播图」可以选择参与首页轮播的媒体库。在服务器卡片上单击齿轮或右键选择「服务器设置」，可以测试连接、管理账号和设置可见媒体库。

侧栏左下角的「设置」沿用 iPad 的分组和页面，提供播放与画质、音频与字幕、弹幕、语言、外观、存储管理和帮助与关于。Windows 的 `NativeSettings` 实现把共享表单映射到 WinUI 3 的开关、下拉框、单选按钮、滑块、输入框和滚动视图。服务器账号、轮播图和弹幕源编辑也使用这些控件。筛选、详情、账号和播放菜单共用 WinUI 的 `MenuFlyout`，打开后可以用方向键选择或按 Esc 关闭。

字幕字体从 Windows 已安装字体中选择。存储管理可清除当前未使用的媒体库查询缓存，MPV 的播放缓冲在退出播放时释放。Windows 暂不支持移动端的旋转与亮度手势、画中画、应用内字体下载、移动端缓存代理和多线路切换。

Windows 版用当前 Windows 用户的 DPAPI 加密账号信息、访问令牌和设备标识，保存在 `HKEY_CURRENT_USER\Software\NekoFin\Accounts` 的 `Sessions` 中。常规登录不保存密码。令牌失效时，点头像进入「切换账号 → 管理账号 → 重新登录」。移除最后一个账号会清除本地登录记录。

构建使用 Node.js 24、Visual Studio 2022 的 MSVC v143 和 Windows SDK 10.0.26100。Windows App SDK 运行库随应用分发。打开 PowerShell，在仓库根目录执行以下命令。

```powershell
cd desktop
npm ci
npm run windows
```

构建输出位于 `desktop/windows/x64/Release`。安装 Inno Setup 6 后，可在 `desktop` 目录通过 PowerShell 运行 `./package.ps1 -Version 0.1.0-beta.1`，在仓库根目录的 `dist` 中生成两种安装包。启动 `Nekofin.exe` 时请保留同目录的 DLL、`Assets` 和 `Bundle`。

首次构建会下载 [mpv 官方 v0.42.0 的 Windows x64 LGPL 开发包](https://github.com/mpv-player/mpv/releases/tag/v0.42.0) 并校验 SHA-256。运行时依赖的 `libmpv-2.dll` 和许可证随程序一起输出，无需单独安装 mpv。使用 Visual Studio 打开解决方案之前请先运行一次 `npm run build`。

播放器通过 libmpv 和 Direct3D 11 在独立窗口内渲染，主窗口可继续浏览其他服务器，复用 `app/player`、播放控制栏、弹幕排布及设置面板。右下角的弹幕、音轨与字幕、画质和播放设置使用 WinUI 3 原生菜单，支持鼠标悬停展开子菜单和方向键选择。

单击画面或按空格暂停或继续。按住空格只切换一次。左右方向键快退或快进（默认各 10 秒，可在「播放与画质」中分别设置），上下方向键调节音量，M 切换静音，双击画面或按 F、F11 切换全屏。Esc 逐层收起菜单、退出全屏和返回原页面。

- 在 `Aa` 菜单选择音轨、内封或外挂字幕，存在多个片源时也可选择版本。点击 `AUTO` 使用原项目的码率档位，服务器根据片源码率与转码能力决定是否转码。切换时保留播放位置，本地文件不提供服务器画质选项。
- 在仓库根目录的 `.env.local` 中设置 `EXPO_PUBLIC_DANDANPLAY_API_URL` 后重新构建，或在播放器的「弹幕 → 搜索匹配弹幕 → 弹幕源」中填写兼容 API 地址。在全局或播放器内的弹幕设置中，可分别开关「字体加粗」和「文字描边」。开启弹幕后，应用会向该源发送用于匹配的片名与集号。构建时的公开地址会写入应用包，请勿包含私密令牌。Windows 将外观、语言、媒体库显示偏好、播放设置和弹幕配置保存在当前用户的 `Software\NekoFin\Player` 注册表项。

在 macOS 上可通过 GitHub CLI 启动 Windows x64 测试，无需在本机安装 Windows。先把要验证的提交推送至对应分支，再执行以下命令。

```sh
gh workflow run build-apps.yml --ref codex/desktop -f platform=windows
```

在 Actions 的 Build Apps 运行记录中查看结果，下载 `windows-x64` 测试包。Windows 构建机会分别启动安装版和便携版，在本地测试片段上加载样例弹幕，验证空格、全屏和退出全屏的命令顺序。测试不访问媒体服务器，也不发布 Release。需要在 Windows 上单独复现时，使用 `./package.ps1 -Version 0.1.0-dev.1 -VerifyInput`，并保持播放器在前台。

打包脚本加上 `-Verify` 可以在干净的 Windows 测试机上安装、校验、播放自动生成的静音测试片段并卸载。常规启动不读取测试账号。在已配置 Windows 凭据管理器通用凭据 `Nekofin/Test/Jellyfin` 的开发机上，`--test-server` 使用该条目的服务器根地址、用户名和密码登录，并将该账号加入现有登录列表。地址取自凭据备注。以下验证和预览模式不读写常规登录记录。`--verify-screens` 逐页检查真实片库、账号管理、轮播和设置页面，`--verify-playback` 静音验证视频帧和播放进度，`--preview-player` 打开静音的交互式播放预览，可通过环境变量 `NEKOFIN_PREVIEW_ITEM` 指定 Jellyfin 的 32 位媒体 ID。请勿将凭据写入源码或命令行。

## 技术栈

React Native · Expo · Expo Router · MPV · TypeScript

## 下载

- **Stable**：[最新正式版](https://github.com/lonzzi/nekofin/releases/latest)
- **Pre-release**：[版本列表](https://github.com/lonzzi/nekofin/releases)中标记为 Pre-release 的版本
- **CNB 下载**：[CNB Releases](https://cnb.cool/lonzzi/nekofin/-/releases)。同步完成的版本也会在 GitHub Release 说明中提供 CNB 页面和安装包直链。

### iOS 侧载源

在 iPhone / iPad 上点按图片，添加到 AltStore Classic（2.2+）或支持 Sources 的 LiveContainer。Beta 源包含预发布版和正式版，正式版源只包含正式版；尚无正式版时请选 Beta。

| 更新源 · 渠道                                                                                  | AltStore Classic                                                                                                                                                                                                                                                                                                                        | LiveContainer                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CNB · Beta](https://cnb.cool/lonzzi/nekofin/-/releases/download/app-sources/beta.json)        | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=beta&tool=altstore&source=cnb"><img src="https://raw.githubusercontent.com/altstoreio/FAQ/bcbf9fc229391828e7bd7c47ad3a0cacc5c9ac06/.gitbook/assets/DownloadBadge_dark%20(1).png" width="175" height="56" align="middle" alt="Download on AltStore" /></a>      | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=beta&tool=livecontainer&source=cnb"><img src="assets/readme/download-on-livecontainer.svg" width="175" height="56" align="middle" alt="Add source to LiveContainer" /></a>      |
| [CNB · Stable](https://cnb.cool/lonzzi/nekofin/-/releases/download/app-sources/stable.json)    | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=stable&tool=altstore&source=cnb"><img src="https://raw.githubusercontent.com/altstoreio/FAQ/bcbf9fc229391828e7bd7c47ad3a0cacc5c9ac06/.gitbook/assets/DownloadBadge_dark%20(1).png" width="175" height="56" align="middle" alt="Download on AltStore" /></a>    | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=stable&tool=livecontainer&source=cnb"><img src="assets/readme/download-on-livecontainer.svg" width="175" height="56" align="middle" alt="Add source to LiveContainer" /></a>    |
| [GitHub · Beta](https://github.com/lonzzi/nekofin/releases/download/app-sources/beta.json)     | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=beta&tool=altstore&source=github"><img src="https://raw.githubusercontent.com/altstoreio/FAQ/bcbf9fc229391828e7bd7c47ad3a0cacc5c9ac06/.gitbook/assets/DownloadBadge_dark%20(1).png" width="175" height="56" align="middle" alt="Download on AltStore" /></a>   | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=beta&tool=livecontainer&source=github"><img src="assets/readme/download-on-livecontainer.svg" width="175" height="56" align="middle" alt="Add source to LiveContainer" /></a>   |
| [GitHub · Stable](https://github.com/lonzzi/nekofin/releases/download/app-sources/stable.json) | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=stable&tool=altstore&source=github"><img src="https://raw.githubusercontent.com/altstoreio/FAQ/bcbf9fc229391828e7bd7c47ad3a0cacc5c9ac06/.gitbook/assets/DownloadBadge_dark%20(1).png" width="175" height="56" align="middle" alt="Download on AltStore" /></a> | <a href="https://nekofin-updates-ronki.vercel.app/api/add-source?channel=stable&tool=livecontainer&source=github"><img src="assets/readme/download-on-livecontainer.svg" width="175" height="56" align="middle" alt="Add source to LiveContainer" /></a> |

点按图片会直接唤起对应工具；系统可能询问是否打开应用。无法唤起时，复制上方对应的 JSON 源地址，在工具中手动添加。应用内「帮助与关于 → 更新源」可选择 GitHub / CNB，同时用于安装包和资源热更新的检查、下载及自动更新。iOS 安装包由侧载工具下载、签名和安装。

版本 tag 自动生成中英双语更新说明，设置构建版本并发布 APK、未签名 IPA、Windows 安装版和便携版、macOS DMG 及校验文件；发布成功后自动把版本号同步回 `main`。在线更新通过 GitHub Actions 单独发布，详见[发布流程](docs/releasing.md)。

## 致谢

[Streamyfin](https://github.com/streamyfin/streamyfin) · [Jellyfin](https://jellyfin.org/) · [弹弹play](https://www.dandanplay.com/) · [expo-libvlc-player](https://github.com/cornejobarraza/expo-libvlc-player)

## License

[MPL-2.0](LICENSE)
