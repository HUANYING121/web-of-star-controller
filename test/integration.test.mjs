import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { startMockServer } from '../scripts/mock-upstream.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function waitFor(check, { timeout = 8000, interval = 60, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try { last = await check(); if (last) return last; } catch (error) { last = error; }
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label}: ${last instanceof Error ? last.message : JSON.stringify(last)}`);
}

test('局域网免访问码直连：真实 gRPC 模拟上游 → HTTP/SSE/动作 API', { timeout: 30000 }, async (t) => {
  const runtimeDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'starship-control-test-'));
  const mock = await startMockServer({ port: 0, passphrase: 'demo', intervalMs: 60 });
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['src/main.mjs', '--port', String(port), '--host', '127.0.0.1'], {
    cwd: ROOT,
    env: { ...process.env, SC_PORT: String(port), SC_HOST: '127.0.0.1', SC_ENDPOINT: mock.address, SC_PASSPHRASE: 'demo', SC_RUNTIME_DIR: runtimeDir },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let stdout = '', stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });

  t.after(async () => {
    try { child.kill('SIGTERM'); } catch { /* already stopped */ }
    await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(2000)]);
    try { await mock.stop(); } catch { /* already stopped */ }
    await fsp.rm(runtimeDir, { recursive: true, force: true });
  });

  const raw = async (method, route, { body, custom = true } = {}) => fetch(base + route, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(custom ? { 'X-Control-Client': 'web-of-star-controller' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  await waitFor(async () => (await raw('GET', '/api/health', { custom: false })).ok, { label: 'HTTP 服务就绪' });
  const health = await (await raw('GET', '/api/health', { custom: false })).json();
  assert.equal(health.ok, true);
  assert.equal(health.app, 'web-of-star-controller');
  assert.equal(health.pid, child.pid);

  // Front-end render failures are recorded locally so an iPad-only problem is no longer invisible.
  const report = await raw('POST', '/api/client-error', { body: { kind: 'render.ship', view: 'ship', build: 'test-build', message: '示例前端错误\n第二行', stack: 'Error: sample', source: 'app.js', line: 42, column: 7 } });
  assert.equal(report.status, 200);
  assert.deepEqual(await report.json(), { ok: true });
  const firstError = JSON.parse((await fsp.readFile(path.join(runtimeDir, 'client-errors.log'), 'utf8')).trim().split('\n')[0]);
  assert.equal(firstError.kind, 'render.ship');
  assert.equal(firstError.view, 'ship');
  assert.equal(firstError.message, '示例前端错误 第二行');
  assert.equal(firstError.line, 42);

  // No PIN endpoint and no cookie gate: status/config/SSE are directly available on the LAN.
  const auth = await raw('GET', '/api/auth', { custom: false });
  assert.equal(auth.status, 200);
  assert.equal(auth.headers.get('set-cookie'), null);
  assert.deepEqual(await auth.json(), { authenticated: true, accessCodeRequired: false });
  assert.equal((await raw('POST', '/api/auth/pin', { body: { pin: '246810' }, custom: false })).status, 404);
  assert.equal((await raw('GET', '/api/status', { custom: false })).status, 200);

  const config = await (await raw('GET', '/api/config', { custom: false })).json();
  assert.equal(config.sdkVersion, '5.0.4');
  assert.equal(config.endpoint, mock.address);

  const live = await waitFor(async () => {
    const s = await (await raw('GET', '/api/status', { custom: false })).json();
    return s.status === 'live' && s.frameCount >= 3 ? s : null;
  }, { label: '实时遥测流' });
  assert.match(live.frame.vehicle.state.name, /Zeus|宙斯/);
  assert.equal(live.actions.length, 47);
  assert.equal(live.actions.find((a) => a.action_name === 'v_invoke_ping').holdable, true);
  // 危险动作故意不由模拟器标记为协议 holdable：1.5 秒确认是 Web of Star Controller 客户端自己的保护层。
  for (const action of ['v_eject', 'v_emergency_exit', 'v_self_destruct', 'v_jettison_volatile_cargo']) {
    assert.equal(live.actions.find((entry) => entry.action_name === action)?.holdable, false);
  }
  assert.equal(live.stale, false);
  assert.equal(live.staleSince, null);
  assert.ok(live.frame.actor.state.tracked_contract.details.title.length > 0);
  assert.ok(live.telemetryHz > 0);
  assert.equal(live.contractPending, false);

  // Server-Sent Events returns a complete snapshot immediately without any cookie or access code.
  const controller = new AbortController();
  const sse = await fetch(base + '/api/events', { signal: controller.signal });
  assert.equal(sse.status, 200);
  assert.match(sse.headers.get('content-type'), /^text\/event-stream/);
  const reader = sse.body.getReader();
  const { value } = await reader.read();
  const firstChunk = new TextDecoder().decode(value);
  assert.match(firstChunk, /event: snapshot/);
  assert.match(firstChunk, /"status":"live"/);
  controller.abort();

  const trigger = (body) => raw('POST', '/api/actions/trigger', { body });
  let response = await trigger({ actionName: 'v_lights' });
  assert.equal(response.status, 200);
  let result = await response.json();
  assert.equal(result.ok, true);
  assert.equal(result.status, 'ok');
  assert.equal(result.holdMs, null);

  const toggled = await waitFor(async () => {
    const s = await (await raw('GET', '/api/status', { custom: false })).json();
    return s.frame.vehicle.state.lights_enabled === false ? s : null;
  }, { label: '灯光状态随动作改变' });
  assert.equal(toggled.triggerLog[0].actionName, 'v_lights');
  assert.equal(toggled.triggerLog[0].ok, true);

  response = await trigger({ actionName: 'not_an_allowed_action' });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { ok: false, error: 'action_not_allowed' });
  response = await trigger({ actionName: 'v_lights', holdMs: 500 });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'hold_not_allowed');
  response = await trigger({ actionName: 'v_invoke_ping', holdMs: 100 });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'invalid_hold_ms');
  response = await trigger({ actionName: 'v_invoke_ping', holdMs: 650 });
  assert.equal(response.status, 200);
  result = await response.json();
  assert.equal(result.status, 'ok');
  assert.equal(result.holdMs, 650);
  response = await raw('POST', '/api/actions/refresh', { body: {} });
  assert.equal(response.status, 200);

  const snapshotText = JSON.stringify(await (await raw('GET', '/api/status', { custom: false })).json());
  assert.equal(snapshotText.includes('demo'), false, '快照不得包含口令');
  assert.equal(stdout.includes('demo'), false, '标准输出不得包含口令');
  assert.equal(stderr.includes('demo'), false, '错误输出不得包含口令');
  const accessText = await fsp.readFile(path.join(runtimeDir, 'access.json'), 'utf8');
  const access = JSON.parse(accessText);
  assert.equal(accessText.includes('demo'), false, '运行时文件不得包含口令');
  assert.equal(Object.hasOwn(access, 'pin'), false, '运行时文件不得再生成访问码');
  assert.equal(Object.hasOwn(access, 'accessCode'), false);

  assert.equal((await raw('POST', '/api/disconnect', { body: {} })).status, 200);
  assert.equal((await raw('POST', '/api/actions/trigger', { body: { actionName: 'v_lights' } })).status, 409);
  assert.equal((await raw('POST', '/api/connect', { body: { endpoint: mock.address, passphrase: 'wrong-passphrase' } })).status, 200);
  const rejected = await waitFor(async () => {
    const s = await (await raw('GET', '/api/status', { custom: false })).json();
    return s.status === 'unauthenticated' ? s : null;
  }, { label: '游戏拒绝错误口令' });
  assert.equal(rejected.frame, null);
  assert.equal(rejected.actions, null);

  assert.equal((await raw('POST', '/api/connect', { body: { endpoint: mock.address, passphrase: 'demo' } })).status, 200);
  await waitFor(async () => {
    const s = await (await raw('GET', '/api/status', { custom: false })).json();
    return s.status === 'live' && s.frameCount >= 2;
  }, { label: '正确口令重新连接' });

  // Old session endpoint is harmless and cannot lock LAN clients out.
  assert.equal((await raw('DELETE', '/api/auth/session')).status, 200);
  assert.equal((await raw('GET', '/api/status', { custom: false })).status, 200);
  assert.equal((await raw('GET', '/api/auth', { custom: false })).status, 200);
});
