param(
    [string]$OutName = "Web of Star Controller.exe",
    [switch]$NoManifest
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$WindowsDir = Join-Path $Root "windows"
$OutPath = Join-Path $Root $OutName

$sources = @(Get-ChildItem -LiteralPath $WindowsDir -Filter *.cs -File -ErrorAction SilentlyContinue | Sort-Object Name)
if ($sources.Count -eq 0) {
    throw "在 $WindowsDir 中没有找到 C# 源文件。请先创建 windows\ControlCenterForm.cs。"
}

$cscCandidates = @(
    (Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"),
    (Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319\csc.exe")
)
$Csc = $cscCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $Csc) {
    throw "未找到 .NET Framework 4.x 编译器 csc.exe，请先安装 .NET Framework 4.x Developer Pack。"
}

$RefDir = Split-Path -Parent $Csc
$references = @("System.dll", "System.Core.dll", "System.Drawing.dll", "System.Windows.Forms.dll") |
    ForEach-Object { Join-Path $RefDir $_ } |
    Where-Object { Test-Path -LiteralPath $_ }

$LibDir = Join-Path $WindowsDir "lib"
$WebViewCore = Join-Path $LibDir "Microsoft.Web.WebView2.Core.dll"
$WebViewWinForms = Join-Path $LibDir "Microsoft.Web.WebView2.WinForms.dll"
$WebViewLoader = Join-Path $LibDir "x64\WebView2Loader.dll"
if (-not (Test-Path -LiteralPath $WebViewCore) -or -not (Test-Path -LiteralPath $WebViewWinForms) -or -not (Test-Path -LiteralPath $WebViewLoader)) {
    throw "缺少 WebView2 SDK 文件，请确认 windows\lib 下包含 Core、WinForms 与 x64\WebView2Loader.dll。"
}
$references += @($WebViewCore, $WebViewWinForms)

$arguments = @(
    "/nologo",
    "/target:winexe",
    "/platform:x64",
    "/optimize+",
    "/codepage:65001",
    "/utf8output",
    ("/out:{0}" -f $OutPath)
)

if (-not $NoManifest) {
    $manifest = Join-Path $WindowsDir "app.manifest"
    if (Test-Path -LiteralPath $manifest) {
        $arguments += ("/win32manifest:{0}" -f $manifest)
    }
}

$icon = Join-Path $WindowsDir "app.ico"
if (Test-Path -LiteralPath $icon) {
    $arguments += ("/win32icon:{0}" -f $icon)
}

$arguments += $references | ForEach-Object { "/r:{0}" -f $_ }
$arguments += $sources | ForEach-Object { $_.FullName }

Write-Host "编译 Windows 桌面面板..."
Write-Host ("编译器: {0}" -f $Csc)
& $Csc @arguments
if ($LASTEXITCODE -ne 0) {
    throw "csc.exe 编译失败，退出码 $LASTEXITCODE。请检查上面的编译器错误。"
}

# WebView2 的托管程序集与本地加载器必须和 exe 位于同一目录。
Copy-Item -LiteralPath $WebViewCore -Destination (Join-Path $Root "Microsoft.Web.WebView2.Core.dll") -Force
Copy-Item -LiteralPath $WebViewWinForms -Destination (Join-Path $Root "Microsoft.Web.WebView2.WinForms.dll") -Force
Copy-Item -LiteralPath $WebViewLoader -Destination (Join-Path $Root "WebView2Loader.dll") -Force

$size = (Get-Item -LiteralPath $OutPath).Length
Write-Host ("已完成: {0}  ({1:N0} 字节)" -f $OutPath, $size)
