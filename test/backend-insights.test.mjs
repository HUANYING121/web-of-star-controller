import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { startMockServer } from '../scripts/mock-upstream.mjs';
import { StreamFreshness } from '../src/telemetry-bridge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function inGameFrame(sequence, extra = {}) {
  return {
    header: sequence == null ? undefined : { sequence: String(sequence) },
    game: { state: 'GAME_STATE_IN_GAME', menu_open: false },
    ...extra,
  };
}

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function waitFor(check, { timeout = 8000, interval = 50, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try { last = await check(); if (last) return last; } catch (error) { last = error; }
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${label}: ${last instanceof Error ? last.message : JSON.stringify(last)}`);
}

async function startControl(t, mock, { staleAfterMs = '5000' } = {}) {
  const runtimeDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'starship-control-fresh-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['src/main.mjs', '--port', String(port), '--host', '127.0.0.1'], {
    cwd: ROOT,
    env: {
      ...process.env,
      SC_PORT: String(port),
      SC_HOST: '127.0.0.1',
      SC_ENDPOINT: mock.address,
      SC_PASSPHRASE: 'demo',
      SC_RUNTIME_DIR: runtimeDir,
      SC_STALE_AFTER_MS: staleAfterMs,
    },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  t.after(async () => {
    try { child.kill('SIGTERM'); } catch { /* already stopped */ }
    await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(2000)]);
    await fsp.rm(runtimeDir, { recursive: true, force: true });
  });
  await waitFor(async () => (await fetch(base + '/api/health')).ok, { label: '控制中心就绪' });
  const status = () => fetch(base + '/api/status').then((response) => response.json());
  const trigger = (body) => fetch(base + '/api/actions/trigger', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Control-Client': 'web-of-star-controller' },
    body: JSON.stringify(body),
  });
  return { child, base, status, trigger };
}

test('StreamFreshness 按序号识别冻结并允许新序号恢复', () => {
  const freshness = new StreamFreshness({ staleAfterMs: 50 });
  assert.equal(freshness.observe(inGameFrame(1), 1000), false);
  assert.equal(freshness.observe(inGameFrame(1), 1030), false);
  assert.equal(freshness.observe(inGameFrame(1), 1060), true);
  assert.equal(freshness.stale, true);
  assert.equal(freshness.staleSince, 1060);
  assert.equal(freshness.observe(inGameFrame(2), 1080), true, '恢复应报告状态变化');
  assert.equal(freshness.stale, false);
  assert.equal(freshness.staleSince, null);
});

test('StreamFreshness 在静默无帧时也能由 poll 标记', () => {
  const freshness = new StreamFreshness({ staleAfterMs: 50 });
  freshness.observe(inGameFrame(1), 0);
  assert.equal(freshness.poll(40), false);
  assert.equal(freshness.poll(50), true);
  assert.equal(freshness.stale, true);
});

test('StreamFreshness 菜单与加载阶段不计 stale', () => {
  const freshness = new StreamFreshness({ staleAfterMs: 50 });
  freshness.observe({ ...inGameFrame(1), game: { state: 'GAME_STATE_FRONT_END', menu_open: false } }, 0);
  assert.equal(freshness.poll(500), false, '菜单帧不建立身份');
  freshness.observe({ ...inGameFrame(1), game: { state: 'GAME_STATE_IN_GAME', menu_open: true } }, 0);
  assert.equal(freshness.poll(500), false, '暂停菜单帧不建立身份');
  freshness.observe(inGameFrame(1), 0);
  freshness.observe(inGameFrame(1), 60);
  assert.equal(freshness.stale, true);
  assert.equal(freshness.observe({ ...inGameFrame(1), game: { state: 'GAME_STATE_FRONT_END', menu_open: false } }, 70), true, '离开游戏应清除 stale');
});

test('StreamFreshness 无序号内容模式忽略 game 调试段但感知其他段', () => {
  const freshness = new StreamFreshness({ staleAfterMs: 50 });
  const frame = inGameFrame(null, {
    vehicle: { state: { health: 0.9 } },
    game: { state: 'GAME_STATE_IN_GAME', menu_open: false, debug: { fps: 60 } },
  });
  freshness.observe(frame, 0);
  const onlyDebugChanged = {
    ...frame,
    game: { ...frame.game, debug: { fps: 24 } },
  };
  assert.equal(freshness.observe(onlyDebugChanged, 60), true, '调试段变化不应视为新帧');
  assert.equal(freshness.stale, true);
  const telemetryChanged = {
    ...frame,
    vehicle: { state: { health: 0.85 } },
  };
  assert.equal(freshness.observe(telemetryChanged, 70), true, '遥测内容变化应解除 stale');
  assert.equal(freshness.stale, false);
});

test('冻结流在桥接层可见', { timeout: 30000 }, async (t) => {
  const mock = await startMockServer({ port: 0, passphrase: 'demo', intervalMs: 40, streamMode: 'freeze', afterFrames: 2 });
  t.after(async () => { try { await mock.stop(); } catch { /* stopped */ } });
  const control = await startControl(t, mock, { staleAfterMs: '300' });
  const live = await waitFor(async () => {
    const s = await control.status();
    return s.status === 'live' && s.frameCount >= 2 ? s : null;
  }, { label: '冻结模式进入 live' });
  assert.equal(live.stale, false);
  const stale = await waitFor(async () => {
    const s = await control.status();
    return s.stale === true ? s : null;
  }, { label: '冻结流标记 stale' });
  assert.equal(stale.status, 'live');
  assert.ok(stale.staleSince > 0);
});

test('静默流在桥接层可见', { timeout: 30000 }, async (t) => {
  const mock = await startMockServer({ port: 0, passphrase: 'demo', intervalMs: 40, streamMode: 'silent', afterFrames: 2 });
  t.after(async () => { try { await mock.stop(); } catch { /* stopped */ } });
  const control = await startControl(t, mock, { staleAfterMs: '300' });
  await waitFor(async () => {
    const s = await control.status();
    return s.status === 'live' && s.frameCount >= 2 ? s : null;
  }, { label: '静默模式进入 live' });
  await waitFor(async () => (await control.status()).stale === true, { label: '静默流标记 stale' });
});

test('白名单失败与动作 FILTERED 通过 API 呈现', { timeout: 30000 }, async (t) => {
  const mock = await startMockServer({
    port: 0, passphrase: 'demo', intervalMs: 40,
    listUnauthorized: false,
    triggerStatus: 'TRIGGER_GAME_ACTION_STATUS_FILTERED',
  });
  t.after(async () => { try { await mock.stop(); } catch { /* stopped */ } });
  const control = await startControl(t, mock, { staleAfterMs: '5000' });
  await waitFor(async () => {
    const s = await control.status();
    return s.status === 'live' && s.actionListState === 'ready' ? s : null;
  }, { label: '白名单就绪' });
  const response = await control.trigger({ actionName: 'v_lights' });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.ok, true);
  assert.equal(result.status, 'filtered');
});

test('listTriggerableActions 拒绝进入未认证状态', { timeout: 30000 }, async (t) => {
  const mock = await startMockServer({ port: 0, passphrase: 'demo', intervalMs: 40, listUnauthorized: true });
  t.after(async () => { try { await mock.stop(); } catch { /* stopped */ } });
  const control = await startControl(t, mock, { staleAfterMs: '5000' });
  await waitFor(async () => (await control.status()).status === 'unauthenticated', { label: '白名单 UNAUTHENTICATED' });
});
