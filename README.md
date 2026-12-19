# Web of Star Controller

> [!NOTE]
> **DeepSeek 辅助开发声明 / DeepSeek-assisted development disclosure**
>
> 本项目在开发过程中使用了 **DeepSeek** 模型辅助编写代码、重构模块、审查实现和设计测试。所有由 AI 辅助生成的内容均经过项目维护者审核、整合与实机验证；项目设计、发布决定与最终质量由维护者负责。
>
> Portions of this project were developed with assistance from **DeepSeek** models, including code generation, refactoring, implementation review and test design. AI-assisted output was reviewed, integrated and verified by the project maintainer, who remains responsible for the project and its releases.

面向 iPad 的中文《星际公民》遥测与动作控制网页。电脑在后台读取游戏本机的官方 SDK 遥测流，iPad 在同一局域网里用 Safari 打开控制中心，即可查看飞船、船员、任务与实时告警，并触发游戏当前允许遥测客户端执行的动作。

> 本项目是非官方、独立的社区工具，与 Cloud Imperium Games 无关联。遥测协议、SDK 与游戏名称的权利归其各自权利人所有。控制页使用的官方游戏动作图标适用单独的 CIG 资产许可，详见「来源与许可」。

界面预览：[官方游戏动作图标效果预览](screenshots/game-icons-preview.png) · [分键控制台实机预览](screenshots/deck-control-portrait.png)，均由实际打包的界面资源渲染。

## English Overview

**Web of Star Controller** is an unofficial, community-built telemetry dashboard and customizable key-deck control surface for *Star Citizen*. A lightweight Node.js bridge on your PC reads the game's local Game Telemetry gRPC service. An iPad on the same LAN opens the responsive web control center in Safari, while a native Windows client embeds the complete interface in a WinForms + WebView2 window.

The interface is bilingual: **Simplified Chinese and English**. Use the **中 / EN** switch in the top bar; the choice is remembered on that device.

### Highlights

- **Live telemetry dashboard** — ship identity, speed, heading, altitude, G-force, fuel, hull, shields, power groups, weapons, quantum travel, location, contracts, character vitals and environment.
- **Customizable key deck** — a 4 × 3 touch control surface with nine built-in layouts, live mirrored switch states, single-key on/off controls, long-press actions, hold-to-confirm dangerous actions and one-shot momentary actions.
- **Automatic layout switching** — detects whether the player is flying in SCM, navigating or in quantum travel, landed, acting as a gunner, mining, salvaging, scanning, on foot, in EVA or incapacitated, then opens the matching layout. Auto-follow can be disabled or temporarily overridden.
- **Player customization** — edit any key from a catalog of 123 single-key functions, create and rename pages, reorder or delete custom pages, assign automatic-open conditions, and reset built-in or all layouts. Layouts are stored locally on each browser/device.
- **Windows desktop client** — starts the hidden background service automatically, shows the LAN URL at launch and provides Start, Stop, Restart, Copy URL and service-panel controls without an extra browser window.
- **Safe touch interaction** — scrolling, dragging or losing focus cancels pending presses; dangerous actions fire only when held and released in place.
- **Offline demo** — a built-in mock game server speaks the official gRPC protocol, so the UI and action round trips can be tested without launching the game.

### Quick Start

Requirements: Windows 10/11 x64, Node.js 22+, Microsoft Edge WebView2 Runtime, and the Star Citizen game client for live data. Download the ready-to-run Windows ZIP from [Releases](https://github.com/HUANYING121/web-of-star-controller/releases), or clone this repository and run **npm ci**.

1. Extract the Windows package and double-click **Web of Star Controller.exe**. The launcher starts the background service and displays the local iPad URL.
2. In the game, open **Options → Comms, FOIP, VR & Head Tracking** and enable **Game Telemetry**. Enable **Game Telemetry Actions** if you want the Controls page. Copy **Game Telemetry Passphrase**.
3. Connect the iPad and PC to the same trusted Wi-Fi network. Open the LAN URL shown by the desktop client in iPad Safari; no access code is required.
4. Paste the game passphrase into the connection page. The passphrase stays in PC process memory only and is not written to disk, logs or browser storage.

For a hardware-free demo, run **npm run demo**, then open http://127.0.0.1:8787.

### Important security notes

- The HTTP server intentionally has **no access code or user authentication**. Any device that can reach port 8787 on your LAN can view telemetry and trigger actions allowed by the game. Use only a trusted private network and never expose the port to the internet.
- The bridge connects only to the game's local loopback endpoint (127.0.0.1:2942 by default). Keep the game's **Local Services Access** on **Local Only**.
- Command use is limited to actions the game returns in its live allowlist. The project never triggers an action from telemetry alone; every action requires a direct player tap or hold.

### License

Original project code is MIT-licensed. Star Citizen SDK, Microsoft WebView2, bundled fonts and official game action icons remain under their respective licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the license files in each directory. This project is independent and is not affiliated with or endorsed by Cloud Imperium Games.

## 快速开始

环境：Windows 10/11，Node.js 22 或更高版本；依赖已列在 `package.json`，新环境运行 `npm ci`。服务器本身不需要 Rust、`protoc` 或浏览器扩展。

1. 双击根目录的 **`Web of Star Controller.exe`**。一体化桌面客户端会自动把服务作为隐藏后台进程启动，在窗口顶部显示 iPad 访问网址及启动/停止/重启开关，并把完整中文控制中心直接嵌入软件内部。
2. 也可以双击 **`启动控制中心.cmd`** 或运行 `npm run bg`。命令行启动器同样会隐藏运行后台服务，并显示：
   - 电脑本机地址，如 `http://127.0.0.1:8787`；
   - iPad 应打开的局域网地址，如 `http://192.168.1.20:8787`；
   - 日志位置。
3. 让 iPad 与电脑连接同一个 Wi-Fi，在 iPad Safari 直接打开显示的局域网地址，无需输入访问码。
4. 在游戏内打开遥测服务并复制口令（见下一节），回到 iPad 的「连接游戏遥测」页面粘贴口令并连接。

PID、本机与局域网地址保存在电脑的 `.runtime/access.json`；文件不再生成或保存任何访问码。每次后台重启会刷新端口与地址信息。

> Windows 首次监听局域网端口时，防火墙可能询问是否允许 Node.js 通信。请只勾选「专用网络」并允许，否则电脑本机可以打开但 iPad 无法访问。不要把 8787 端口映射到公网。

## Windows 一体化桌面客户端

根目录的 `Web of Star Controller.exe` 是原生 WinForms 外壳 + Microsoft Edge WebView2 内嵌浏览器。它不需要 Electron，也不会另外弹出浏览器窗口。双击后：

- 自动检查并启动隐藏后台服务；已有后台时直接接管，不重复启动；
- 顶部原生工具条显示 **iPad 局域网网址、后台状态**，提供 **复制网址、启动、停止、重启、服务面板**；
- 直接在内嵌窗口打开 `http://127.0.0.1:8787`。首次没有连接游戏时，内嵌页面会显示「连接游戏遥测」表单，输入游戏口令后进入完整控制台；
- **总览、飞船、控制、船员、设置**全部在同一个软件窗口内运行，遥测、SSE 实时更新、动作搜索、点按确认、长按进度与操作回执均与 iPad 网页端共用同一套完整实现；
- 「服务面板」会打开传统原生状态面板，可查看 PID、运行时间、端口、用浏览器打开本机网页、打开日志目录；
- 关闭软件窗口只退出桌面界面，后台 Node 服务继续运行，局域网 iPad 不受影响；要停服务请点击顶部「停止」。

运行条件：Windows x64、.NET Framework 4.x、Node.js 22+、WebView2 Runtime（Windows 11 与多数 Windows 10 已随 Edge 安装）。根目录的 `Microsoft.Web.WebView2.Core.dll`、`Microsoft.Web.WebView2.WinForms.dll`、`WebView2Loader.dll` 是运行所需组件，移动或复制项目时请保留。WebView2 的用户数据保存在 `%LOCALAPPDATA%\WebOfStarController\WebView2`。

源码位于 `windows/IntegratedDesktop.cs`（一体化宿主与原生工具条）、`windows/ControlCenterForm.cs`（服务面板）、`windows/lib`（官方 WebView2 SDK 1.0.4402.50）。重新编译或运行可见窗口自检：

```powershell
npm run windows:build
npm run windows:test
```

自检会自动启动客户端、检查后台 health、确认 WebView2 已载入 Web of Star Controller 页面与 5 个导航项、页面无需访问码即可进入，并保存整窗截图到 `.runtime/desktop-test/panel.png`。桌面客户端通过已有的 `scripts/background.mjs` 管理后台，因此与 `.cmd`、`npm run bg` 完全兼容。

## 界面语言 / Language

顶栏提供 **中 / EN** 切换：默认简体中文，点击后整个控制中心切换为英文并记住选择。覆盖连接页、状态提示、总览、飞船、船员、设置、分键控制台与动作编辑器；英文模式下动作键主标签使用内置英文短标签，玩家布局和语言偏好保存在当前浏览器。游戏自身回传的舰船名、地点名等本地化文本保持游戏原始内容。

The top bar includes a **中 / EN** language switch. Chinese is the default; choosing English translates the connection screen, status notices, dashboard, ship, crew, settings, key deck and action editor. The choice is remembered on this device. Localized names supplied by the game, such as ship and location names, are shown as received.

## 游戏内设置

在《星际公民》的 **Options > Comms, FOIP, VR & Head Tracking** 拉到末尾：

- **Game Telemetry** 设为 **Yes**，这是遥测必需项；
- 想使用「控制」页，把 **Game Telemetry Actions** 设为 **Yes**；
- 想在总览看到帧率、网络延迟等诊断数据，把 **Game Telemetry Debug Info** 设为 **Yes**；
- 点击 **Game Telemetry Passphrase** 复制口令。若重新生成口令，已连接的游戏会关闭流，需要在控制中心重新输入新口令。

电脑与游戏在同一台机器时，游戏的 **Local Services Access** 保持默认的 **Local Only** 即可，不需要也不应该把它开放到局域网。本项目只让 Node 服务访问 `127.0.0.1:2942`，由它在电脑内部代收遥测，再以网页接口提供给局域网中的 iPad。

## 控制中心能做什么

- **总览**：飞船与制造商、速度、航向、高度、垂直速度、过载、燃料、船体与护盾、位置、合同和最近动作结果；新增大气密度分级（真空/稀薄/中等/浓密）、护盾回充、燃料消耗、加速度估算、最近一分钟护盾/船体趋势及临界推断提醒。
- **飞船**：主飞行模式、量子跃迁准备/校准/目的地与 ETA、详细飞控设置、九组电源、各方向护盾、武器与反制措施、起落架/VTOL/舱门/告警灯等；同一套趋势与临界推断也显示在飞船页。
- **控制**：采用分键控制台式的 4×3 触控键板、分页布局和自动切换配置。详见下一节。
- **船员**：生命、血氧、饥饿、饮水、体温、心率、位置与司法区、环境、合同进度、游戏事件时间线。检测到死亡事件或生命值归零时在页面顶部显示独立的“角色死亡 · 等待重生”状态，重生、生命恢复、断线或 30 秒保护超时后解除。
- **设置**：访问地址、SDK 版本、重新连接、断开；分别显示遥测回调率与数据新鲜度，避免把“仍在收到重复帧”误认为实时更新。

控制中心不能替代摇杆或键鼠做连续飞行操纵。它只能调用游戏明确列出、且由你在 iPad 上明确点按或长按的离散动作；不会依据遥测自动触发任何游戏动作，也不会替你猜测未列出的动作。游戏可以按场景拦截动作（例如菜单、过场或角色失能），此时按钮会如实显示结果。

## 可自定义分键控制台

「控制」页现在是一块可配置的 4×3 触控键板。每个键帽以中文功能名为主标签，显示官方游戏图标、中文分组与实时开关状态；英文协议 ID 只在编辑器的动作库中作为技术信息。游戏 `ListTriggerableActions` 白名单仍是唯一的发送许可，底层的 193 项协议动作目录用于归并、图标和中文说明。

- **自动检测玩家状态**：从遥测识别飞行驾驶（SCM）、导航/量子、着陆/地面、炮手作战、采矿、回收、扫描、徒步、EVA、失能/等待重生及未知状态。状态改变时自动切到对应键板，并在顶部解释最近切换。
- **一功能一按键的开关模型**：同一功能的开/关/切换/设定变体会归并成一个 canonical 功能键。可镜像的开关整键拨动，键帽右下显示物理拨钮并实时反映开、关、过渡；循环型功能用 ↻ 标记；纯瞬时动作仍是单个点按键。动作库由 193 项协议动作归并为 123 项单键功能，不再重复列出「打开/关闭」「展开/收起」「设置开/设置关」。其中「飞行耦合」按直觉显示：ON／青绿亮键＝已耦合，OFF／灰色＝已解耦。为保证游戏可靠恢复耦合，单键不依赖通用 toggle：已耦合时发送 `v_ifcs_vector_decoupling_off` 关闭耦合向量（解耦），已解耦时发送 `v_ifcs_vector_decoupling_on` 恢复耦合；并兼容实机解耦后状态对象被 proto3 省略为 `{}` 的情况；两种状态都可重复点按。
- **九套内置布局**：飞行驾驶默认页专注护盾电源、推进器电源、武器电源、全舰电源、起落架、驾驶模式切换、外部灯光与下一页入口；其余为量子航行、着陆与地面、炮手作战、采矿作业、回收作业、扫描探测、徒步与舱外、交流与表情。每页 12 槽，默认包含核心开关和面板导航键。
- **按键反馈**：点按发送瞬时动作；支持长按的游戏动作按住后松开；自毁、弹射、紧急离座、抛弃易爆货物等危险动作必须持续按住 1.5 秒，并在原位松开后才发送。青绿亮键表示状态镜像已开启，琥珀表示过渡，虚线暗键表示当前白名单外、状态禁用或遥测冻结。
- **滑动防误触**：按住后手指移动超过 12px、内容区域发生滚动、指针取消、窗口失焦或切换应用都会取消未完成的按压；滚动或惯性滑动结束后 380ms 内忽略新按压。危险动作即使已经按满 1.5 秒，只要随后滑动或滚动也不会发送。只有重新稳定按住并原位松开才触发。
- **手动覆盖与自动恢复**：点其他页面会临时覆盖自动布局，顶部显示「手动覆盖」，玩家状态真的改变后自动恢复跟随；也可随时点「恢复自动」。自动跟随总开关可关闭，关闭后只手动切换。
- **自定义按键**：点「编辑按键」进入编辑模式，再点任意键位打开单键功能库，可搜索动作 ID 并从 123 项功能中分配；也可绑定「上一组按键」「下一组按键」「恢复自动跟随」等面板控制键，或清空槽位。旧版保存的 on/off、展开/收起、直接模式变体加载时会自动折叠为一个功能键，同页重复别名自动去重。
- **自定义页面**：编辑模式可新建页面、改名、设置自动切入条件、调整顺序；自定义页面可删除，内置页面或全部布局可恢复默认。一个玩家状态同时只绑定一个页面，勾选新页面会自动解除旧绑定。
- **安全边界**：自动切换只改变显示的布局，绝不根据遥测自动触发游戏动作。每次实际发送仍要玩家明确点按或长按，并重新经过实时白名单、状态镜像和危险确认检查。
- **保存位置**：布局保存在当前浏览器／设备的 `localStorage`（键 `webofstar.deck.v1`，包含版本、自动开关、当前页和各页键位），刷新或重开仍在。iPad 的局域网来源与 Windows 内嵌 WebView 属于不同存储空间，因此两边可各自保留不同布局；清除站点数据会恢复默认，可随时用「恢复全部默认布局」重置。

玩家状态由 `public/deck.js` 的纯函数识别，不依赖 DOM，便于独立验证；界面在 `public/app.js`，样式在 `public/styles.css`。`npm test` 会同时运行 Deck 引擎测试。

控制中心还会识别两类容易误判的遥测状态：

- **数据冻结**：游戏进行中且未打开暂停菜单时，如果帧序号或有效遥测内容连续 5 秒没有推进，桥接层把快照标为 `stale`，即使 gRPC 仍保持 `live` 或继续回调同一旧帧。顶栏显示“数据冻结”，页面淡化最后读数，动作发送暂停；出现新序号或有效内容后自动恢复。菜单、加载和暂停状态不会触发该判定。
- **危险动作确认**：`v_eject`、`v_emergency_exit`、`v_self_destruct`、`v_jettison_volatile_cargo` 需要连续按住 1.5 秒才会发送，提前松手或移出按钮即取消；键盘用户需在 4 秒内再次按 Enter/空格确认。这是客户端防误触确认，与游戏协议中可保持动作的 `hold_ms` 是两层独立规则，确认成功不会把 1.5 秒伪装成 `hold_ms`。

任务推断会在追踪合同切换、目标完成、目标文本推进、新目标、剩余 2 分钟和到期时给出中文提醒。所有推断只在浏览器本地根据遥测计算，只影响界面提示和交互保护，不会自动触发游戏动作。

## 后台运行

| 操作 | 双击文件 | 命令 |
|---|---|---|
| 后台启动 | `启动控制中心.cmd` | `npm run bg` |
| 查看状态、地址 | `查看运行状态.cmd` | `npm run bg:status` |
| 停止后台服务 | `停止控制中心.cmd` | `npm run bg:stop` |
| 查看日志尾部 | — | `node scripts/background.mjs logs` |

后台模式不依赖打开的命令行窗口。日志在 `.runtime/server.log` 与 `.runtime/server.err.log`；停止脚本只终止 PID 记录指向本项目的后台进程。若 8787 已被其他程序占用，可在启动前设置环境变量 `SC_PORT=8788`。

开发时可用 `npm start` 前台运行，Ctrl+C 即可停止。

## 无游戏演示

`npm run demo` 会在 `127.0.0.1:3942` 启动一个遵守官方 gRPC 协议的本地模拟游戏，再在 `http://127.0.0.1:8787` 启动控制中心，自动连接模拟器。网页直接打开即可，无需访问码。

演示器每 200 ms 生成一帧完整遥测，灯光、起落架、舱门、门锁、主模式、护盾/武器/推进器电源、耦合模式、G-Safe 等动作会改变后续可见状态。它用于验证界面和协议链路，不代表真实游戏里每个动作的具体效果。

也可以单独运行 `npm run mock`（默认在 `127.0.0.1:2942` 启动模拟器，口令 `demo`），再后台启动控制中心，在 iPad 连接页输入地址 `127.0.0.1:2942` 和口令 `demo`。若后台服务已在运行，先停止再重新启动。

供自动化测试调用的 `startMockServer()` 还可配置 `streamMode` 为 `freeze`（持续重发同序号旧帧）、`silent`（若干帧后静默但不断流）、`end` 或 `error`，以及 `afterFrames`、`listUnauthorized`、`listErrorCode`、`triggerStatus`、`triggerErrorCode`。默认命令行演示仍是正常数据流。

## 口令与局域网安全

- 游戏口令只随连接请求交给本机 Node 进程，保存在进程内存中；不会写入磁盘、访问日志或 SSE 快照，也不会被服务端回传给浏览器。浏览器输入框同样不写入 `localStorage` 或 `sessionStorage`。
- 控制中心不保存游戏口令，所以后台重启后需要在 iPad 再输入一次。
- **访问码已完全移除，局域网内没有身份验证。** 任何能访问电脑 8787 端口的设备都可以直接打开控制中心、查看遥测并触发游戏当前允许的动作。请只在可信的家庭或专用局域网使用，不要把端口暴露到互联网或不可信的公共 Wi-Fi。
- 局域网网页使用 HTTP，没有 TLS 加密；游戏口令在 Wi-Fi 上不是加密传输的。不要把 8787 端口做公网映射。
- 遥测可能包含玩家名、位置、资产和任务信息。需要物理网络层面的隔离时，请使用可信 Wi-Fi、访客网络隔离或 Windows 防火墙限制来源 IP。

## 实现结构

```text
iPad Safari ── HTTP/SSE（同源 Cookie）──▶ Node 主服务 / 局域网 :8787
                                             │ @grpc/grpc-js + 官方 api.proto
                                             ▼
                             游戏本机 GameTelemetryService :2942
```

| 文件 | 职责 |
|---|---|
| `src/main.mjs` | HTTP 服务、局域网直连、SSE 推送、动作代理、运行时文件与优雅停止 |
| `src/telemetry-bridge.mjs` | 读取官方 protobuf、鉴权、遥测流重连、白名单和动作 RPC、合同信息锁存、帧序号/内容冻结检测 |
| `public/app.js`、`public/styles.css`、`public/index.html` | 无构建的 iPad Web 应用：页面、视觉系统、冻结/死亡状态、趋势图、通知队列、危险确认与状态镜像触控 |
| `public/insights.js` | 浏览器与 Node 共用的纯逻辑：生命跟踪、舰船趋势/临界推断、任务边沿通知、危险动作规则、29 项字段绑定（对应 30 个动作 ID）的状态镜像 |
| `public/catalog.js`、`public/game-icons/` | 193 项动作中文索引、官方游戏 SVG 图标映射与随软件分发的 CIG 图标许可 |
| `public/fonts/` | 五套 SIL OFL 字体及许可证 |
| `scripts/background.mjs` | 隐藏后台进程的启动、停止、状态与日志 |
| `scripts/mock-upstream.mjs` | 官方 gRPC 服务的本地模拟器 |
| `scripts/demo.mjs` | 模拟器与控制中心一键演示 |
| `test/` | 协议、鉴权、实时流与动作往返测试 |

数据格式来自 `starcitizen-sdk-sc-5.0.4`：游戏版本 Alpha 5.0.0，遥测 schema `sc.game.telemetry.v1`，SDK 0.2.0。`ActorContract.details` 可能只发送一次，桥接层按 SDK 的 revision 规则保留；其他子帧只在适用时出现，界面把「缺省」和「零」区别对待。`/api/status`、SSE 和 `/api/events` 快照额外携带 `stale` 与 `staleSince`；可由 `SC_STALE_AFTER_MS` 调整阈值，默认 5000 ms，仅建议自动化测试缩短。

## 验证与排查

运行 `npm test`：除原有的免访问码直连、实时帧、白名单、点击/长按与断开流程外，还覆盖序号冻结、静默流超时、菜单豁免、无序号内容哈希、白名单失败、动作被过滤，以及生命边沿、舰船趋势、任务通知、危险动作规则、完整状态镜像绑定、193 项目录完整性和单键开关归并/旧布局迁移/自动状态识别等 Deck 测试。`SC_STALE_AFTER_MS` 只用于让集成测试缩短冻结阈值。

- **iPad 打不开**：确认地址是 `http://192.168…` 这类私网 IP、二者同一 Wi-Fi、Windows 防火墙允许 Node.js 专用网络；访客 Wi-Fi/AP 隔离会阻止设备互访。
- **电脑能打开但显示未启动/自动重试**：确认游戏已加载到宇宙且开启了 Game Telemetry。主菜单可能显示「已连接，等待遥测帧」。
- **口令被拒绝**：在游戏里重新复制口令；服务不会用同一错误口令反复轰炸游戏。
- **控制页没有按钮**：游戏未开启 Game Telemetry Actions，或当前版本未返回可触发动作。
- **操作过快/当前不可用/被拦截**：这是游戏返回的真实结果；同一动作约 200 ms 内重复或长按尚未释放时会限速，菜单/过场等场景也会被过滤。
- **重启后要求游戏口令**：访问码已移除，刷新网页可直接进入；游戏口令出于安全不落盘，后台重启后需要重新输入。
- **查看后台故障**：`node scripts/background.mjs logs`；若端口冲突可改 `SC_PORT`。

## 来源与许可

冻结流算法、生命状态机、舰船推断、任务通知、危险动作确认和字段到动作的镜像规则适配自 StarDeck 1.0.1（`sc-stardeck-plugin`）。StarDeck 代码及其相关官方材料按 Star Citizen Developer Terms and Licence 提供给非商业 Star Citizen 项目；本项目的适配是非官方、独立的社区实现，不包含 StarDeck 品牌图、StarDeck 徽标、`CIGGEOCON.otf` 或 Audimat 字体。动作索引保留动作 ID、短标签和分类文本并重新编写了中文用途名。

控制页的 `public/game-icons/` 来自 StarDeck 1.0.1 随附的 `tools/sc-icons/` 游戏 UI SVG，不是上述代码许可的一部分，而适用 Cloud Imperium Games 单独提供的图标使用许可。许可证原文保留在 `public/game-icons/LICENSE.md`；图标仅作为 Web of Star Controller 这个 Star Citizen 互操作软件的一部分用于显示和配置动作，不单独作为素材包分发，不暗示 CIG 认可或支持本项目，也不用于收费功能。153 个动作直接采用 StarDeck 的声明星标；其余 40 个没有独立声明星标的变体继承同系列开关的官方图标，具体别名见 `public/game-icons/README.md`。`v_starmap` 的 SVG 移除了指向缺失外部 PNG 的悬空引用，仅保留可独立渲染的官方向量图稿，并在该 README 中标记修改。

`public/fonts/` 中的 Aldrich、Electrolize、Orbitron、Saira Condensed、VT323 来自 StarDeck 所附第三方字体，均按 SIL Open Font License 1.1 使用；原许可证见 `public/fonts/OFL.txt`。这些字体不包含任何游戏图标或 CIG 品牌字体。
