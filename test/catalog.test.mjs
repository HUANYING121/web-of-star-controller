import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTION_CATALOG, CATALOG_GROUPS } from '../public/catalog.js';
import { ACTION_ICONS } from '../public/game-icons/manifest.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SOURCE = 'C:\\Users\\MOSS\\Downloads\\Compressed\\sc-stardeck-plugin-1.0.1\\assets.toml';
const FONT_DIR = path.join(ROOT, 'public', 'fonts');
const ICON_DIR = path.join(ROOT, 'public', 'game-icons');

function sourceActions() {
  const text = fs.readFileSync(SOURCE, 'utf8');
  const blocks = text.split(/\n\s*\[\[asset\]\]\s*\n/).slice(1);
  return blocks.map((block) => {
    const m = block.match(/\baction\s*=\s*"([^"]+)"/);
    return m ? m[1] : null;
  }).filter(Boolean);
}

test('目录与 StarDeck 1.0.1 assets.toml 的动作集合完全一致', () => {
  const expected = sourceActions();
  assert.equal(expected.length, 193);
  assert.equal(Object.keys(ACTION_CATALOG).length, 193);
  assert.deepEqual(Object.keys(ACTION_CATALOG).sort(), expected.sort());
});

test('每个动作都有完整且合规的中文字段', () => {
  for (const [id, entry] of Object.entries(ACTION_CATALOG)) {
    assert.equal(typeof entry.name, 'string', `${id} name`);
    assert.ok(entry.name.trim().length > 0, `${id} name empty`);
    assert.ok(/[\u4e00-\u9fff]/.test(entry.name), `${id} name has no CJK: ${entry.name}`);
    assert.ok(entry.shortLabel.trim().length > 0, `${id} shortLabel`);
    assert.ok(entry.group.trim().length > 0, `${id} group`);
    assert.ok(entry.sourceCategory.trim().length > 0, `${id} sourceCategory`);
    assert.ok(CATALOG_GROUPS.includes(entry.group), `${id} group not allowed: ${entry.group}`);
  }
});

test('五套 OFL 字体和许可证齐备且没有受限资源', () => {
  const expected = [
    'Aldrich-Regular.ttf',
    'Electrolize-Regular.ttf',
    'Orbitron-Medium.ttf',
    'SairaCondensed-SemiBold.ttf',
    'VT323-Regular.ttf',
    'OFL.txt',
  ];
  for (const name of expected) {
    const full = path.join(FONT_DIR, name);
    assert.ok(fs.existsSync(full), `missing ${name}`);
    assert.ok(fs.statSync(full).size > 0, `empty ${name}`);
  }
  const files = fs.readdirSync(FONT_DIR);
  for (const file of files) {
    assert.ok(!/CIG|Audimat/i.test(file), `restricted asset leaked: ${file}`);
  }
});

test('危险动作仍归属正确分组且目录不冒充运行时白名单', () => {
  for (const id of ['v_eject', 'v_emergency_exit', 'v_self_destruct', 'v_jettison_volatile_cargo']) {
    assert.ok(ACTION_CATALOG[id], `missing ${id}`);
    assert.ok(ACTION_CATALOG[id].name.includes('弹射') || ACTION_CATALOG[id].name.includes('离座')
      || ACTION_CATALOG[id].name.includes('自毁') || ACTION_CATALOG[id].name.includes('抛弃'), id);
  }
  assert.ok(!ACTION_CATALOG['not_a_real_action']);
});

test('193 个动作全部绑定可随软件分发的官方游戏 SVG 图标', () => {
  assert.equal(Object.keys(ACTION_ICONS).length, 193);
  assert.equal(new Set(Object.values(ACTION_ICONS)).size, 133);
  for (const [id, entry] of Object.entries(ACTION_CATALOG)) {
    const relative = ACTION_ICONS[id];
    assert.ok(relative.endsWith('.svg'), id);
    assert.equal(entry.icon, '/game-icons/' + relative);
    const full = path.resolve(ICON_DIR, relative);
    assert.ok(full.startsWith(ICON_DIR + path.sep), id + ' path traversal');
    assert.ok(fs.existsSync(full), id + ' missing icon file');
    assert.ok(fs.statSync(full).size > 100 && fs.statSync(full).size < 16384, id + ' icon size');
  }
  assert.ok(ACTION_CATALOG.v_starmap.icon.endsWith('v_starmap__MobiGlas-App-Icon-Starmap.svg'));
  assert.ok(ACTION_CATALOG.v_self_destruct.icon.endsWith('skull_death.svg'));
  assert.ok(ACTION_CATALOG.v_ifcs_gravity_compensation_on.icon.endsWith('icon_common_gravity.svg'));
});

test('图标自带独立 CIG 许可与来源说明且 SVG 无主动内容或外部引用', () => {
  for (const name of ['LICENSE.md', 'README.md', 'manifest.js']) {
    assert.ok(fs.existsSync(path.join(ICON_DIR, name)), name);
  }
  assert.match(fs.readFileSync(path.join(ICON_DIR, 'LICENSE.md'), 'utf8'), /Cloud Imperium Games/);
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.svg')) files.push(full);
    }
  };
  walk(ICON_DIR);
  assert.equal(files.length, 133);
  for (const file of files) {
    const svg = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(svg, /<script\b|<foreignObject\b|\son[a-z]+\s*=/i, path.basename(file));
    assert.doesNotMatch(svg, /(?:xlink:)?href\s*=\s*"(?!#)/i, path.basename(file));
    assert.doesNotMatch(svg, /<image\b/i, path.basename(file));
  }
});
