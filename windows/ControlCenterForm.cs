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

namespace WebOfStarController.Desktop
{
    internal sealed class AccessInfo
    {
        public int Pid;
        public int Port;
        public string LocalUrl;
        public string StartedAt;
        public List<string> Urls = new List<string>();
    }

    internal sealed class StatusSnapshot
    {
        public bool Online;
        public AccessInfo Access;
        public string Error;
    }

    internal sealed class ButtonZone
    {
        public string Action;
        public string Label;
        public RectangleF Bounds;
        public bool Enabled;
        public string Kind;
        public ButtonZone(string action, string label, RectangleF bounds, bool enabled, string kind)
        {
            Action = action; Label = label; Bounds = bounds; Enabled = enabled; Kind = kind;
        }
    }

    internal sealed class CommandResult
    {
        public int ExitCode;
        public string Output;
        public string Error;
    }

    internal sealed class DashboardSurface : Control
    {
        private static readonly Color BgTop = Color.FromArgb(8, 17, 27);
        private static readonly Color BgBottom = Color.FromArgb(4, 9, 15);
        private static readonly Color PanelTop = Color.FromArgb(17, 31, 47);
        private static readonly Color PanelBottom = Color.FromArgb(9, 18, 29);
        private static readonly Color Line = Color.FromArgb(37, 58, 78);
        private static readonly Color TextMain = Color.FromArgb(233, 242, 248);
        private static readonly Color TextDim = Color.FromArgb(143, 166, 183);
        private static readonly Color TextFaint = Color.FromArgb(95, 118, 135);
        private static readonly Color Cyan = Color.FromArgb(85, 215, 191);
        private static readonly Color CyanBright = Color.FromArgb(125, 239, 219);
        private static readonly Color Amber = Color.FromArgb(240, 177, 99);
        private static readonly Color Red = Color.FromArgb(239, 118, 112);
        private static readonly Color Blue = Color.FromArgb(111, 159, 232);

        private readonly List<ButtonZone> zones = new List<ButtonZone>();
        private string hoverAction = null;
        private StatusSnapshot snapshot = new StatusSnapshot();
        private string busy = null;
        private string message = "后台服务在独立的隐藏进程中运行，关闭本面板不会停止它。";
        private bool messageError = false;

        public event Action<string> ActionRequested;

        public StatusSnapshot Snapshot { get { return snapshot; } }
        public string Busy { get { return busy; } }

        public DashboardSurface()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
            UpdateStyles();
            Dock = DockStyle.Fill;
            BackColor = BgTop;
            Cursor = Cursors.Default;
            TabStop = true;
        }

        public void SetStatus(StatusSnapshot value) { snapshot = value ?? new StatusSnapshot(); Invalidate(); }
        public void SetBusy(string value) { busy = value; Invalidate(); }
        public void SetMessage(string text, bool error) { message = text ?? ""; messageError = error; Invalidate(); }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            string found = null;
            foreach (ButtonZone zone in zones)
            {
                if (zone.Enabled && zone.Bounds.Contains(e.Location)) { found = zone.Action; break; }
            }
            if (found != hoverAction)
            {
                hoverAction = found;
                Cursor = found == null ? Cursors.Default : Cursors.Hand;
                Invalidate();
            }
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            if (hoverAction != null) { hoverAction = null; Cursor = Cursors.Default; Invalidate(); }
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            Focus();
            if (e.Button != MouseButtons.Left || busy != null) return;
            foreach (ButtonZone zone in zones)
            {
                if (zone.Enabled && zone.Bounds.Contains(e.Location))
                {
                    if (ActionRequested != null) ActionRequested(zone.Action);
                    return;
                }
            }
        }

        private static GraphicsPath RoundRect(RectangleF r, float radius)
        {
            float d = Math.Min(radius * 2f, Math.Min(r.Width, r.Height));
            GraphicsPath p = new GraphicsPath();
            if (d <= 0.1f) { p.AddRectangle(r); return p; }
            p.AddArc(r.X, r.Y, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        private static GraphicsPath RoundRect(float x, float y, float w, float h, float r)
        {
            return RoundRect(new RectangleF(x, y, w, h), r);
        }

        private static Color Alpha(Color c, int a) { return Color.FromArgb(a, c.R, c.G, c.B); }
        private static Font F(string family, float px, FontStyle style) { return new Font(family, px, style, GraphicsUnit.Pixel); }
        private static readonly StringFormat Near = new StringFormat(StringFormat.GenericTypographic);
        private static readonly StringFormat Center = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };

        private new void Text(Graphics g, string text, Font font, Color color, float x, float y)
        {
            using (SolidBrush b = new SolidBrush(color)) g.DrawString(text, font, b, x, y, Near);
        }

        private void TextCentered(Graphics g, string text, Font font, Color color, RectangleF rect)
        {
            using (SolidBrush b = new SolidBrush(color)) g.DrawString(text, font, b, rect, Center);
        }

        private static string FormatUptime(string startedAt)
        {
            DateTimeOffset started;
            if (string.IsNullOrEmpty(startedAt) || !DateTimeOffset.TryParse(startedAt, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out started)) return "—";
            TimeSpan span = DateTimeOffset.UtcNow - started;
            if (span.TotalSeconds < 0) span = TimeSpan.Zero;
            if (span.TotalDays >= 1) return ((int)span.TotalDays) + " 天 " + span.Hours + " 小时";
            if (span.TotalHours >= 1) return ((int)span.TotalHours) + " 小时 " + span.Minutes + " 分";
            if (span.TotalMinutes >= 1) return ((int)span.TotalMinutes) + " 分 " + span.Seconds + " 秒";
            return "刚刚启动";
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            Graphics g = e.Graphics;
            float scale = DeviceDpi / 96f;
            if (scale <= 0f) scale = 1f;
            g.SurfaceRemark();
            g.ScaleTransform(scale, scale);
            float w = ClientSize.Width / scale;
            float h = ClientSize.Height / scale;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
            zones.Clear();

            // Backdrop
            using (LinearGradientBrush bg = new LinearGradientBrush(new RectangleF(0, 0, w, h), BgTop, BgBottom, 90f)) g.FillRectangle(bg, 0, 0, w, h);
            using (SolidBrush glow = new SolidBrush(Alpha(Cyan, 10))) g.FillEllipse(glow, w - 390, -220, 530, 390);
            using (SolidBrush glow2 = new SolidBrush(Alpha(Blue, 7))) g.FillEllipse(glow2, -250, h - 240, 560, 380);

            // Header brand
            DrawBrand(g, 32f, 25f);
            using (Font title = F("Microsoft YaHei UI", 22f, FontStyle.Bold)) Text(g, "Web of Star Controller", title, TextMain, 94f, 25f);
            using (Font sub = F("Microsoft YaHei UI", 12f, FontStyle.Regular)) Text(g, "Windows 集成控制面板  ·  非官方社区项目", sub, TextFaint, 95f, 55f);

            bool online = snapshot != null && snapshot.Online;
            bool error = snapshot != null && !string.IsNullOrEmpty(snapshot.Error) && !online;
            string pillLabel = busy == "start" ? "正在启动" : busy == "stop" ? "正在停止" : busy == "restart" ? "正在重启" : online ? "后台运行中" : "服务已停止";
            Color pillColor = busy != null ? Amber : online ? Cyan : error ? Red : TextDim;
            RectangleF pill = new RectangleF(w - 32f - 142f, 32f, 142f, 36f);
            using (GraphicsPath p = RoundRect(pill, 18f)) using (SolidBrush fill = new SolidBrush(Alpha(pillColor, 20))) g.FillPath(fill, p);
            using (GraphicsPath p = RoundRect(pill, 18f)) using (Pen border = new Pen(Alpha(pillColor, 92), 1f)) g.DrawPath(border, p);
            using (SolidBrush dot = new SolidBrush(pillColor)) g.FillEllipse(dot, pill.X + 15f, pill.Y + 13.5f, 9f, 9f);
            using (SolidBrush halo = new SolidBrush(Alpha(pillColor, 48))) g.FillEllipse(halo, pill.X + 11.5f, pill.Y + 10f, 16f, 16f);
            using (SolidBrush dot = new SolidBrush(pillColor)) g.FillEllipse(dot, pill.X + 15f, pill.Y + 13.5f, 9f, 9f);
            using (Font pf = F("Microsoft YaHei UI", 14f, FontStyle.Bold)) TextCentered(g, pillLabel, pf, pillColor, new RectangleF(pill.X + 31f, pill.Y, pill.Width - 38f, pill.Height));

            // URL hero card
            float margin = 32f, cardW = w - margin * 2f, cardY = 105f, cardH = 250f;
            RectangleF card = new RectangleF(margin, cardY, cardW, cardH);
            using (GraphicsPath p = RoundRect(card, 20f)) using (LinearGradientBrush fill = new LinearGradientBrush(card, PanelTop, PanelBottom, 112f)) g.FillPath(fill, p);
            using (GraphicsPath p = RoundRect(card, 20f)) using (Pen border = new Pen(Color.FromArgb(51, 82, 107), 1.2f)) g.DrawPath(border, p);
            // faint telemetry-grid decoration clipped to card
            using (GraphicsPath clip = RoundRect(card, 20f))
            {
                GraphicsState saved = g.Save();
                g.SetClip(clip);
                using (Pen grid = new Pen(Alpha(Blue, 12), 1f))
                {
                    for (float gy = cardY + 31f; gy < cardY + cardH; gy += 32f) g.DrawLine(grid, margin, gy, margin + cardW, gy);
                }
                using (Pen orbit = new Pen(Alpha(Cyan, 17), 1.2f))
                {
                    g.DrawEllipse(orbit, w - 214f, cardY + 37f, 136f, 136f);
                    g.DrawEllipse(orbit, w - 188f, cardY + 63f, 84f, 84f);
                }
                using (SolidBrush core = new SolidBrush(Alpha(Cyan, 34))) g.FillEllipse(core, w - 155f, cardY + 97f, 18f, 18f);
                g.Restore(saved);
            }

            string mainUrl = online ? ((snapshot.Access.Urls != null && snapshot.Access.Urls.Count > 0) ? snapshot.Access.Urls[0] : snapshot.Access.LocalUrl) : busy != null ? "正在启动后台服务…" : "服务未运行";
            bool hasLan = online && snapshot.Access.Urls != null && snapshot.Access.Urls.Count > 0;
            Color labelColor = online ? Cyan : busy != null ? Amber : TextDim;
            using (Font label = F("Microsoft YaHei UI", 12.5f, FontStyle.Bold)) Text(g, online ? (hasLan ? "iPad 局域网访问网址  ·  已就绪" : "本机访问网址  ·  未发现局域网地址") : busy != null ? "正在准备访问网址" : "iPad 访问网址", label, labelColor, margin + 27f, cardY + 20f);
            using (Font urlFont = F(online ? "Consolas" : "Microsoft YaHei UI", online ? 34f : 28f, FontStyle.Bold)) Text(g, mainUrl, urlFont, online ? TextMain : TextDim, margin + 26f, cardY + 43f);
            using (Font note = F("Microsoft YaHei UI", 12.5f, FontStyle.Regular)) Text(g, online ? (hasLan ? "请让 iPad 与这台电脑连接同一 Wi-Fi，然后用 Safari 打开上方网址。" : "电脑可正常访问；请接入 Wi-Fi 或以太网后重启服务以生成 iPad 地址。") : busy != null ? "后台进程正在启动，网址会自动显示，无需刷新。" : "点击下方「启动服务」，网址会自动出现在这里。", note, TextDim, margin + 28f, cardY + 96f);

            using (Pen sep = new Pen(Color.FromArgb(34, 59, 82), 1f)) g.DrawLine(sep, margin + 26f, cardY + 137f, margin + cardW - 26f, cardY + 137f);
            using (Font modeLabel = F("Microsoft YaHei UI", 12f, FontStyle.Bold)) Text(g, "访问方式", modeLabel, TextDim, margin + 28f, cardY + 153f);
            using (Font modeFont = F("Microsoft YaHei UI", 23f, FontStyle.Bold)) Text(g, online ? "局域网直连" : "等待服务启动", modeFont, online ? CyanBright : TextFaint, margin + 27f, cardY + 174f);

            using (Font localLabel = F("Microsoft YaHei UI", 12f, FontStyle.Regular)) Text(g, "电脑本机打开", localLabel, TextDim, margin + 385f, cardY + 153f);
            using (Font localFont = F("Consolas", 17f, FontStyle.Bold)) Text(g, online ? snapshot.Access.LocalUrl : "http://127.0.0.1:8787", localFont, online ? CyanBright : TextFaint, margin + 384f, cardY + 174f);
            using (Font hint = F("Microsoft YaHei UI", 11.5f, FontStyle.Regular)) Text(g, "同一 Wi-Fi 的设备可直接打开网址，无需输入访问码", hint, TextFaint, margin + 28f, cardY + 207f);

            // Action buttons
            float bY = cardY + cardH + 25f, bH = 52f;
            bool idle = busy == null;
            AddButton(g, "start", busy == "start" ? "正在启动…" : "启动服务", margin, bY, 150f, bH, idle && !online, "primary");
            AddButton(g, "stop", busy == "stop" ? "正在停止…" : "停止服务", margin + 164f, bY, 150f, bH, idle && online, "danger");
            AddButton(g, "restart", busy == "restart" ? "正在重启…" : "重新启动", margin + 328f, bY, 164f, bH, idle, "blue");
            AddButton(g, "logs", "日志目录", margin + 506f, bY, 128f, bH, idle, "ghost");
            AddButton(g, "open", "在浏览器中打开", w - margin - 186f, bY, 186f, bH, idle && online, "teal");

            // Details card
            float dY = bY + bH + 23f, dH = 162f;
            RectangleF details = new RectangleF(margin, dY, cardW, dH);
            using (GraphicsPath p = RoundRect(details, 18f)) using (SolidBrush fill = new SolidBrush(Color.FromArgb(177, 12, 23, 36))) g.FillPath(fill, p);
            using (GraphicsPath p = RoundRect(details, 18f)) using (Pen border = new Pen(Color.FromArgb(39, 64, 85), 1f)) g.DrawPath(border, p);
            using (Font dt = F("Microsoft YaHei UI", 12.5f, FontStyle.Bold)) Text(g, "后台服务状态", dt, TextDim, margin + 25f, dY + 17f);
            using (Font live = F("Microsoft YaHei UI", 11.5f, FontStyle.Regular)) Text(g, busy == null ? "每 2 秒自动检查" : "正在执行后台操作…", live, busy != null ? Amber : TextFaint, margin + 142f, dY + 18f);

            float vx = margin + 26f, vy = dY + 48f;
            DrawMetric(g, vx, vy, "运行状态", busy != null ? "处理中" : online ? "运行中" : error ? "检查失败" : "已停止", busy != null ? Amber : online ? Cyan : error ? Red : TextDim, 186f);
            DrawMetric(g, vx + 190f, vy, "后台进程 PID", online ? snapshot.Access.Pid.ToString(CultureInfo.InvariantCulture) : "—", online ? TextMain : TextFaint, 156f);
            DrawMetric(g, vx + 350f, vy, "本次运行时间", online ? FormatUptime(snapshot.Access.StartedAt) : "—", online ? TextMain : TextFaint, 204f);
            DrawMetric(g, vx + 558f, vy, "服务端口", online ? snapshot.Access.Port.ToString(CultureInfo.InvariantCulture) : "8787", online ? TextMain : TextFaint, 150f);

            using (Pen sep = new Pen(Color.FromArgb(29, 51, 70), 1f)) g.DrawLine(sep, margin + 26f, dY + 110f, margin + cardW - 26f, dY + 110f);
            Color msgColor = busy != null ? Amber : messageError ? Red : online ? TextDim : error ? Red : Amber;
            using (SolidBrush sd = new SolidBrush(msgColor)) g.FillEllipse(sd, margin + 27f, dY + 130f, 6f, 6f);
            using (Font mf = F("Microsoft YaHei UI", 12.5f, FontStyle.Regular)) Text(g, message ?? "", mf, msgColor, margin + 42f, dY + 123f);

            // Footer
            float fy = dY + dH + 22f;
            if (fy > h - 21f) fy = h - 21f;
            using (Font ft = F("Microsoft YaHei UI", 11f, FontStyle.Regular)) Text(g, "Web of Star Controller v1.0.0  ·  SDK 5.0.4  ·  非官方社区项目", ft, TextFaint, margin, fy);
            string rightFoot = "关闭面板不停止后台服务";
            Font rf = F("Microsoft YaHei UI", 11f, FontStyle.Regular);
            SizeF sz = g.MeasureString(rightFoot, rf, 1000, Near);
            using (Font f = rf) Text(g, rightFoot, f, TextFaint, w - margin - sz.Width, fy);
        }

        private void DrawMetric(Graphics g, float x, float y, string label, string value, Color color, float width)
        {
            using (Font lf = F("Microsoft YaHei UI", 11.5f, FontStyle.Regular)) Text(g, label, lf, TextFaint, x, y);
            using (Font vf = F("Microsoft YaHei UI", 19f, FontStyle.Bold)) Text(g, value, vf, color, x - 1f, y + 20f);
        }

        private void DrawBrand(Graphics g, float x, float y)
        {
            RectangleF r = new RectangleF(x, y, 48f, 48f);
            using (GraphicsPath p = RoundRect(r, 14f)) using (LinearGradientBrush fill = new LinearGradientBrush(r, Color.FromArgb(24, 63, 77), Color.FromArgb(10, 27, 40), 135f)) g.FillPath(fill, p);
            using (GraphicsPath p = RoundRect(r, 14f)) using (Pen border = new Pen(Alpha(Cyan, 100), 1.2f)) g.DrawPath(border, p);
            using (GraphicsPath ship = new GraphicsPath())
            {
                PointF[] pts = new PointF[] { new PointF(x + 24f, y + 8f), new PointF(x + 34f, y + 21f), new PointF(x + 36f, y + 30f), new PointF(x + 31f, y + 37f), new PointF(x + 17f, y + 37f), new PointF(x + 12f, y + 30f), new PointF(x + 14f, y + 21f) };
                ship.AddPolygon(pts);
                using (SolidBrush fill = new SolidBrush(Alpha(Cyan, 24))) g.FillPath(fill, ship);
                using (Pen outline = new Pen(CyanBright, 1.8f)) { outline.LineJoin = LineJoin.Round; g.DrawPath(outline, ship); }
            }
            using (Pen ring = new Pen(Cyan, 1.8f)) g.DrawEllipse(ring, x + 20.5f, y + 23.5f, 7f, 7f);
            using (Pen amber = new Pen(Amber, 1.8f)) { amber.StartCap = LineCap.Round; amber.EndCap = LineCap.Round; g.DrawLine(amber, x + 24f, y + 40f, x + 24f, y + 44f); g.DrawLine(amber, x + 19f, y + 40f, x + 29f, y + 40f); }
        }

        private void AddButton(Graphics g, string action, string label, float x, float y, float w, float h, bool enabled, string kind)
        {
            RectangleF r = new RectangleF(x, y, w, h);
            zones.Add(new ButtonZone(action, label, r, enabled, kind));
            bool hover = enabled && hoverAction == action;
            Color fill, border, text;
            switch (kind)
            {
                case "primary": fill = Color.FromArgb(77, 213, 188); border = Color.FromArgb(120, 243, 221); text = Color.FromArgb(4, 35, 30); break;
                case "danger": fill = Color.FromArgb(55, 34, 39); border = Color.FromArgb(135, 78, 79); text = Color.FromArgb(245, 140, 134); break;
                case "blue": fill = Color.FromArgb(24, 42, 65); border = Color.FromArgb(63, 96, 137); text = Color.FromArgb(154, 188, 238); break;
                case "teal": fill = Color.FromArgb(15, 45, 48); border = Color.FromArgb(43, 111, 104); text = Color.FromArgb(107, 230, 212); break;
                default: fill = Color.FromArgb(255, 17, 29, 43); border = Color.FromArgb(54, 82, 104); text = Color.FromArgb(157, 179, 195); break;
            }
            if (!enabled) { fill = Color.FromArgb(15, 24, 35); border = Color.FromArgb(31, 48, 64); text = Color.FromArgb(77, 98, 114); }
            else if (hover) { fill = Blend(fill, Color.White, kind == "primary" ? 0.12f : 0.16f); border = Blend(border, Color.White, 0.18f); }
            if (busy != null && ((busy == "start" && action == "start") || (busy == "stop" && action == "stop") || (busy == "restart" && action == "restart"))) { fill = Color.FromArgb(61, 48, 29); border = Color.FromArgb(150, 112, 67); text = Amber; }
            using (GraphicsPath p = RoundRect(r, 12f)) using (SolidBrush b = new SolidBrush(fill)) g.FillPath(b, p);
            using (GraphicsPath p = RoundRect(r, 12f)) using (Pen pen = new Pen(border, 1.2f)) g.DrawPath(pen, p);
            using (Font f = F("Microsoft YaHei UI", 14f, FontStyle.Bold)) TextCentered(g, label, f, text, r);
        }

        private static Color Blend(Color a, Color b, float t)
        {
            return Color.FromArgb((int)(a.A + (b.A - a.A) * t), (int)(a.R + (b.R - a.R) * t), (int)(a.G + (b.G - a.G) * t), (int)(a.B + (b.B - a.B) * t));
        }
    }

    internal static class GraphicsExt
    {
        // Keeps the drawing path explicit and readable; GDI+ is fully capable of the text/gradient work used here.
        public static void SurfaceRemark(this Graphics g) { }
    }

    internal sealed class ControlCenterForm : Form
    {
        [DllImport("user32.dll")] private static extern bool SetProcessDPIAware();
        [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        private readonly string root;
        private readonly string screenshotPath;
        private readonly DashboardSurface surface = new DashboardSurface();
        private readonly Timer timer = new Timer();
        private readonly string nodePath;
        private bool refreshing;
        private DateTime nextProbe = DateTime.MinValue;
        private bool initialized;

        public ControlCenterForm(string rootPath, string screenshotFile)
        {
            root = rootPath; screenshotPath = screenshotFile; nodePath = FindNode();
            Text = "Web of Star Controller — Windows 集成面板";
            ClientSize = new Size(960, 680);
            MinimumSize = new Size(980, 720);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(7, 13, 20);
            Font = new Font("Microsoft YaHei UI", 9f);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            Controls.Add(surface);
            surface.ActionRequested += OnAction;
            Load += OnFormLoad;
            FormClosed += OnFormClosed;
            timer.Interval = 250;
            timer.Tick += OnTick;
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try { int dark = 1; DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int)); DwmSetWindowAttribute(Handle, 19, ref dark, sizeof(int)); } catch { }
        }

        private static string FindNode()
        {
            string env = Environment.GetEnvironmentVariable("NODE_EXE");
            if (!string.IsNullOrEmpty(env) && File.Exists(env)) return env;
            string path = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (string part in path.Split(';'))
            {
                try
                {
                    string dir = part.Trim().Trim('"');
                    if (dir.Length == 0) continue;
                    string candidate = Path.Combine(dir, "node.exe");
                    if (File.Exists(candidate)) return candidate;
                }
                catch { }
            }
            string[] guesses = new string[] {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "nodejs", "node.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "nodejs", "node.exe")
            };
            foreach (string guess in guesses) if (File.Exists(guess)) return guess;
            return null;
        }

        private async void OnFormLoad(object sender, EventArgs e)
        {
            timer.Start();
            await Task.Yield();
            await InitializeAsync();
        }

        private void OnFormClosed(object sender, FormClosedEventArgs e) { timer.Stop(); timer.Dispose(); }

        private async Task InitializeAsync()
        {
            initialized = true;
            surface.SetBusy("probe"); surface.SetMessage("正在检查后台服务…", false);
            await RefreshAsync();
            surface.SetBusy(null);
            if (!surface.Snapshot.Online)
            {
                await ExecuteAsync("start", true);
            }
            if (!string.IsNullOrEmpty(screenshotPath))
            {
                await Task.Delay(900);
                SaveScreenshot();
                Close();
            }
        }

        private async void OnTick(object sender, EventArgs e)
        {
            surface.Invalidate();
            if (!initialized || refreshing || surface.Busy != null || DateTime.UtcNow < nextProbe) return;
            nextProbe = DateTime.UtcNow.AddSeconds(2);
            await RefreshAsync();
        }

        private async Task RefreshAsync()
        {
            if (refreshing) return;
            refreshing = true;
            try
            {
                StatusSnapshot value = await Task.Run(delegate { return Probe(); });
                surface.SetStatus(value);
                if (value.Online) surface.SetMessage("后台服务在独立隐藏进程中运行，关闭本面板不会停止它。", false);
                else if (!string.IsNullOrEmpty(value.Error)) surface.SetMessage(value.Error, true);
                else if (surface.Busy == null) surface.SetMessage("后台服务当前未运行，点击「启动服务」即可生成访问网址。", false);
            }
            finally { refreshing = false; }
        }

        private StatusSnapshot Probe()
        {
            StatusSnapshot s = new StatusSnapshot();
            string file = Path.Combine(root, ".runtime", "access.json");
            try
            {
                if (!File.Exists(file)) return s;
                string json = File.ReadAllText(file, Encoding.UTF8);
                AccessInfo a = new AccessInfo();
                Match m = Regex.Match(json, "\"pid\"\\s*:\\s*(\\d+)"); if (m.Success) a.Pid = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
                m = Regex.Match(json, "\"port\"\\s*:\\s*(\\d+)"); if (m.Success) a.Port = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture); else a.Port = 8787;
                m = Regex.Match(json, "\"localUrl\"\\s*:\\s*\"([^\"]+)\""); if (m.Success) a.LocalUrl = m.Groups[1].Value; else a.LocalUrl = "http://127.0.0.1:" + a.Port;
                m = Regex.Match(json, "\"startedAt\"\\s*:\\s*\"([^\"]+)\""); if (m.Success) a.StartedAt = m.Groups[1].Value;
                m = Regex.Match(json, "\"urls\"\\s*:\\s*\\[(.*?)\\]", RegexOptions.Singleline);
                if (m.Success) foreach (Match u in Regex.Matches(m.Groups[1].Value, "\"(http://[^\"]+)\"")) a.Urls.Add(u.Groups[1].Value);
                s.Access = a;
                int pid;
                s.Online = Health(a.Port, out pid) && pid == a.Pid;
                if (!s.Online) s.Error = "检测到过期的运行信息；后台服务未响应，可点击「启动服务」。";
            }
            catch (Exception ex) { s.Error = "读取运行状态失败：" + ex.Message; }
            return s;
        }

        private static bool Health(int port, out int pid)
        {
            pid = 0;
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/health");
                req.Proxy = null; req.Timeout = 900; req.ReadWriteTimeout = 900; req.KeepAlive = false;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                using (StreamReader reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    string body = reader.ReadToEnd();
                    Match m = Regex.Match(body, "\"pid\"\\s*:\\s*(\\d+)");
                    return body.Contains("\"ok\":true") && m.Success && int.TryParse(m.Groups[1].Value, out pid);
                }
            }
            catch { return false; }
        }

        private void OnAction(string action)
        {
            if (string.IsNullOrEmpty(action) || surface.Busy != null) return;
            switch (action)
            {
                case "start": BeginTask(ExecuteAsync("start", false)); break;
                case "stop": BeginTask(ExecuteAsync("stop", false)); break;
                case "restart": BeginTask(RestartAsync()); break;
                case "logs": OpenLogs(); break;
                case "open": OpenBrowser(); break;
            }
        }

        private async void BeginTask(Task task)
        {
            try { await task; } catch (Exception ex) { surface.SetMessage("操作失败：" + ex.Message, true); }
        }

        private async Task RestartAsync()
        {
            if (surface.Busy != null) return;
            surface.SetBusy("restart"); surface.SetMessage("正在重新启动后台控制中心…", false);
            try
            {
                surface.SetBusy("stop");
                CommandResult stopResult = await Task.Run(delegate { return RunNode("stop"); });
                surface.SetBusy("start");
                CommandResult startResult = await Task.Run(delegate { return RunNode("start"); });
                surface.SetBusy(null);
                if (startResult.ExitCode != 0) surface.SetMessage(FriendlyFailure(startResult), true);
                else surface.SetMessage("后台服务已重新启动，访问网址已刷新。", false);
            }
            catch (Exception ex) { surface.SetBusy(null); surface.SetMessage("重启失败：" + ex.Message, true); }
            await RefreshAsync();
        }

        private async Task ExecuteAsync(string command, bool auto)
        {
            if (surface.Busy != null) return;
            surface.SetBusy(command == "start" ? "start" : "stop");
            surface.SetMessage(command == "start" ? "正在启动后台服务并获取访问网址…" : "正在停止后台服务…", false);
            try
            {
                CommandResult result = await Task.Run(delegate { return RunNode(command); });
                surface.SetBusy(null);
                if (result.ExitCode != 0) surface.SetMessage(FriendlyFailure(result), true);
                else if (command == "start") surface.SetMessage(auto ? "后台服务已自动启动，现在可以在 iPad 上打开上方网址。" : "后台服务已启动，现在可以在 iPad 上打开上方网址。", false);
                else surface.SetMessage("后台服务已停止。可随时再次点击「启动服务」。", false);
            }
            catch (Exception ex) { surface.SetBusy(null); surface.SetMessage("无法执行后台操作：" + ex.Message, true); }
            nextProbe = DateTime.UtcNow.AddSeconds(2);
            await RefreshAsync();
        }

        private static string FriendlyFailure(CommandResult r)
        {
            string detail = (r.Error ?? "").Trim();
            if (detail.Length == 0) detail = (r.Output ?? "").Trim();
            detail = Regex.Replace(detail, "\\s+", " ");
            if (detail.Length > 170) detail = detail.Substring(detail.Length - 170);
            return "后台操作失败（退出码 " + r.ExitCode + "）：" + detail;
        }

        private CommandResult RunNode(string command)
        {
            if (string.IsNullOrEmpty(nodePath)) return new CommandResult { ExitCode = 127, Error = "未找到 node.exe，请安装 Node.js 22+ 或设置 NODE_EXE 环境变量。" };
            string script = Path.Combine(root, "scripts", "background.mjs");
            if (!File.Exists(script)) return new CommandResult { ExitCode = 2, Error = "缺少后台管理脚本：" + script };
            ProcessStartInfo psi = new ProcessStartInfo(nodePath, "\"" + script + "\" " + command);
            psi.WorkingDirectory = root; psi.UseShellExecute = false; psi.CreateNoWindow = true; psi.RedirectStandardOutput = true; psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8; psi.StandardErrorEncoding = Encoding.UTF8;
            using (Process p = Process.Start(psi))
            {
                string output = p.StandardOutput.ReadToEnd();
                string error = p.StandardError.ReadToEnd();
                p.WaitForExit();
                return new CommandResult { ExitCode = p.ExitCode, Output = output, Error = error };
            }
        }

        private void OpenBrowser()
        {
            if (surface.Snapshot == null || !surface.Snapshot.Online || surface.Snapshot.Access == null) return;
            try { Process.Start(new ProcessStartInfo(surface.Snapshot.Access.LocalUrl) { UseShellExecute = true }); surface.SetMessage("已在默认浏览器中打开电脑本机控制中心。", false); }
            catch (Exception ex) { surface.SetMessage("无法打开浏览器：" + ex.Message, true); }
        }

        private void OpenLogs()
        {
            try
            {
                string dir = Path.Combine(root, ".runtime"); Directory.CreateDirectory(dir);
                Process.Start(new ProcessStartInfo("explorer.exe", "\"" + dir + "\"") { UseShellExecute = true });
                surface.SetMessage("已打开运行日志目录 .runtime。", false);
            }
            catch (Exception ex) { surface.SetMessage("无法打开日志目录：" + ex.Message, true); }
        }

        private void SaveScreenshot()
        {
            try
            {
                string full = Path.GetFullPath(screenshotPath);
                string dir = Path.GetDirectoryName(full); if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                surface.Invalidate(); surface.Update();
                using (Bitmap bitmap = new Bitmap(surface.Width, surface.Height, PixelFormat.Format32bppArgb))
                {
                    surface.DrawToBitmap(bitmap, new Rectangle(0, 0, bitmap.Width, bitmap.Height));
                    bitmap.Save(full, ImageFormat.Png);
                }
            }
            catch { Environment.ExitCode = 2; }
        }
    }

    internal static class Program
    {
        [DllImport("user32.dll")] private static extern bool SetProcessDPIAware();
        [STAThread]
        private static void Main(string[] args)
        {
            try { SetProcessDPIAware(); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string shot = null;
            string verify = null;
            bool classic = false;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--screenshot" && i + 1 < args.Length) shot = args[++i];
                else if (args[i] == "--verify" && i + 1 < args.Length) verify = args[++i];
                else if (args[i] == "--classic") classic = true;
            }
            try
            {
                if (classic) Application.Run(new ControlCenterForm(root, shot));
                else Application.Run(new IntegratedControlCenterForm(root, shot, verify));
            }
            catch (Exception ex) { MessageBox.Show("Web of Star Controller 桌面面板无法启动：\n" + ex.Message, "Web of Star Controller · 启动错误", MessageBoxButtons.OK, MessageBoxIcon.Error); Environment.ExitCode = 1; }
        }
    }
}
