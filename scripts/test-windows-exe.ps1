param(
    [int]$TimeoutSeconds = 45,
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$ExePath = Join-Path $Root "Web of Star Controller.exe"
$RuntimeDir = Join-Path $Root ".runtime"
$TestDir = Join-Path $RuntimeDir "desktop-test"
$ScreenshotPath = Join-Path $TestDir "panel.png"
$VerifyPath = Join-Path $TestDir "verify.json"
$BuildScript = Join-Path $PSScriptRoot "build-windows.ps1"

if (-not $SkipBuild) {
    & $BuildScript
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if (-not (Test-Path -LiteralPath $ExePath)) {
    throw "没有找到桌面程序：$ExePath"
}

New-Item -ItemType Directory -Force -Path $TestDir | Out-Null
Remove-Item -LiteralPath $ScreenshotPath -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $VerifyPath -Force -ErrorAction SilentlyContinue

$accessBefore = $null
$accessPath = Join-Path $RuntimeDir "access.json"
if (Test-Path -LiteralPath $accessPath) {
    try { $accessBefore = Get-Content -LiteralPath $accessPath -Raw | ConvertFrom-Json } catch { }
}
$pidBefore = $accessBefore.pid

Write-Host "启动一体化桌面客户端自检模式（可见窗口，自动退出）..."
$argLine = "--screenshot `"$ScreenshotPath`" --verify `"$VerifyPath`""
$proc = Start-Process -FilePath $ExePath `
    -ArgumentList $argLine `
    -WorkingDirectory $Root `
    -PassThru

$waited = 0
$exited = $false
while ($waited -lt ($TimeoutSeconds * 1000)) {
    Start-Sleep -Milliseconds 400
    $waited += 400
    $proc.Refresh()
    if ($proc.HasExited) { $exited = $true; break }
}

if (-not $exited) {
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
    throw "桌面程序未在 $TimeoutSeconds 秒内完成 --screenshot 自检；确认 windows\ControlCenterForm.cs 支持该参数。"
}
if ($proc.ExitCode -ne 0) {
    throw "桌面程序自检退出码 $($proc.ExitCode)。"
}
if (-not (Test-Path -LiteralPath $ScreenshotPath)) {
    throw "自检完成后没有生成截图 $ScreenshotPath。"
}
$png = Get-Item -LiteralPath $ScreenshotPath
if ($png.Length -lt 5000) {
    throw "截图文件过小（$($png.Length) 字节），可能渲染失败。"
}

if (-not (Test-Path -LiteralPath $VerifyPath)) {
    throw "自检完成后没有生成内嵌网页校验文件 $VerifyPath。"
}
$verify = Get-Content -LiteralPath $VerifyPath -Raw -Encoding UTF8 | ConvertFrom-Json
if ($verify.webReady -ne $true) {
    throw "WebView2 未就绪：$($verify.webError)"
}
if ($verify.backendOnline -ne $true) {
    throw "桌面客户端没有连接到自动启动的后台服务。"
}
if ($null -eq $verify.page -or $verify.page.title -notmatch "Web of Star Controller") {
    throw "内嵌网页没有正确载入 Web of Star Controller。"
}
if ($verify.page.nav.Count -lt 5) {
    throw "内嵌网页导航不完整，检测到 $($verify.page.nav.Count) 项。"
}
if (-not ($verify.page.appVisible -or $verify.page.connectVisible) -or $verify.page.lockVisible) {
    throw "内嵌网页没有直接进入控制中心或游戏连接页。"
}
Write-Host ("内嵌 WebView2 校验通过: {0}，导航 {1} 项，画面 {2}×{3}" -f $verify.page.title, $verify.page.nav.Count, $verify.page.width, $verify.page.height)

$accessAfter = $null
if (Test-Path -LiteralPath $accessPath) {
    try { $accessAfter = Get-Content -LiteralPath $accessPath -Raw | ConvertFrom-Json } catch { }
}
if ($accessAfter -and $accessAfter.urls.Count -gt 0) {
    if ($accessAfter.PSObject.Properties.Name -contains "pin") {
        throw "access.json 仍包含已移除的访问码字段。"
    }
    Write-Host ("局域网网址: {0}" -f ($accessAfter.urls -join " ; "))
} else {
    Write-Warning "access.json 中没有读取到局域网网址，请确认网络接口与后台服务。"
}

$healthUrl = "http://127.0.0.1:{0}/api/health" -f $accessAfter.port
try {
    $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 3
    if ($health.ok -ne $true) { throw "health 返回值异常。" }
    Write-Host ("后台健康检查通过: PID {0}, 应用 {1}" -f $health.pid, $health.app)
} catch {
    Write-Warning "后台 health 检查未通过：$($_.Exception.Message)"
}

if (-not $pidBefore -and $accessAfter.pid -and ($accessAfter.pid -ne $pidBefore)) {
    Write-Host "自检为本次启动创建了后台服务，现执行清理（不停止此前已有的用户服务）。"
    $manager = Join-Path $Root "scripts\background.mjs"
    & node $manager stop
}

Write-Host "Windows 桌面面板自检完成。"
