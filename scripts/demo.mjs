import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockServer } from './mock-upstream.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const MAIN_PATH = path.join(ROOT, 'src', 'main.mjs');

const mockPort = Number(process.env.MOCK_PORT || 3942);
const mockPassphrase = process.env.DEMO_PASS || 'demo';
const appPort = Number(process.env.SC_PORT || 8787);
const appHost = process.env.SC_HOST || '0.0.0.0';
// 演示实例使用独立运行时目录，绝不能覆盖正式后台的 PID、地址与访问信息。
const demoRuntime = process.env.SC_DEMO_RUNTIME_DIR || path.join(ROOT, '.runtime', 'demo');

const mock = await startMockServer({
  host: '127.0.0.1',
  port: mockPort,
  passphrase: mockPassphrase,
  intervalMs: 200,
});

console.log('');
console.log('  Web of Star Controller 演示模式');
console.log(`  模拟游戏  ${mock.address}   口令 ${mockPassphrase}`);
console.log(`  控制中心  http://127.0.0.1:${appPort}`);
console.log('  访问方式  局域网直连，无需访问码');
console.log('  iPad 请用局域网地址打开（控制中心启动后会打印）。Ctrl+C 同时停止两者。');
console.log('');

const app = spawn(process.execPath, [MAIN_PATH], {
  cwd: ROOT,
  stdio: 'inherit',
  windowsHide: false,
  env: {
    ...process.env,
    SC_ENDPOINT: `127.0.0.1:${mockPort}`,
    SC_PASSPHRASE: mockPassphrase,
    SC_PORT: String(appPort),
    SC_HOST: appHost,
    SC_RUNTIME_DIR: demoRuntime,
  },
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n正在停止演示环境…');
  if (!app.killed) app.kill('SIGTERM');
  await new Promise((resolve) => {
    if (app.exitCode !== null) return resolve();
    const timer = setTimeout(() => {
      if (app.exitCode === null) app.kill('SIGKILL');
      resolve();
    }, 2500);
    app.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
  await mock.stop();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

app.on('exit', (code) => {
  if (!shuttingDown) {
    console.error(`\n控制中心进程已退出（代码 ${code}），正在停止模拟游戏…`);
    mock.stop().finally(() => process.exit(code ?? 1));
  }
});
