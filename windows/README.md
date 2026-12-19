# Windows 桌面面板维护说明

此目录承载 Web of Star Controller 的 Windows 一体化桌面客户端。它由原生 .NET Framework WinForms 外壳和微软 WebView2 内嵌浏览器组成，不依赖 Electron：`IntegratedDesktop.cs` 负责后台开关、原生工具条、免访问码直连和嵌入完整网页；`ControlCenterForm.cs` 保留为可通过「服务面板」打开的传统后台状态面板。编译结果放在项目根目录 `Web of Star Controller.exe`。

构建：在项目根目录执行

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build-windows.ps1
```

自检：先运行上面构建命令，再执行

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\test-windows-exe.ps1
```

自检脚本会让桌面程序以 `--screenshot <png> --verify <json>` 模式启动可见窗口。它会检查整窗截图像素、后台 health、WebView2 就绪、内嵌页面标题、五项导航、无需访问码直接进入状态；随后自动退出，并在确认是本次自检创建的后台服务时清理它，不停止此前已经运行的用户服务。

构建脚本约定：

- 只收集 `windows\` 目录下的 `.cs` 文件，源文件必须保存为 UTF-8。
- 平台固定为 x64；构建脚本从 `windows\lib` 引用并复制 WebView2 托管程序集与本地加载器到 exe 同目录。
- 编译器优先使用 64 位 .NET Framework 4.x 的 `csc.exe`，找不到再回退到 32 位。
- 若 `windows\app.manifest` 存在，会作为普通用户权限清单编译进去。
- 若 `windows\app.ico` 存在，会作为可执行文件图标使用。

WebView2 SDK 来自微软官方 NuGet 包 `Microsoft.Web.WebView2 1.0.4402.50`，对应许可与声明保存在 `windows\lib\WEBVIEW2-LICENSE.txt` 与 `windows\lib\WEBVIEW2-NOTICE.txt`。
