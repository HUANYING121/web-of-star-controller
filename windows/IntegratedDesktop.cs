using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace WebOfStarController.Desktop
{
    internal sealed class StripHit
    {
        public string Action;
        public RectangleF Bounds;
        public bool Enabled;
    }

    /// <summary>Native title strip above the embedded web console: backend status, LAN URL, PIN and service switches.</summary>
    internal sealed class ServiceStrip : Control
    {
        private static readonly Color Cyan = Color.FromArgb(85, 215, 191);
        private static readonly Color Amber = Color.FromArgb(240, 177, 99);
        private static readonly Color Red = Color.FromArgb(239, 118, 112);
        private static readonly Color Blue = Color.FromArgb(111, 159, 232);
        private static readonly Color Main = Color.FromArgb(233, 242, 248);
        private static readonly Color Dim = Color.FromArgb(143, 166, 183);
        private static readonly Color Faint = Color.FromArgb(95, 118, 135);
        private static readonly StringFormat Near = new StringFormat(StringFormat.GenericTypographic);
        private static readonly StringFormat Mid = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
        private readonly List<StripHit> hits = new List<StripHit>();
        private StatusSnapshot snapshot = new StatusSnapshot();
        private string busy;
        private string hover;
        private string notice;
        private Color noticeColor = Cyan;
        private DateTime noticeUntil = DateTime.MinValue;

        public event Action<string> ActionRequested;

        public ServiceStrip()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            UpdateStyles(); Dock = DockStyle.Top; Height = 52; TabStop = false;
        }

        public void SetSnapshot(StatusSnapshot s) { snapshot = s ?? new StatusSnapshot(); Invalidate(); }
        public void SetBusy(string value) { busy = value; Invalidate(); }
        public void Notify(string text, bool error)
        {
            notice = text; noticeColor = error ? Red : Cyan; noticeUntil = DateTime.UtcNow.AddMilliseconds(2400); Invalidate();
        }

        private static GraphicsPath Round(RectangleF r, float radius)
        {
            float d = Math.Min(radius * 2f, Math.Min(r.Width, r.Height)); GraphicsPath p = new GraphicsPath();
            p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p;
        }

        private static Font FontOf(float px, bool bold, bool mono)
        {
            return new Font(mono ? "Consolas" : "Microsoft YaHei UI", px, bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel);
        }

        private void DrawText(Graphics g, string text, Font font, Color color, float x, float y)
        {
            using (SolidBrush b = new SolidBrush(color)) g.DrawString(text, font, b, x, y, Near);
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            string found = null;
            foreach (StripHit hit in hits) if (hit.Enabled && hit.Bounds.Contains(e.Location)) { found = hit.Action; break; }
            if (found != hover) { hover = found; Cursor = found == null ? Cursors.Default : Cursors.Hand; Invalidate(); }
        }

        protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); hover = null; Cursor = Cursors.Default; Invalidate(); }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left) return;
            foreach (StripHit hit in hits) if (hit.Enabled && hit.Bounds.Contains(e.Location))
            {
                if (ActionRequested != null) ActionRequested(hit.Action);
                return;
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            Graphics g = e.Graphics; float scale = DeviceDpi / 96f; if (scale <= 0f) scale = 1f;
            g.ScaleTransform(scale, scale);
            float w = ClientSize.Width / scale, h = ClientSize.Height / scale;
            g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
            hits.Clear();
            bool online = snapshot != null && snapshot.Online && snapshot.Access != null;
            bool idle = busy == null;
            using (LinearGradientBrush bg = new LinearGradientBrush(new RectangleF(0, 0, w, h), Color.FromArgb(12, 24, 37), Color.FromArgb(7, 14, 23), 90f)) g.FillRectangle(bg, 0, 0, w, h);
            using (Pen line = new Pen(Color.FromArgb(35, 57, 78), 1f)) g.DrawLine(line, 0, h - 0.5f, w, h - 0.5f);

            // Brand glyph
            RectangleF logo = new RectangleF(14f, 11f, 30f, 30f);
            using (GraphicsPath p = Round(logo, 9f)) using (LinearGradientBrush b = new LinearGradientBrush(logo, Color.FromArgb(25, 68, 82), Color.FromArgb(10, 29, 42), 135f)) g.FillPath(b, p);
            using (GraphicsPath p = Round(logo, 9f)) using (Pen b = new Pen(Color.FromArgb(110, Cyan), 1f)) g.DrawPath(b, p);
            using (Pen ship = new Pen(Color.FromArgb(125, 239, 219), 1.5f))
            {
                ship.LineJoin = LineJoin.Round;
                g.DrawPolygon(ship, new PointF[] { new PointF(29f, 17f), new PointF(36f, 24f), new PointF(33.5f, 32f), new PointF(24.5f, 32f), new PointF(22f, 24f) });
                g.DrawEllipse(ship, 27f, 23f, 4f, 4f);
            }
            float brandRight;
            using (Font title = FontOf(16f, true, false))
            {
                brandRight = 52f + g.MeasureString("Web of Star Controller", title).Width;
                DrawText(g, "Web of Star Controller", title, Main, 52f, 15f);
            }
            float firstSep = brandRight + 10f;
            using (Pen sep = new Pen(Color.FromArgb(39, 63, 84), 1f)) g.DrawLine(sep, firstSep, 14f, firstSep, 38f);

            bool showingNotice = !string.IsNullOrEmpty(notice) && DateTime.UtcNow < noticeUntil && idle;
            string statusLabel; Color statusColor;
            if (busy != null)
            {
                statusColor = Amber;
                statusLabel = busy == "start" ? "正在启动服务…" : busy == "stop" ? "正在停止服务…" : busy == "restart" ? "正在重新启动…" : busy == "attach" ? "正在载入控制中心…" : "正在检查服务…";
            }
            else if (showingNotice) { statusLabel = notice; statusColor = noticeColor; }
            else if (online) { statusLabel = "后台运行中"; statusColor = Cyan; }
            else { statusLabel = "后台未运行"; statusColor = Red; }
            float statusX = firstSep + 8f;
            using (SolidBrush halo = new SolidBrush(Color.FromArgb(45, statusColor))) g.FillEllipse(halo, statusX, 18f, 15f, 15f);
            using (SolidBrush dot = new SolidBrush(statusColor)) g.FillEllipse(dot, statusX + 3f, 21f, 9f, 9f);
            float statusRight;
            using (Font sf = FontOf(13f, true, false))
            {
                statusRight = statusX + 30f + g.MeasureString(statusLabel, sf).Width;
                DrawText(g, statusLabel, sf, statusColor, statusX + 22f, 17f);
            }

            float secondSep = statusRight + 11f;
            using (Pen sep = new Pen(Color.FromArgb(39, 63, 84), 1f)) g.DrawLine(sep, secondSep, 14f, secondSep, 38f);
            string url = online ? (snapshot.Access.Urls.Count > 0 ? snapshot.Access.Urls[0] : snapshot.Access.LocalUrl) : "等待服务启动";
            float tagX = secondSep + 13f;
            using (Font tag = FontOf(11.5f, true, false)) DrawText(g, "iPad", tag, online ? Cyan : Faint, tagX, 18f);
            using (Font uf = FontOf(14f, true, true)) DrawText(g, online ? url.Replace("http://", "") : url, uf, online ? Main : Faint, tagX + 33f, 17f);
            float right = w - 14f;
            AddButton(g, "panel", "服务面板", ref right, 80f, idle, "teal");
            AddButton(g, "restart", "重启", ref right, 56f, idle && online, "blue");
            AddButton(g, "stop", "停止", ref right, 56f, idle && online, "danger");
            AddButton(g, "start", "启动", ref right, 56f, idle && !online, "primary");
            AddButton(g, "copyUrl", "复制网址", ref right, 76f, idle && online, "normal");
        }

        private void AddButton(Graphics g, string action, string label, ref float right, float width, bool enabled, string kind)
        {
            float x = right - width; right = x - 7f;
            RectangleF r = new RectangleF(x, 10f, width, 32f); hits.Add(new StripHit { Action = action, Bounds = r, Enabled = enabled });
            Color fill, border, text;
            switch (kind)
            {
                case "primary": fill = Color.FromArgb(54, 173, 153); border = Color.FromArgb(95, 224, 203); text = Color.FromArgb(4, 32, 28); break;
                case "danger": fill = Color.FromArgb(49, 31, 38); border = Color.FromArgb(116, 70, 74); text = Color.FromArgb(238, 139, 134); break;
                case "blue": fill = Color.FromArgb(23, 40, 63); border = Color.FromArgb(58, 88, 128); text = Color.FromArgb(149, 184, 235); break;
                case "teal": fill = Color.FromArgb(17, 43, 49); border = Color.FromArgb(42, 105, 102); text = Color.FromArgb(108, 225, 209); break;
                default: fill = Color.FromArgb(21, 34, 48); border = Color.FromArgb(49, 75, 98); text = Color.FromArgb(161, 184, 200); break;
            }
            if (!enabled) { fill = Color.FromArgb(15, 24, 35); border = Color.FromArgb(30, 47, 63); text = Color.FromArgb(69, 89, 105); }
            else if (hover == action) { fill = Blend(fill, Color.White, 0.14f); border = Blend(border, Color.White, 0.15f); }
            using (GraphicsPath p = Round(r, 8f)) using (SolidBrush b = new SolidBrush(fill)) g.FillPath(b, p);
            using (GraphicsPath p = Round(r, 8f)) using (Pen pen = new Pen(border, 1f)) g.DrawPath(pen, p);
            using (Font f = FontOf(12.5f, true, false)) using (SolidBrush b = new SolidBrush(text)) g.DrawString(label, f, b, r, Mid);
        }

        private static Color Blend(Color a, Color b, float t) { return Color.FromArgb((int)(a.R + (b.R - a.R) * t), (int)(a.G + (b.G - a.G) * t), (int)(a.B + (b.B - a.B) * t)); }
    }

    /// <summary>Shown only while the backend is stopped or its embedded web view is starting.</summary>
    internal sealed class CoolPlaceholder : Control
    {
        private string title = "正在准备 Web of Star Controller";
        private string detail = "后台服务启动后，完整控制界面会自动出现在这里。";
        private Color accent = Color.FromArgb(240, 177, 99);
        public CoolPlaceholder()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            UpdateStyles(); Dock = DockStyle.Fill; BackColor = Color.FromArgb(7, 13, 20);
        }
        public void SetState(string heading, string sub, bool error) { title = heading; detail = sub; accent = error ? Color.FromArgb(239, 118, 112) : Color.FromArgb(240, 177, 99); Invalidate(); }
        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e); Graphics g = e.Graphics; float sc = DeviceDpi / 96f; if (sc <= 0) sc = 1; g.ScaleTransform(sc, sc);
            float w = ClientSize.Width / sc, h = ClientSize.Height / sc; g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
            using (LinearGradientBrush bg = new LinearGradientBrush(new RectangleF(0, 0, w, h), Color.FromArgb(9, 18, 29), Color.FromArgb(4, 9, 15), 90f)) g.FillRectangle(bg, 0, 0, w, h);
            float cx = w / 2f, cy = h / 2f - 22f;
            using (Pen ring = new Pen(Color.FromArgb(30, 85, 215, 191), 1.3f)) { g.DrawEllipse(ring, cx - 93f, cy - 93f, 186f, 186f); g.DrawEllipse(ring, cx - 68f, cy - 68f, 136f, 136f); g.DrawEllipse(ring, cx - 43f, cy - 43f, 86f, 86f); }
            using (SolidBrush glow = new SolidBrush(Color.FromArgb(24, accent))) g.FillEllipse(glow, cx - 34f, cy - 34f, 68f, 68f);
            using (Pen ship = new Pen(Color.FromArgb(180, accent), 2.2f)) { ship.LineJoin = LineJoin.Round; g.DrawPolygon(ship, new PointF[] { new PointF(cx, cy - 28f), new PointF(cx + 21f, cy - 2f), new PointF(cx + 13f, cy + 22f), new PointF(cx - 13f, cy + 22f), new PointF(cx - 21f, cy - 2f) }); g.DrawEllipse(ship, cx - 7f, cy - 7f, 14f, 14f); }
            using (Font tf = new Font("Microsoft YaHei UI", 25f, FontStyle.Bold, GraphicsUnit.Pixel)) using (SolidBrush b = new SolidBrush(Color.FromArgb(233, 242, 248))) using (StringFormat sf = new StringFormat { Alignment = StringAlignment.Center }) g.DrawString(title, tf, b, cx, cy + 116f, sf);
            using (Font df = new Font("Microsoft YaHei UI", 13.5f, FontStyle.Regular, GraphicsUnit.Pixel)) using (SolidBrush b = new SolidBrush(Color.FromArgb(143, 166, 183))) using (StringFormat sf = new StringFormat { Alignment = StringAlignment.Center }) g.DrawString(detail, df, b, cx, cy + 156f, sf);
        }
    }

    /// <summary>Full desktop client. Native WinForms manages the service; Microsoft Edge WebView2 hosts the complete web control center.</summary>
    internal sealed class IntegratedControlCenterForm : Form
    {
        [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
        [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr hwnd);
        private static readonly Color Bg = Color.FromArgb(7, 13, 20);
        private readonly string root;
        private readonly string screenshotPath;
        private readonly string verifyPath;
        private readonly string nodePath;
        private readonly ServiceStrip strip = new ServiceStrip();
        private readonly CoolPlaceholder placeholder = new CoolPlaceholder();
        private readonly WebView2 web = new WebView2();
        private readonly Timer timer = new Timer();
        private ControlCenterForm serviceWindow;
        private StatusSnapshot snapshot = new StatusSnapshot();
        private TaskCompletionSource<bool> navigation;
        private bool webReady;
        private bool webFailed;
        private bool refreshing;
        private bool initialized;
        private string busy;
        private string webError;
        private int attachedPid = -1;
        private DateTime nextProbe = DateTime.MinValue;

        public IntegratedControlCenterForm(string rootPath, string screenshotFile, string verifyFile)
        {
            root = rootPath; screenshotPath = screenshotFile; verifyPath = verifyFile; nodePath = FindNode();
            Text = "Web of Star Controller";
            ClientSize = new Size(1240, 820); MinimumSize = new Size(1180, 720); StartPosition = FormStartPosition.CenterScreen;
            BackColor = Bg; Font = new Font("Microsoft YaHei UI", 9f); AutoScaleMode = AutoScaleMode.Dpi;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            Panel host = new Panel(); host.Dock = DockStyle.Fill; host.BackColor = Bg;
            placeholder.Dock = DockStyle.Fill;
            web.Dock = DockStyle.Fill; web.Visible = false; web.DefaultBackgroundColor = Bg;
            host.Controls.Add(web); host.Controls.Add(placeholder); placeholder.BringToFront();
            Controls.Add(host); Controls.Add(strip);
            strip.ActionRequested += OnStripAction;
            Load += OnLoadAsync; FormClosed += OnClosed; timer.Interval = 250; timer.Tick += OnTick;
        }

        private async void OnLoadAsync(object sender, EventArgs e)
        {
            timer.Start(); await Task.Yield(); await InitializeAsync();
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try { int dark = 1; DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int)); DwmSetWindowAttribute(Handle, 19, ref dark, sizeof(int)); } catch { }
        }

        private void OnClosed(object sender, FormClosedEventArgs e)
        {
            timer.Stop(); timer.Dispose();
            if (serviceWindow != null && !serviceWindow.IsDisposed) serviceWindow.Close();
            try { web.Dispose(); } catch { }
        }

        private async Task InitializeAsync()
        {
            strip.SetBusy("probe"); placeholder.SetState("正在准备 Web of Star Controller", "正在初始化内嵌浏览器并检查后台服务…", false);
            await EnsureWebReadyAsync();
            await RefreshAsync();
            if (busy == "probe") busy = null;
            strip.SetBusy(null);
            if (!snapshot.Online) await ExecuteAsync("start", true);
            initialized = true;
            if (!string.IsNullOrEmpty(screenshotPath) || !string.IsNullOrEmpty(verifyPath)) await FinishSelfTestAsync();
        }

        private async Task EnsureWebReadyAsync()
        {
            if (webReady) return;
            try
            {
                string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "WebOfStarController", "WebView2");
                Directory.CreateDirectory(profile);
                CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, profile, null);
                await web.EnsureCoreWebView2Async(env);
                CoreWebView2Settings settings = web.CoreWebView2.Settings;
                settings.IsStatusBarEnabled = false; settings.AreDefaultContextMenusEnabled = true; settings.AreDevToolsEnabled = false; settings.IsZoomControlEnabled = true;
                web.CoreWebView2.NavigationCompleted += OnNavigationCompleted;
                web.CoreWebView2.NewWindowRequested += OnNewWindow;
                // The web UI is designed around a tablet/desktop canvas. On HiDPI Windows displays,
                // compensate the embedded browser zoom so the full desktop layout (including its sidebar)
                // is visible at the physical window size instead of collapsing into the narrow layout.
                double dpr = 1.0;
                try { string raw = await web.CoreWebView2.ExecuteScriptAsync("window.devicePixelRatio||1"); double.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out dpr); } catch { }
                if (dpr < 1.0) dpr = 1.0;
                double zoom = Math.Min(1.0, (1240.0 / dpr) / 1100.0);
                if (zoom < 0.55) zoom = 0.55;
                web.ZoomFactor = zoom;
                webReady = true; webFailed = false; webError = null;
            }
            catch (Exception ex)
            {
                webReady = false; webFailed = true; webError = ex.Message;
                placeholder.SetState("内嵌浏览器无法启动", "请确认系统已安装 Microsoft Edge WebView2 Runtime。可使用「服务面板」查看后台状态。", true);
                strip.Notify("WebView2 初始化失败", true);
            }
        }

        private void OnNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            TaskCompletionSource<bool> pending = navigation; if (pending != null) pending.TrySetResult(e.IsSuccess);
        }

        private void OnNewWindow(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
            try { if (!string.IsNullOrEmpty(e.Uri)) Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true }); } catch { }
        }

        private static string FindNode()
        {
            string env = Environment.GetEnvironmentVariable("NODE_EXE"); if (!string.IsNullOrEmpty(env) && File.Exists(env)) return env;
            foreach (string part in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';'))
            {
                try { string dir = part.Trim().Trim('"'); if (dir.Length == 0) continue; string c = Path.Combine(dir, "node.exe"); if (File.Exists(c)) return c; } catch { }
            }
            string[] guesses = new string[] { Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "nodejs", "node.exe"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "nodejs", "node.exe") };
            foreach (string g in guesses) if (File.Exists(g)) return g;
            return null;
        }

        private void OnTick(object sender, EventArgs e)
        {
            strip.Invalidate();
            if (!initialized || refreshing || busy != null || DateTime.UtcNow < nextProbe) return;
            nextProbe = DateTime.UtcNow.AddSeconds(2);
            BeginTask(RefreshAsync());
        }

        private async void BeginTask(Task task)
        {
            try { await task; } catch (Exception ex) { strip.Notify("后台刷新失败：" + Short(ex.Message), true); }
        }

        private async Task RefreshAsync()
        {
            if (refreshing) return;
            refreshing = true;
            try
            {
                snapshot = await Task.Run(delegate { return Probe(); });
                strip.SetSnapshot(snapshot);
                if (!snapshot.Online)
                {
                    attachedPid = -1; web.Visible = false; placeholder.Visible = true;
                    if (busy == null) placeholder.SetState(snapshot.Error != null && snapshot.Error.Length > 0 ? "后台服务需要检查" : "后台服务已停止", snapshot.Error != null && snapshot.Error.Length > 0 ? snapshot.Error : "点击上方「启动」即可恢复；重启后完整控制中心会自动载入。", snapshot.Error != null && snapshot.Error.Length > 0);
                    return;
                }
                if (attachedPid == snapshot.Access.Pid && webReady) return;
                if (!webReady)
                {
                    placeholder.Visible = true; web.Visible = false;
                    if (webFailed) strip.Notify("WebView2 不可用，可打开服务面板", true);
                    return;
                }
                await AttachAsync(snapshot.Access);
            }
            finally { refreshing = false; }
        }

        private async Task AttachAsync(AccessInfo access)
        {
            strip.SetBusy("attach"); placeholder.SetState("正在载入完整控制中心", "正在直接连接本机后台，并载入飞船、控制、船员与设置页面…", false);
            web.Visible = true; placeholder.Visible = false;
            try
            {
                navigation = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
                attachedPid = access.Pid;
                web.CoreWebView2.Navigate(access.LocalUrl + "/");
                Task done = await Task.WhenAny(navigation.Task, Task.Delay(10000));
                if (done != navigation.Task || !navigation.Task.Result) throw new InvalidOperationException("页面载入超时或导航失败");
                strip.SetBusy(null);
            }
            catch (Exception ex)
            {
                attachedPid = -1; web.Visible = false; placeholder.Visible = true;
                placeholder.SetState("内嵌控制中心载入失败", Short(ex.Message), true); strip.Notify("控制中心载入失败：" + Short(ex.Message), true);
            }
            finally { if (busy == "attach") busy = null; strip.SetBusy(busy); }
        }

        private StatusSnapshot Probe()
        {
            StatusSnapshot s = new StatusSnapshot();
            try
            {
                string file = Path.Combine(root, ".runtime", "access.json"); AccessInfo a = null; string json = null;
                if (File.Exists(file)) json = File.ReadAllText(file, Encoding.UTF8);
                if (!string.IsNullOrEmpty(json))
                {
                    a = new AccessInfo(); Match m = Regex.Match(json, "\"pid\"\\s*:\\s*(\\d+)"); if (m.Success) a.Pid = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
                    m = Regex.Match(json, "\"port\"\\s*:\\s*(\\d+)"); a.Port = m.Success ? int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : 8787;
                    m = Regex.Match(json, "\"localUrl\"\\s*:\\s*\"([^\"]+)\""); a.LocalUrl = m.Success ? m.Groups[1].Value : "http://127.0.0.1:" + a.Port;
                    m = Regex.Match(json, "\"urls\"\\s*:\\s*\\[(.*?)\\]", RegexOptions.Singleline); if (m.Success) foreach (Match u in Regex.Matches(m.Groups[1].Value, "\"(http://[^\"]+)\"")) a.Urls.Add(u.Groups[1].Value);
                }
                int port = a != null && a.Port > 0 ? a.Port : 8787; int pid;
                if (!Health(port, out pid)) { s.Error = "后台服务未响应，可点击「启动」恢复。"; return s; }
                // access.json may be missing or stale while a healthy service is still listening (for example after an interrupted stop). Rediscover from the live service.
                if (a == null || a.Pid != pid)
                {
                    a = new AccessInfo { Pid = pid, Port = port, LocalUrl = "http://127.0.0.1:" + port };
                    string cfg = FetchText(port, "/api/config");
                    if (!string.IsNullOrEmpty(cfg))
                    {
                        Match lm = Regex.Match(cfg, "\"localUrl\"\\s*:\\s*\"([^\"]+)\""); if (lm.Success) a.LocalUrl = lm.Groups[1].Value;
                        Match um = Regex.Match(cfg, "\"lanUrls\"\\s*:\\s*\\[(.*?)\\]", RegexOptions.Singleline); if (um.Success) foreach (Match u in Regex.Matches(um.Groups[1].Value, "\"(http://[^\"]+)\"")) a.Urls.Add(u.Groups[1].Value);
                    }
                }
                s.Access = a; s.Online = true;
            }
            catch (Exception ex) { s.Error = "读取后台状态失败：" + Short(ex.Message); }
            return s;
        }

        private static string FetchText(int port, string route)
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + route); req.Proxy = null; req.Timeout = 900; req.ReadWriteTimeout = 900; req.KeepAlive = false;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse()) using (StreamReader r = new StreamReader(resp.GetResponseStream(), Encoding.UTF8)) return r.ReadToEnd();
            }
            catch { return null; }
        }

        private static bool Health(int port, out int pid)
        {
            pid = 0;
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/health"); req.Proxy = null; req.Timeout = 850; req.ReadWriteTimeout = 850; req.KeepAlive = false;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse()) using (StreamReader r = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    string body = r.ReadToEnd(); Match m = Regex.Match(body, "\"pid\"\\s*:\\s*(\\d+)");
                    return body.Contains("\"ok\":true") && m.Success && int.TryParse(m.Groups[1].Value, out pid);
                }
            }
            catch { return false; }
        }

        private void OnStripAction(string action)
        {
            if (string.IsNullOrEmpty(action) || busy != null) return;
            switch (action)
            {
                case "copyUrl": CopyUrl(); break;
                case "start": BeginOperation(ExecuteAsync("start", false)); break;
                case "stop": BeginOperation(ExecuteAsync("stop", false)); break;
                case "restart": BeginOperation(RestartAsync()); break;
                case "panel": OpenServicePanel(); break;
            }
        }

        private async void BeginOperation(Task task) { try { await task; } catch (Exception ex) { strip.Notify("操作失败：" + Short(ex.Message), true); } }

        private void CopyUrl()
        {
            if (!snapshot.Online || snapshot.Access == null) return;
            string url = snapshot.Access.Urls.Count > 0 ? snapshot.Access.Urls[0] : snapshot.Access.LocalUrl;
            if (SetClipboard(url)) strip.Notify("已复制访问网址", false);
        }

        private bool SetClipboard(string text)
        {
            for (int i = 0; i < 4; i++)
            {
                try { Clipboard.SetText(text); return true; }
                catch (ExternalException) { System.Threading.Thread.Sleep(35); }
            }
            strip.Notify("剪贴板正忙，请稍后再试", true); return false;
        }

        private void OpenServicePanel()
        {
            try
            {
                if (serviceWindow == null || serviceWindow.IsDisposed) { serviceWindow = new ControlCenterForm(root, null); serviceWindow.Show(); }
                else { if (serviceWindow.WindowState == FormWindowState.Minimized) serviceWindow.WindowState = FormWindowState.Normal; serviceWindow.Activate(); }
            }
            catch (Exception ex) { strip.Notify("服务面板打开失败：" + Short(ex.Message), true); }
        }

        private async Task RestartAsync()
        {
            if (busy != null) return;
            BeginBusy("restart", "正在重新启动后台服务…", "重启期间控制界面会暂时隐藏，完成后自动重新载入。", false);
            CommandResult stop = await Task.Run(delegate { return RunNode("stop"); });
            busy = "start"; strip.SetBusy(busy); placeholder.SetState("正在重新启动后台服务", "正在刷新局域网地址并重新载入控制中心，请稍候…", false);
            CommandResult start = await Task.Run(delegate { return RunNode("start"); });
            busy = null; strip.SetBusy(null); attachedPid = -1;
            if (start.ExitCode != 0) { placeholder.SetState("后台重启失败", Failure(start), true); strip.Notify("重启失败：" + Short(Failure(start)), true); }
            else strip.Notify("后台已重新启动", false);
            nextProbe = DateTime.UtcNow.AddSeconds(2); await RefreshAsync();
        }

        private async Task ExecuteAsync(string command, bool automatic)
        {
            if (busy != null) return;
            BeginBusy(command, command == "start" ? "正在启动后台服务…" : "正在停止后台服务…", command == "start" ? "正在准备访问地址，随后会自动打开完整控制中心。" : "正在安全停止 Node 后台进程，网页与 iPad 连接将暂时不可用。", false);
            CommandResult result = await Task.Run(delegate { return RunNode(command); });
            busy = null; strip.SetBusy(null);
            if (result.ExitCode != 0)
            {
                placeholder.SetState("后台操作失败", Failure(result), true); strip.Notify("操作失败，请打开服务面板", true);
            }
            else if (command == "stop") { attachedPid = -1; placeholder.SetState("后台服务已停止", "点击上方「启动」重新运行；后台停止期间 iPad 也无法访问控制中心。", false); strip.Notify("后台服务已停止", false); }
            else strip.Notify(automatic ? "后台已自动启动" : "后台服务已启动", false);
            nextProbe = DateTime.UtcNow.AddSeconds(2); await RefreshAsync();
        }

        private void BeginBusy(string value, string heading, string detail, bool error)
        {
            busy = value; strip.SetBusy(value); attachedPid = -1; web.Visible = false; placeholder.Visible = true; placeholder.SetState(heading, detail, error);
        }

        private static string Failure(CommandResult r)
        {
            string detail = (r.Error ?? "").Trim(); if (detail.Length == 0) detail = (r.Output ?? "").Trim(); detail = Regex.Replace(detail, "\\s+", " "); if (detail.Length > 200) detail = detail.Substring(detail.Length - 200);
            return "退出码 " + r.ExitCode + "：" + detail;
        }

        private CommandResult RunNode(string command)
        {
            if (string.IsNullOrEmpty(nodePath)) return new CommandResult { ExitCode = 127, Error = "未找到 node.exe，请安装 Node.js 22+ 或设置 NODE_EXE。" };
            string script = Path.Combine(root, "scripts", "background.mjs"); if (!File.Exists(script)) return new CommandResult { ExitCode = 2, Error = "缺少 scripts\\background.mjs" };
            ProcessStartInfo psi = new ProcessStartInfo(nodePath, "\"" + script + "\" " + command) { WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8 };
            using (Process p = Process.Start(psi))
            {
                string output = p.StandardOutput.ReadToEnd(); string error = p.StandardError.ReadToEnd(); p.WaitForExit();
                return new CommandResult { ExitCode = p.ExitCode, Output = output, Error = error };
            }
        }

        private static string Short(string value) { if (string.IsNullOrEmpty(value)) return ""; value = Regex.Replace(value, "\\s+", " ").Trim(); return value.Length > 80 ? value.Substring(0, 80) + "…" : value; }

        // ---------- automated desktop verification ----------
        private async Task FinishSelfTestAsync()
        {
            await WaitForWebShellAsync(10000);
            await Task.Delay(1000);
            if (!string.IsNullOrEmpty(verifyPath)) await WriteVerificationAsync();
            if (!string.IsNullOrEmpty(screenshotPath)) await CaptureWindowAsync();
            Close();
        }

        private async Task WaitForWebShellAsync(int timeoutMs)
        {
            if (!webReady) return;
            DateTime until = DateTime.UtcNow.AddMilliseconds(timeoutMs);
            while (DateTime.UtcNow < until)
            {
                try
                {
                    string r = await web.CoreWebView2.ExecuteScriptAsync("(function(){var a=document.getElementById('appShell'),c=document.getElementById('connectScreen');return !!((a&&!a.hidden)||(c&&!c.hidden));})()");
                    if (r == "true") return;
                }
                catch { }
                await Task.Delay(180);
            }
        }

        private async Task WriteVerificationAsync()
        {
            try
            {
                string path = Path.GetFullPath(verifyPath); string dir = Path.GetDirectoryName(path); if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                string page = "null";
                if (webReady)
                {
                    string js = "(function(){var a=document.getElementById('appShell'),c=document.getElementById('connectScreen'),l=document.getElementById('lockScreen');return {title:document.title,appVisible:!!(a&&!a.hidden),connectVisible:!!(c&&!c.hidden),lockVisible:!!(l&&!l.hidden),nav:Array.prototype.map.call(document.querySelectorAll('.nav-item'),function(n){return n.textContent.trim()}),vehicle:(document.querySelector('.vehicle-name')||{}).textContent||null,status:(document.getElementById('statusText')||{}).textContent||null,actions:document.querySelectorAll('[data-action]').length,width:innerWidth,height:innerHeight};})()";
                    page = await web.CoreWebView2.ExecuteScriptAsync(js);
                }
                string json = "{\"webReady\":" + (webReady ? "true" : "false") + ",\"webError\":\"" + Escape(webError) + "\",\"attachedPid\":" + attachedPid + ",\"backendOnline\":" + (snapshot.Online ? "true" : "false") + ",\"url\":\"" + Escape(snapshot.Online && snapshot.Access != null ? snapshot.Access.LocalUrl : "") + "\",\"page\":" + page + "}";
                File.WriteAllText(path, json, new UTF8Encoding(false));
            }
            catch { }
        }

        private static string Escape(string s) { return (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", " ").Replace("\n", " "); }

        private async Task CaptureWindowAsync()
        {
            bool captured = false;
            try
            {
                string path = Path.GetFullPath(screenshotPath); string dir = Path.GetDirectoryName(path); if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                // Automated preview capture: make our own window topmost and foreground before sampling the screen.
                TopMost = true; Show(); Activate(); BringToTopMost(); await Task.Delay(650);
                Rectangle b = Bounds;
                using (Bitmap bmp = new Bitmap(b.Width, b.Height, PixelFormat.Format32bppArgb))
                {
                    using (Graphics g = Graphics.FromImage(bmp)) g.CopyFromScreen(b.Location, Point.Empty, b.Size, CopyPixelOperation.SourceCopy);
                    bmp.Save(path, ImageFormat.Png);
                }
                captured = true;
            }
            catch { }
            if (!captured)
            {
                try
                {
                    if (webReady)
                    {
                        string path = Path.GetFullPath(screenshotPath); using (FileStream fs = File.Create(path)) web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, fs).GetAwaiter().GetResult();
                    }
                    else Environment.ExitCode = 2;
                }
                catch { Environment.ExitCode = 2; }
            }
        }

        private void BringToTopMost()
        {
            try { BringWindowToTop(Handle); SetForegroundWindow(Handle); } catch { }
        }
    }
}
