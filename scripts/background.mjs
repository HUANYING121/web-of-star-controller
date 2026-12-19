import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const RUNTIME_DIR = path.join(ROOT, '.runtime');
const ACCESS_FILE = path.join(RUNTIME_DIR, 'access.json');
const PID_FILE = path.join(RUNTIME_DIR, 'server.pid');
const OUT_LOG = path.join(RUNTIME_DIR, 'server.log');
const ERR_LOG = path.join(RUNTIME_DIR, 'server.err.log');
const MAIN_PATH = path.join(ROOT, 'src', 'main.mjs');
const HEALTH_TIMEOUT_MS = 2000;
const START_WAIT_MS = 25000;

const mode = process.argv[2];

function print(text = '') {
  console.log(text);
}

function fail(text) {
  console.error(text);
  process.exitCode = 1;
}

function safeReadJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function readAccess() {
  return safeReadJson(ACCESS_FILE);
}

function readPid() {
  try {
    const text = fs.readFileSync(PID_FILE, 'utf8').trim();
    return /^\d+$/.test(text) ? Number(text) : null;
  } catch {
    return null;
  }
}

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

async function fetchJson(port, route) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
    const response = await fetch(`http://127.0.0.1:${port}${route}`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) return null;
    return await response.json();
  } catch { return null; }
}

async function liveServiceOnPort(port) {
  if (!Number.isInteger(port) || port < 1) return null;
  const body = await fetchJson(port, '/api/health');
  return body?.ok === true && body?.app === 'web-of-star-controller' && Number.isInteger(body.pid) ? body : null;
}

function writeRecoveredAccess(live, config, port) {
  const access = {
    app: live.app, pid: live.pid, port, host: '0.0.0.0',
    localUrl: config?.localUrl || `http://127.0.0.1:${port}`,
    urls: Array.isArray(config?.lanUrls) ? config.lanUrls : [],
    startedAt: new Date().toISOString(), recovered: true,
  };
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  fs.writeFileSync(ACCESS_FILE, JSON.stringify(access, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  fs.writeFileSync(PID_FILE, String(live.pid), 'utf8');
  return access;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function line() {
  return '─'.repeat(58);
}

function printAccess(access, title = 'Web of Star Controller（后台）') {
  print('');
  print(`  ${line()}`);
  print(`   ${title}`);
  print(`  ${line()}`);
  print(`   PID        ${access.pid}`);
  print(`   电脑打开   ${access.localUrl || `http://127.0.0.1:${access.port}`}`);
  const urls = Array.isArray(access.urls) ? access.urls.filter(Boolean) : [];
  if (urls.length) {
    print('   iPad 打开  （需与电脑连接同一 Wi-Fi）');
    for (const url of urls) print(`              ${url}`);
  } else {
    print('   iPad 打开  未发现可用局域网 IPv4 地址，请检查电脑网络。');
  }
  print('   访问方式   局域网直连（无需访问码）');
  print(`   运行时间   ${access.startedAt ? new Date(access.startedAt).toLocaleString('zh-CN') : '未知'}`);
  print(`   日志       ${OUT_LOG}`);
  print(`  ${line()}`);
  print('');
}

async function existingService() {
  const access = readAccess();
  const fallbackPort = Number(process.env.SC_PORT) || 8787;
  const ports = [];
  if (Number.isInteger(access?.port)) ports.push(access.port);
  if (!ports.includes(fallbackPort)) ports.push(fallbackPort);
  for (const port of ports) {
    const live = await liveServiceOnPort(port);
    if (!live) continue;
    if (access && access.port === port && access.pid === live.pid && access.localUrl) return { access, live, recovered: false };
    // Running service found but access.json is missing, stale or belongs to another PID: rediscover and repair it.
    const config = await fetchJson(port, '/api/config');
    const repaired = writeRecoveredAccess(live, config, port);
    return { access: repaired, live, recovered: true };
  }
  return null;
}

function tail(file, count = 40) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((x) => x !== '');
    return lines.slice(-count);
  } catch {
    return null;
  }
}

function showLogs() {
  const out = tail(OUT_LOG);
  const err = tail(ERR_LOG);
  if (!out && !err) {
    print('暂无日志：服务尚未产生输出。');
    return;
  }
  if (out) {
    print('');
    print(`──── 标准输出 ${OUT_LOG}（最近 ${out.length} 行）────`);
    print(out.join('\n'));
  } else {
    print(`标准输出为空：${OUT_LOG}`);
  }
  if (err) {
    print('');
    print(`──── 错误输出 ${ERR_LOG}（最近 ${err.length} 行）────`);
    print(err.join('\n'));
  } else {
    print(`错误输出为空：${ERR_LOG}`);
  }
}

async function startService() {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });

  const running = await existingService();
  if (running) {
    print('控制中心已在后台运行，无需重复启动：');
    printAccess(running.access);
    return;
  }

  print('正在后台启动 Web of Star Controller…');
  const outFd = fs.openSync(OUT_LOG, 'a');
  const errFd = fs.openSync(ERR_LOG, 'a');
  let child;
  try {
    child = spawn(process.execPath, [MAIN_PATH, '--background'], {
      cwd: ROOT,
      detached: true,
      stdio: ['ignore', outFd, errFd],
      windowsHide: true,
      env: process.env,
    });
  } catch (error) {
    fs.closeSync(outFd);
    fs.closeSync(errFd);
    fail(`无法启动 Node 进程：${error.message}`);
    return;
  }
  child.unref();
  fs.closeSync(outFd);
  fs.closeSync(errFd);

  const deadline = Date.now() + START_WAIT_MS;
  while (Date.now() < deadline) {
    if (!processAlive(child.pid)) {
      const errLines = tail(ERR_LOG);
      fail('后台服务启动后立即退出。');
      if (errLines) {
        console.error('错误输出尾部：');
        console.error(errLines.join('\n'));
      }
      return;
    }
    const current = await existingService();
    if (current) {
      print('后台服务已启动：');
      printAccess(current.access);
      return;
    }
    await sleep(400);
  }

  if (processAlive(child.pid)) {
    print('服务进程仍在启动，请稍后运行「查看运行状态」确认。');
    const access = readAccess();
    if (access) printAccess(access);
    return;
  }
  fail('等待后台服务超时。请运行「查看运行状态」或查看日志。');
}

async function stopService() {
  const running = await existingService();
  if (!running) {
    const access = readAccess();
    print('没有正在运行的后台服务。');
    if (access) {
      try { fs.unlinkSync(ACCESS_FILE); } catch { /* absent */ }
      try { fs.unlinkSync(PID_FILE); } catch { /* absent */ }
      print('已清理过期的运行时记录。');
    }
    return;
  }
  const access = running.access;

  const pid = Number(access.pid);
  print(`正在停止后台服务（PID ${pid}）…`);
  try {
    process.kill(pid, 'SIGTERM');
  } catch (error) {
    if (error.code === 'ESRCH') {
      print('进程已经不在，仅清理运行时记录。');
    } else {
      fail(`无法向进程 ${pid} 发送停止信号：${error.code || error.message}`);
      return;
    }
  }

  let stopped = false;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await sleep(200);
    if (!processAlive(pid)) {
      stopped = true;
      break;
    }
  }
  if (!stopped) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch { /* already gone */ }
    print('服务未在限定时间内退出，已强制结束。');
  }
  try { fs.unlinkSync(ACCESS_FILE); } catch { /* absent */ }
  try { fs.unlinkSync(PID_FILE); } catch { /* absent */ }
  print('后台服务已停止。');
}

async function statusService() {
  const running = await existingService();
  if (!running) {
    print('Web of Star Controller 当前未运行。双击「启动控制中心.cmd」或运行 npm run bg 启动。');
    process.exitCode = 1;
    return;
  }
  printAccess(running.access, 'Web of Star Controller（正在后台运行）');
}

async function main() {
  switch (mode) {
    case 'start':
      await startService();
      break;
    case 'stop':
      await stopService();
      break;
    case 'status':
      await statusService();
      break;
    case 'logs':
      showLogs();
      break;
    default:
      print('用法：node scripts/background.mjs <start|stop|status|logs>');
      print('  start   后台启动控制中心（隐藏窗口，终端可关闭）');
      print('  stop    停止后台控制中心');
      print('  status  查看运行状态与 iPad 地址');
      print('  logs    查看日志尾部');
      fail('缺少或无法识别的命令。');
  }
}

main().catch((error) => {
  fail(`执行失败：${error?.message || error}`);
});
