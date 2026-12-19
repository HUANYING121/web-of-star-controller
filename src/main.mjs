import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { TelemetryBridge } from './telemetry-bridge.mjs';

const APP_ID = 'web-of-star-controller';
const APP_VERSION = '1.0.0';
const SDK_VERSION = '5.0.4';
const SSE_INTERVAL_MS = 200;
const MAX_BODY_BYTES = 16 * 1024;
const CLIENT_HEADER = 'web-of-star-controller';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const RUNTIME_DIR = process.env.SC_RUNTIME_DIR ? path.resolve(process.env.SC_RUNTIME_DIR) : path.join(ROOT, '.runtime');

function option(name, fallback = undefined) {
  const argv = process.argv.slice(2);
  const at = argv.indexOf(name);
  return at >= 0 ? argv[at + 1] : fallback;
}

const rawPort = option('--port', process.env.SC_PORT ?? '8787');
const port = Number(rawPort);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`无效端口：${rawPort}`);
  process.exit(1);
}

const desiredHost = option('--host', process.env.SC_HOST ?? '0.0.0.0');
const isBackground = process.argv.includes('--background');
const defaultEndpoint = `127.0.0.1:${process.env.SC_UPSTREAM_PORT || 2942}`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.ttf': 'font/ttf',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
};

function sendJson(res, status, value, extraHeaders = {}) {
  if (res.writableEnded) return;
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function fail(res, status, error, extra = {}, headers = {}) {
  sendJson(res, status, { ok: false, error, ...extra }, headers);
}

function isLoopback(ip) {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function rfc1918(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return parts[0] === 10 || (parts[0] === 192 && parts[1] === 168) || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31);
}

function discoverLanAddresses() {
  const found = [];
  const interfaces = os.networkInterfaces();
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries || []) {
      const family = typeof entry.family === 'string' ? entry.family : entry.family === 4 ? 'IPv4' : '';
      if (family !== 'IPv4' || entry.internal || !rfc1918(entry.address)) continue;
      const preferred = /wi-?fi|wlan|wireless|无线|以太网|ethernet/i.test(name) ? 0 : 1;
      found.push({ name, address: entry.address, preferred });
    }
  }
  found.sort((a, b) => a.preferred - b.preferred || a.address.localeCompare(b.address));
  return [...new Set(found.map((x) => x.address))];
}

function makeUrls(host, actualPort) {
  const localUrl = `http://127.0.0.1:${actualPort}`;
  let lanUrls = [];
  if (host === '0.0.0.0' || host === '::') {
    lanUrls = discoverLanAddresses().map((ip) => `http://${ip}:${actualPort}`);
  } else if (!isLoopback(host)) {
    const display = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
    lanUrls = [`http://${display}:${actualPort}`];
  }
  return { localUrl, lanUrls };
}

function requireClientHeader(req, res, requireJson = true) {
  if (req.headers['x-control-client'] !== CLIENT_HEADER) {
    fail(res, 403, 'forbidden');
    return false;
  }
  if (requireJson && !/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) {
    fail(res, 415, 'json_required');
    return false;
  }
  return true;
}

async function readJson(req, res) {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    fail(res, 413, 'body_too_large');
    return null;
  }
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        fail(res, 413, 'body_too_large');
        return null;
      }
      chunks.push(chunk);
    }
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
    return parsed;
  } catch {
    fail(res, 400, 'invalid_json');
    return null;
  }
}

function validateEndpoint(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = /^(localhost|127\.0\.0\.1|\[::1\]|::1):(\d{1,5})$/.exec(trimmed);
  if (!match) return null;
  const numericPort = Number(match[2]);
  if (numericPort < 1024 || numericPort > 65535) return null;
  const host = match[1] === '::1' ? '[::1]' : match[1];
  return `${host}:${numericPort}`;
}

function validatePassphrase(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 128 || !/^[\x20-\x7e]+$/.test(trimmed)) return null;
  return trimmed;
}

function errorStatus(code) {
  switch (code) {
    case 'INVALID_ENDPOINT':
    case 'INVALID_PASSPHRASE':
    case 'INVALID_HOLD_MS':
    case 'HOLD_NOT_ALLOWED':
    case 'BAD_REQUEST':
      return 400;
    case 'ACTION_NOT_ALLOWED':
      return 403;
    case 'NOT_CONNECTED':
    case 'ACTIONS_NOT_READY':
      return 409;
    case 'RATE_LIMITED':
      return 429;
    case 'UNAUTHENTICATED':
    case 'RESOURCE_EXHAUSTED':
    case 'UNAVAILABLE':
    case 'DEADLINE_EXCEEDED':
      return 502;
    default:
      return 500;
  }
}

function publicError(error) {
  const raw = error && typeof error.code === 'string' ? error.code : '';
  return /^[A-Z][A-Z0-9_]{1,48}$/.test(raw) ? raw.toLowerCase() : 'internal_error';
}

const staleAfterMs = Number(process.env.SC_STALE_AFTER_MS);
const bridge = new TelemetryBridge({
  protoPath: path.join(ROOT, 'starcitizen-sdk-sc-5.0.4', 'crates', 'sc-telemetry-proto', 'proto', 'sc', 'game', 'telemetry', 'v1', 'api.proto'),
  staleAfterMs: Number.isFinite(staleAfterMs) && staleAfterMs > 0 ? staleAfterMs : 5000,
});
const sseClients = new Set();
let broadcastTimer = null;
let lastBroadcastAt = 0;
let closing = false;

function currentSnapshot() {
  try {
    return bridge.snapshot();
  } catch {
    return {
      revision: 0, now: Date.now(), status: 'error', statusDetail: 'snapshot_unavailable',
      endpoint: null, connectedAt: null, receivedAt: null, stale: false, staleSince: null, frameCount: 0, telemetryHz: 0,
      lastSequence: null, frame: null, actions: null, actionListState: 'error', actionError: 'snapshot_unavailable',
      contractPending: false, triggerLog: [],
    };
  }
}

function writeSse(client, snapshot) {
  if (client.res.destroyed || client.res.writableEnded) return;
  try {
    client.res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
  } catch {
    sseClients.delete(client);
  }
}

function broadcastNow() {
  if (broadcastTimer) {
    clearTimeout(broadcastTimer);
    broadcastTimer = null;
  }
  lastBroadcastAt = Date.now();
  if (!sseClients.size) return;
  const snapshot = currentSnapshot();
  for (const client of sseClients) writeSse(client, snapshot);
}

function onBridgeChange() {
  if (closing) return;
  const wait = SSE_INTERVAL_MS - (Date.now() - lastBroadcastAt);
  if (wait <= 0) broadcastNow();
  else if (!broadcastTimer) broadcastTimer = setTimeout(broadcastNow, wait);
}

bridge.on('change', onBridgeChange);

async function handleConnect(req, res) {
  const body = await readJson(req, res);
  if (!body) return;
  const endpoint = validateEndpoint(body.endpoint);
  if (!endpoint) return fail(res, 400, 'invalid_endpoint');
  const passphrase = validatePassphrase(body.passphrase);
  if (!passphrase) return fail(res, 400, 'invalid_passphrase');
  try {
    await bridge.connect(endpoint, passphrase);
    broadcastNow();
    return sendJson(res, 200, { ok: true });
  } catch (error) {
    const code = publicError(error);
    return fail(res, errorStatus(code.toUpperCase()), code);
  }
}

async function handleAction(req, res, refresh) {
  try {
    if (refresh) {
      await bridge.refreshActions();
      broadcastNow();
      return sendJson(res, 200, { ok: true });
    }
    const body = await readJson(req, res);
    if (!body) return;
    const actionName = typeof body.actionName === 'string' ? body.actionName : '';
    if (!actionName || actionName.length > 160) return fail(res, 400, 'invalid_action');
    let holdMs;
    if (body.holdMs !== undefined && body.holdMs !== null) {
      if (!Number.isInteger(body.holdMs) || body.holdMs < 0 || body.holdMs > 10_000) return fail(res, 400, 'invalid_hold_ms');
      if (body.holdMs > 0) holdMs = body.holdMs;
    }
    const result = await bridge.triggerAction(actionName, holdMs);
    broadcastNow();
    return sendJson(res, 200, result);
  } catch (error) {
    const code = publicError(error);
    return fail(res, errorStatus(code.toUpperCase()), code);
  }
}

function openEventStream(req, res) {
  req.socket.setTimeout(0);
  req.socket.setNoDelay(true);
  req.socket.setKeepAlive(true, 20_000);
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 1500\n\n');
  const client = { res };
  sseClients.add(client);
  writeSse(client, currentSnapshot());
  const cleanup = () => sseClients.delete(client);
  req.on('close', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);
}

async function handleClientError(req, res) {
  const body = await readJson(req, res);
  if (!body) return;
  const text = (value, max) => String(value ?? '').replace(/[\r\n\t]+/g, ' ').slice(0, max);
  const entry = {
    at: new Date().toISOString(), kind: text(body.kind, 40), view: text(body.view, 40), build: text(body.build, 80),
    message: text(body.message, 1000), stack: text(body.stack, 4000), source: text(body.source, 500), line: Number(body.line) || 0, column: Number(body.column) || 0,
    userAgent: text(req.headers['user-agent'], 400),
  };
  try {
    fs.mkdirSync(RUNTIME_DIR, { recursive: true });
    fs.appendFileSync(accessPath('client-errors.log'), JSON.stringify(entry) + '\n', 'utf8');
  } catch { /* diagnostics must never break a game action */ }
  console.error(`[client-error] ${entry.kind || 'error'} · ${entry.view || 'unknown'} · ${entry.message}`);
  return sendJson(res, 200, { ok: true });
}

async function handleApi(req, res, url) {
  const route = `${req.method} ${url.pathname}`;
  if (route === 'GET /api/health') {
    return sendJson(res, 200, { ok: true, app: APP_ID, version: APP_VERSION, pid: process.pid });
  }
  if (route === 'GET /api/auth') {
    return sendJson(res, 200, { authenticated: true, accessCodeRequired: false });
  }
  if (route === 'DELETE /api/auth/session') {
    if (!requireClientHeader(req, res, false)) return;
    return sendJson(res, 200, { ok: true });
  }

  if (route === 'GET /api/events') return openEventStream(req, res);
  if (route === 'GET /api/status') return sendJson(res, 200, currentSnapshot());
  if (route === 'GET /api/config') {
    const snapshot = currentSnapshot();
    return sendJson(res, 200, {
      endpoint: snapshot.endpoint || defaultEndpoint,
      lanUrls,
      localUrl,
      version: APP_VERSION,
      sdkVersion: SDK_VERSION,
      upstreamPort: 2942,
    });
  }

  const mutations = {
    'POST /api/connect': () => handleConnect(req, res),
    'POST /api/disconnect': async () => { await bridge.disconnect(); broadcastNow(); sendJson(res, 200, { ok: true }); },
    'POST /api/actions/refresh': () => handleAction(req, res, true),
    'POST /api/actions/trigger': () => handleAction(req, res, false),
    'POST /api/client-error': () => handleClientError(req, res),
  };
  const mutation = mutations[route];
  if (mutation) {
    if (!requireClientHeader(req, res)) return;
    try {
      return await mutation();
    } catch (error) {
      const code = publicError(error);
      return fail(res, errorStatus(code.toUpperCase()), code);
    }
  }
  return fail(res, 404, 'not_found');
}

function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'method_not_allowed');
  let rel;
  try {
    rel = decodeURIComponent(url.pathname);
  } catch {
    return fail(res, 400, 'bad_path');
  }
  if (rel.includes('\0')) return fail(res, 400, 'bad_path');
  rel = rel.replace(/^\/+/, '') || 'index.html';
  const full = path.resolve(PUBLIC_DIR, rel);
  if (full !== PUBLIC_DIR && !full.startsWith(PUBLIC_DIR + path.sep)) return fail(res, 404, 'not_found');
  fs.stat(full, (statError, stat) => {
    if (statError || !stat.isFile()) return fail(res, 404, 'not_found');
    const type = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
    const headers = {
      ...SECURITY_HEADERS,
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': path.basename(full) === 'sw.js' ? 'no-cache' : 'no-cache, max-age=0, must-revalidate',
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(full);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url || '/', 'http://localhost');
  } catch {
    return fail(res, 400, 'bad_request');
  }
  if (url.pathname.startsWith('/api/')) {
    try {
      return await handleApi(req, res, url);
    } catch (error) {
      if (!closing) console.error(`[api] ${req.method} ${url.pathname}: ${error?.name || 'Error'}`);
      if (!res.headersSent) return fail(res, 500, 'internal_error');
      try { res.end(); } catch { /* already closed */ }
      return;
    }
  }
  return serveStatic(req, res, url);
});

server.requestTimeout = 0;
server.headersTimeout = 30_000;
server.keepAliveTimeout = 65_000;

let actualPort = port;
let localUrl = '';
let lanUrls = [];

function accessPath(name) {
  return path.join(RUNTIME_DIR, name);
}

function writeRuntimeFiles() {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  const access = {
    app: APP_ID,
    pid: process.pid,
    port: actualPort,
    host: desiredHost,
    localUrl,
    urls: lanUrls,
    startedAt: new Date().toISOString(),
  };
  fs.writeFileSync(accessPath('access.json'), JSON.stringify(access, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  fs.writeFileSync(accessPath('server.pid'), String(process.pid), 'utf8');
  try { fs.chmodSync(accessPath('access.json'), 0o600); } catch { /* best effort on Windows */ }
}

function cleanupRuntimeFiles() {
  try {
    const current = JSON.parse(fs.readFileSync(accessPath('access.json'), 'utf8'));
    if (current.pid === process.pid) fs.unlinkSync(accessPath('access.json'));
  } catch { /* absent or another instance owns it */ }
  try {
    if (fs.readFileSync(accessPath('server.pid'), 'utf8').trim() === String(process.pid)) fs.unlinkSync(accessPath('server.pid'));
  } catch { /* absent */ }
}

function printBanner() {
  const line = '─'.repeat(54);
  console.log(`\n  ${line}\n   Web of Star Controller  /  iPad 局域网遥测\n  ${line}\n`);
  console.log(`  运行方式   ${isBackground ? '后台服务' : '前台服务（Ctrl+C 停止）'}    PID ${process.pid}`);
  console.log(`  电脑打开   ${localUrl}`);
  if (lanUrls.length) {
    console.log('  iPad 打开  （与电脑连接同一 Wi-Fi / 可信局域网）');
    for (const url of lanUrls) console.log(`             ${url}`);
  } else {
    console.log('  iPad 打开  未发现私有局域网 IPv4 地址；请确认电脑已连接 Wi-Fi/以太网。');
  }
  console.log('  访问方式   局域网直连，无需访问码；同一 Wi-Fi 打开上方网址即可。');
  console.log(`  游戏上游   ${defaultEndpoint}（仅本机回环；口令只在主机内存中）`);
  console.log(`  ${line}\n`);
}

async function autoConnectFromEnvironment() {
  if (!process.env.SC_PASSPHRASE) return;
  const endpoint = validateEndpoint(process.env.SC_ENDPOINT || defaultEndpoint);
  const passphrase = validatePassphrase(process.env.SC_PASSPHRASE);
  if (!endpoint || !passphrase) {
    console.error('[auto-connect] SC_ENDPOINT 或 SC_PASSPHRASE 格式无效，请用 iPad 页面手动连接。');
    return;
  }
  try {
    await bridge.connect(endpoint, passphrase);
  } catch {
    console.error('[auto-connect] 无法使用环境变量启动上游连接，请用 iPad 页面手动连接。');
  }
}

async function shutdown(signal = 'SIGTERM') {
  if (closing) return;
  closing = true;
  if (broadcastTimer) clearTimeout(broadcastTimer);
  clearInterval(freshnessTimer);
  for (const client of sseClients) {
    try { client.res.end(); } catch { /* closed */ }
  }
  sseClients.clear();
  try { await bridge.disconnect(); } catch { /* best effort */ }
  cleanupRuntimeFiles();
  await new Promise((resolve) => {
    const force = setTimeout(() => { server.closeAllConnections?.(); resolve(); }, 1500);
    force.unref();
    server.close(() => { clearTimeout(force); resolve(); });
    server.closeIdleConnections?.();
  });
  console.log(`[${signal}] Web of Star Controller 已停止。`);
  process.exit(0);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => { shutdown(signal).catch(() => process.exit(1)); });
}

process.on('unhandledRejection', (error) => {
  console.error(`[server] 未处理的异步错误：${error?.name || 'Error'}`);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') console.error(`端口 ${port} 已被占用。请停止占用该端口的程序，或设置 SC_PORT 使用其他端口。`);
  else if (error.code === 'EACCES') console.error(`没有权限监听端口 ${port}，请改用 1024 以上的端口。`);
  else console.error(`服务启动失败：${error.code || error.message}`);
  process.exit(1);
});

server.listen(port, desiredHost, () => {
  actualPort = server.address().port;
  ({ localUrl, lanUrls } = makeUrls(desiredHost, actualPort));
  writeRuntimeFiles();
  if (!isBackground) printBanner();
  else console.log(`[background] Web of Star Controller 已启动，PID ${process.pid}，监听 ${desiredHost}:${actualPort}`);
  autoConnectFromEnvironment().then(() => onBridgeChange());
});

const heartbeat = setInterval(() => {
  const now = Date.now();
  for (const client of sseClients) {
    if (client.res.destroyed || client.res.writableEnded) {
      sseClients.delete(client);
      continue;
    }
    try { client.res.write(`: keep-alive ${now}\n\n`); } catch { sseClients.delete(client); }
  }
}, 15_000);
heartbeat.unref();

// Frozen and silent streams keep the gRPC status live; advance their freshness clock separately.
const freshnessTimer = setInterval(() => {
  if (!closing) bridge.pollFreshness(Date.now());
}, 250);
freshnessTimer.unref();

export { server, bridge, validateEndpoint, validatePassphrase };
