import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_CATALOG } from '../public/catalog.js';
import {
  DECK_COLUMNS, DECK_SLOTS, DECK_STORAGE_KEY, DECK_CONTEXTS, DECK_SYSTEM_ACTIONS, DECK_MAX_PAGES,
  defaultDeckPages, createDefaultDeck, isDeckSystemAction, detectPlayerContext, normalizeDeckConfig,
  resolveAutoPage, assignAutoContext, addCustomDeckPage, deleteCustomPage, resetBuiltinPage,
  resetAllDeck, moveDeckPage, serializeDeckConfig, parseStoredDeck,
  DECK_SWITCH_FAMILIES, normalizeDeckActionId, deckSwitchFamily, buildDeckPickerCatalog,
  presentDeckControl,
  resolveDeckSendAction,
} from '../public/deck.js';
import { evaluateControl } from '../public/insights.js';

const vehicleFrame = (overrides = {}) => ({
  actor: { state: { locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED', crew_role: 'ACTOR_CREW_ROLE_PILOT', operator_mode: 'ACTOR_OPERATOR_MODE_FLIGHT' } },
  vehicle: { state: {
    flight: { state: { is_landed: false, gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED' } },
    master_mode: { mode: 'VEHICLE_MASTER_MODE_SCM' },
    quantum_travel: { state: 'QUANTUM_TRAVEL_STATE_IDLE' },
    ...overrides,
  } },
});

test('Deck 常量：4 列 12 键、存储键与 11 种玩家状态', () => {
  assert.equal(DECK_COLUMNS, 4);
  assert.equal(DECK_SLOTS, 12);
  assert.equal(DECK_STORAGE_KEY, 'webofstar.deck.v1');
  assert.ok(DECK_CONTEXTS.length >= 11);
  for (const id of ['pilot_scm', 'pilot_nav', 'pilot_landed', 'gunner', 'mining', 'salvage', 'scanning', 'on_foot', 'eva', 'incapacitated', 'unknown']) {
    const ctx = DECK_CONTEXTS.find((entry) => entry.id === id);
    assert.ok(ctx, '缺少上下文 ' + id);
    assert.ok(ctx.label && ctx.detail && ctx.icon);
  }
  assert.deepEqual(DECK_SYSTEM_ACTIONS.map((entry) => entry.id), ['__deck_prev__', '__deck_next__', '__deck_auto__']);
  assert.equal(isDeckSystemAction('__deck_auto__'), true);
  assert.equal(isDeckSystemAction('v_lights'), false);
});

test('默认 9 页：每页恰好 12 槽，全部动作来自官方目录或系统键', () => {
  const pages = defaultDeckPages();
  assert.deepEqual(pages.map((page) => page.id), ['pilot_scm', 'pilot_nav', 'pilot_landed', 'gunner', 'mining', 'salvage', 'scanning', 'on_foot', 'social']);
  for (const page of pages) {
    assert.equal(page.builtin, true);
    assert.equal(page.keys.length, DECK_SLOTS);
    assert.ok(page.title.length <= 24);
    for (const id of page.keys) {
      if (id) assert.ok(isDeckSystemAction(id) || Object.hasOwn(ACTION_CATALOG, id), page.id + ' 关键动作不在目录：' + id);
    }
    const assigned = page.keys.filter(Boolean);
    assert.equal(new Set(assigned).size, assigned.length, page.id + ' 不应重复占用键位');
    if (page.id !== 'pilot_scm') assert.equal(assigned.length, DECK_SLOTS, page.id + ' 非飞行默认页应填满');
  }
  const pilot = pages.find((page) => page.id === 'pilot_scm');
  assert.deepEqual(pilot.contexts, ['pilot_scm']);
  assert.deepEqual(pilot.keys, [
    'v_power_toggle_shields', 'v_power_toggle_thrusters', 'v_power_toggle_weapons', 'v_power_toggle',
    'v_toggle_landing_system', 'v_master_mode_cycle', 'v_lights', '__deck_next__', null, null, null, null,
  ]);
  const foot = pages.find((page) => page.id === 'on_foot');
  assert.deepEqual(foot.contexts, ['on_foot', 'eva']);
  assert.deepEqual(pages.find((page) => page.id === 'social').contexts, []);
});

test('默认 Deck 每次返回可独立修改的新对象', () => {
  const a = createDefaultDeck(), b = createDefaultDeck();
  assert.equal(a.version, 2);
  assert.equal(a.autoFollow, true);
  assert.equal(a.activePageId, 'pilot_scm');
  a.pages[0].keys[0] = null; a.pages[0].title = '修改'; a.pages[0].contexts.push('eva');
  assert.equal(b.pages[0].keys[0], 'v_power_toggle_shields');
  assert.equal(b.pages[0].title, '飞行驾驶');
  assert.deepEqual(b.pages[0].contexts, ['pilot_scm']);
});

test('v1→v2 仅升级未改动的旧飞行默认页，自定义键位保持不变', () => {
  const oldKeys = ['v_master_mode_cycle', 'v_ifcs_vector_decoupling_toggle', 'v_ifcs_toggle_gforce_safety', 'v_ifcs_toggle_esp', 'v_ifcs_reset_gmeter_max', 'v_ifcs_stability_toggle', 'v_ifcs_proximity_assist_toggle', 'v_ifcs_speed_limiter_toggle', 'v_toggle_landing_system', 'v_lights', 'v_invoke_ping', '__deck_next__'];
  const base = (keys, title = '飞行驾驶') => ({ version: 1, autoFollow: true, activePageId: 'pilot_scm', pages: [{ id: 'pilot_scm', title, icon: 'ship', contexts: ['pilot_scm'], keys }] });
  const migrated = normalizeDeckConfig(base(oldKeys.slice())).pages.find((page) => page.id === 'pilot_scm');
  assert.deepEqual(migrated.keys, ['v_power_toggle_shields', 'v_power_toggle_thrusters', 'v_power_toggle_weapons', 'v_power_toggle', 'v_toggle_landing_system', 'v_master_mode_cycle', 'v_lights', '__deck_next__', null, null, null, null]);
  const customizedKeys = oldKeys.slice(); customizedKeys[0] = 'v_lights'; customizedKeys[9] = 'mobiglas';
  const kept = normalizeDeckConfig(base(customizedKeys, '我的驾驶页')).pages.find((page) => page.id === 'pilot_scm');
  assert.equal(kept.title, '我的驾驶页');
  assert.equal(kept.keys[0], 'v_lights');
  assert.equal(kept.keys[9], 'mobiglas');
  assert.notDeepEqual(kept.keys, migrated.keys);
});

test('单键开关族：on/off/toggle/set 变体归并到唯一 canonical id', () => {
  const owners = new Map();
  for (const family of DECK_SWITCH_FAMILIES) {
    assert.ok(Object.hasOwn(ACTION_CATALOG, family.id), 'canonical 不在目录：' + family.id);
    assert.ok(['switch', 'cycle'].includes(family.kind));
    assert.ok(family.variants.includes(family.id));
    assert.ok(family.name && /[\u3400-\u9fff]/.test(family.name));
    for (const variant of family.variants) {
      assert.ok(Object.hasOwn(ACTION_CATALOG, variant), '变体不在目录：' + variant);
      assert.equal(owners.has(variant), false, '变体被多个功能占用：' + variant);
      owners.set(variant, family.id);
      assert.equal(normalizeDeckActionId(variant), family.id);
      assert.equal(deckSwitchFamily(variant).kind, family.kind);
    }
  }
  assert.equal(normalizeDeckActionId('v_invoke_ping'), 'v_invoke_ping');
  assert.equal(deckSwitchFamily('v_invoke_ping'), null);
  assert.equal(deckSwitchFamily('mobiglas').kind, 'cycle');
  assert.equal(normalizeDeckActionId('v_lights_on'), 'v_lights');
  assert.equal(normalizeDeckActionId('v_power_set_shields_off'), 'v_power_toggle_shields');
  assert.equal(normalizeDeckActionId('v_transform_retract'), 'v_transform_cycle');
});

test('动作库一功能一项：隐藏所有从属变体，仅保留 canonical 与瞬时功能', () => {
  const entries = buildDeckPickerCatalog();
  const ids = entries.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  const variants = new Set(DECK_SWITCH_FAMILIES.flatMap((family) => family.variants));
  for (const entry of entries) {
    if (entry.kind === 'momentary') assert.ok(!variants.has(entry.id), '从属变体仍暴露：' + entry.id);
    else assert.ok(DECK_SWITCH_FAMILIES.some((family) => family.id === entry.id));
  }
  for (const family of DECK_SWITCH_FAMILIES) assert.equal(ids.filter((id) => id === family.id).length, 1);
  assert.ok(entries.length < Object.keys(ACTION_CATALOG).length);
  assert.equal(entries.some((entry) => ['v_lights_on', 'v_lights_off', 'v_ifcs_core_on', 'v_ifcs_core_off', 'v_weapon_pip_fade_on', 'v_weapon_pip_fade_off'].includes(entry.id)), false);
  assert.ok(entries.some((entry) => entry.id === 'v_lights' && entry.kind === 'switch'));
  assert.ok(entries.some((entry) => entry.id === 'v_master_mode_cycle' && entry.kind === 'cycle'));
  assert.ok(entries.some((entry) => entry.id === 'v_invoke_ping' && entry.kind === 'momentary'));
});

test('飞行耦合单键：ON=已耦合、OFF=已解耦，两种状态都可继续发送', () => {
  const family = deckSwitchFamily('v_ifcs_vector_decoupling_toggle');
  assert.equal(family.id, 'v_ifcs_vector_decoupling_toggle');
  assert.equal(family.name, '飞行耦合');
  assert.equal(family.invertMirror, true);
  const frame = (coupled) => ({ vehicle: { state: { flight: { settings: { ifcs_coupled: { enabled: true, active: coupled } } } } } });
  const coupled = presentDeckControl(family, evaluateControl(family.id, frame(true)));
  assert.equal(coupled.state, 'on');
  assert.equal(coupled.label, '已耦合');
  assert.equal(coupled.canFire, true);
  assert.equal(resolveDeckSendAction(family, coupled), 'v_ifcs_vector_decoupling_off');
  const decoupled = presentDeckControl(family, evaluateControl(family.id, frame(false)));
  assert.equal(decoupled.state, 'off');
  assert.equal(decoupled.label, '已解耦');
  assert.equal(decoupled.canFire, true);
  assert.equal(resolveDeckSendAction(family, decoupled), 'v_ifcs_vector_decoupling_on');
  // 再切回耦合：状态恢复 ON，且仍允许下一次切换。
  const recoupled = presentDeckControl(family, evaluateControl(family.id, frame(true)));
  assert.equal(recoupled.state, 'on');
  assert.equal(recoupled.canFire, true);
  assert.equal(resolveDeckSendAction(family, null), 'v_ifcs_vector_decoupling_toggle');
  // 实机解耦后 proto3 会把 Availability 的 false 字段省略成 {}；仍必须识别为可恢复的“已解耦”。
  const wireDecoupled = presentDeckControl(family, evaluateControl(family.id, { vehicle: { state: { flight: { settings: { ifcs_coupled: {} } } } } }));
  assert.equal(wireDecoupled.state, 'off');
  assert.equal(wireDecoupled.label, '已解耦');
  assert.equal(wireDecoupled.canFire, true);
  assert.equal(resolveDeckSendAction(family, wireDecoupled), 'v_ifcs_vector_decoupling_on');
});

test('旧布局迁移：on/off、展开/收起、模式变体自动折叠为单键并去重', () => {
  const raw = createDefaultDeck();
  raw.pages.find((page) => page.id === 'pilot_scm').keys = [
    'v_lights_on', 'v_lights_off', 'v_lights', 'v_power_set_shields_on', 'v_power_toggle_shields',
    'v_transform_deploy', 'v_transform_retract', 'v_master_mode_set_scm', 'v_master_mode_cycle', 'mobiglas', null, null,
  ];
  const deck = normalizeDeckConfig(raw);
  assert.deepEqual(deck.pages.find((page) => page.id === 'pilot_scm').keys, [
    'v_lights', null, null, 'v_power_toggle_shields', null, 'v_transform_cycle', null, 'v_master_mode_cycle', null, 'mobiglas', null, null,
  ]);
  const defaults = createDefaultDeck();
  for (const page of defaults.pages) for (const id of page.keys.filter((entry) => entry && !isDeckSystemAction(entry))) assert.equal(normalizeDeckActionId(id), id, '默认布局包含非 canonical 动作：' + id);
});

test('玩家状态自动检测：徒步、EVA 与未知遥测', () => {
  assert.equal(detectPlayerContext({ actor: { state: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' } } }).id, 'on_foot');
  assert.equal(detectPlayerContext({ actor: { state: { locomotion: 'ACTOR_LOCOMOTION_STATE_EVA' } } }).id, 'eva');
  // 也兼容已经去掉枚举前缀的短尾值
  assert.equal(detectPlayerContext({ actor: { state: { locomotion: 'EVA' } } }).id, 'eva');
  assert.equal(detectPlayerContext({}).id, 'unknown');
  assert.equal(detectPlayerContext(null).id, 'unknown');
  assert.equal(detectPlayerContext(undefined, { dead: true }).id, 'incapacitated');
});

test('玩家状态自动检测：SCM、NAV/量子、着陆与起落架', () => {
  assert.equal(detectPlayerContext(vehicleFrame()).id, 'pilot_scm');
  assert.equal(detectPlayerContext(vehicleFrame({ master_mode: { mode: 'VEHICLE_MASTER_MODE_NAVIGATION' } })).id, 'pilot_nav');
  assert.equal(detectPlayerContext(vehicleFrame({ master_mode: { mode: 'NAVIGATION' } })).id, 'pilot_nav');
  assert.equal(detectPlayerContext(vehicleFrame({ quantum_travel: { state: 'QUANTUM_TRAVEL_STATE_TRAVELING' } })).id, 'pilot_nav');
  assert.equal(detectPlayerContext(vehicleFrame({ quantum_travel: { state: 'ALIGNING' } })).id, 'pilot_nav');
  assert.equal(detectPlayerContext(vehicleFrame({ flight: { state: { is_landed: true, gear: 'RETRACTED' } } })).id, 'pilot_landed');
  assert.equal(detectPlayerContext(vehicleFrame({ flight: { state: { is_landed: false, gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED' } } })).id, 'pilot_landed');
  assert.equal(detectPlayerContext(vehicleFrame({ flight: { state: { is_landed: false, gear: 'DEPLOYING' } } })).id, 'pilot_landed');
  // 已着陆优先于 NAV：停机坪上的 NAV 仍应提供起落架/舱门/灯光页面
  assert.equal(detectPlayerContext(vehicleFrame({ master_mode: { mode: 'NAV' }, flight: { state: { is_landed: true, gear: 'DEPLOYED' } } })).id, 'pilot_landed');
});

test('玩家状态自动检测：炮手、采矿、回收、扫描与失能', () => {
  const withOperator = (operator, role = 'ACTOR_CREW_ROLE_CREW') => {
    const frame = vehicleFrame(); frame.actor.state.crew_role = role; frame.actor.state.operator_mode = operator; return frame;
  };
  assert.equal(detectPlayerContext(withOperator('ACTOR_OPERATOR_MODE_MINING')).id, 'mining');
  assert.equal(detectPlayerContext(withOperator('SALVAGE')).id, 'salvage');
  assert.equal(detectPlayerContext(withOperator('ACTOR_OPERATOR_MODE_SCANNING')).id, 'scanning');
  assert.equal(detectPlayerContext(withOperator('ACTOR_OPERATOR_MODE_COMBAT')).id, 'gunner');
  assert.equal(detectPlayerContext(withOperator('TURRET')).id, 'gunner');
  assert.equal(detectPlayerContext(withOperator('ACTOR_OPERATOR_MODE_MISSILE')).id, 'gunner');
  assert.equal(detectPlayerContext(withOperator('FLIGHT', 'ACTOR_CREW_ROLE_GUNNER')).id, 'gunner');
  // 回归：战斗机/多用途飞船的驾驶员在 COMBAT 操作模式下仍是飞行员，不能误切到炮手布局。
  assert.equal(detectPlayerContext(withOperator('ACTOR_OPERATOR_MODE_COMBAT', 'ACTOR_CREW_ROLE_PILOT')).id, 'pilot_scm');
  const landedPilotCombat = withOperator('COMBAT', 'PILOT');
  landedPilotCombat.vehicle.state.flight.state.is_landed = true;
  landedPilotCombat.vehicle.state.flight.state.gear = 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED';
  assert.equal(detectPlayerContext(landedPilotCombat).id, 'pilot_landed');
  const navPilotCombat = withOperator('COMBAT', 'ACTOR_CREW_ROLE_PILOT');
  navPilotCombat.vehicle.state.master_mode.mode = 'VEHICLE_MASTER_MODE_NAVIGATION';
  assert.equal(detectPlayerContext(navPilotCombat).id, 'pilot_nav');
  assert.equal(detectPlayerContext(vehicleFrame(), { dead: true }).id, 'incapacitated');
  const zeroHealth = { actor: { state: { locomotion: 'ACTOR_LOCOMOTION_STATE_ON_FOOT' }, vitals: { health: { current: 0, max: 100 } } } };
  assert.equal(detectPlayerContext(zeroHealth).id, 'incapacitated');
  assert.equal(detectPlayerContext({ actor: { state: { locomotion: 'ON_FOOT' }, vitals: { health: { current: 25, max: 100 } } } }).id, 'on_foot');
});

test('自动页解析：状态到内置页一一对应，失能/未知不会误发动作', () => {
  const deck = createDefaultDeck();
  for (const [contextId, pageId] of [['pilot_scm', 'pilot_scm'], ['pilot_nav', 'pilot_nav'], ['pilot_landed', 'pilot_landed'], ['gunner', 'gunner'], ['mining', 'mining'], ['salvage', 'salvage'], ['scanning', 'scanning'], ['on_foot', 'on_foot'], ['eva', 'on_foot']]) {
    assert.equal(resolveAutoPage(deck, contextId).id, pageId);
  }
  assert.equal(resolveAutoPage(deck, 'incapacitated'), null);
  assert.equal(resolveAutoPage(deck, 'unknown'), null);
  assert.equal(resolveAutoPage(deck, 'not-a-context'), null);
});

test('规范化损坏配置：保留内置、补默认、清非法键、固定12槽', () => {
  const raw = {
    version: 999, autoFollow: 0, activePageId: 'missing',
    pages: [
      { id: 'pilot_scm', title: '  我的  驾驶  ', contexts: ['pilot_scm', 'bogus', 'pilot_scm'], keys: ['v_lights', 'evil_action', '__deck_prev__', 42, null] },
      { id: 'My Cool Page!!', title: '', icon: '<bad>', contexts: ['gunner'], keys: ['mobiglas'] },
      { id: 'pilot_scm', title: '重复内置应丢弃', keys: [] },
      null, 'broken',
    ],
  };
  const deck = normalizeDeckConfig(raw);
  assert.equal(deck.version, 2);
  assert.equal(deck.autoFollow, false);
  assert.equal(deck.manualOverride, false);
  assert.equal(deck.pages.length, 10); // 1 修改内置 + 1 自定义 + 8 个缺失内置
  const pilot = deck.pages.find((page) => page.id === 'pilot_scm');
  assert.equal(pilot.title, '我的 驾驶');
  assert.deepEqual(pilot.contexts, ['pilot_scm']);
  assert.equal(pilot.keys.length, 12);
  assert.deepEqual(pilot.keys.slice(0, 6), ['v_lights', null, '__deck_prev__', null, null, null]);
  const custom = deck.pages.find((page) => !page.builtin);
  assert.equal(custom.id, 'my-cool-page');
  assert.equal(custom.icon, 'custom');
  assert.equal(custom.title, '自定义 1');
  assert.equal(custom.keys[0], 'mobiglas');
  assert.equal(custom.keys.length, 12);
  assert.equal(deck.activePageId, pilot.id);
  for (const id of ['pilot_nav', 'pilot_landed', 'gunner', 'mining', 'salvage', 'scanning', 'on_foot', 'social']) assert.ok(deck.pages.some((page) => page.id === id));
  // 自定义页排在内置之前并声明 gunner，内置 gunner 的重复 context 被移除，保证唯一。
  assert.deepEqual(custom.contexts, ['gunner']);
  assert.deepEqual(deck.pages.find((page) => page.id === 'gunner').contexts, []);
});

test('规范化边界：完全非法输入回默认，页数不超上限且内置永不丢失', () => {
  assert.deepEqual(normalizeDeckConfig(null), createDefaultDeck());
  assert.deepEqual(normalizeDeckConfig('bad'), createDefaultDeck());
  assert.deepEqual(normalizeDeckConfig([]), createDefaultDeck());
  assert.deepEqual(parseStoredDeck('{broken'), null);
  assert.deepEqual(parseStoredDeck(''), null);
  assert.deepEqual(parseStoredDeck('[]'), null);
  const raw = { autoFollow: true, activePageId: 'custom-1', pages: Array.from({ length: 50 }, (_, i) => ({ id: 'custom-' + (i + 1), title: 'T' + i, keys: [] })) };
  const deck = normalizeDeckConfig(raw);
  assert.equal(deck.pages.length, DECK_MAX_PAGES);
  for (const def of defaultDeckPages()) assert.ok(deck.pages.some((page) => page.id === def.id), '丢失内置页 ' + def.id);
  assert.ok(deck.pages.length <= DECK_MAX_PAGES);
});

test('标题、上下文和自定义 ID 都会被限长和去重', () => {
  const long = '超长标题'.repeat(20);
  const deck = normalizeDeckConfig({ pages: [
    { id: 'custom-a', title: long, contexts: ['eva', 'on_foot', 'eva'], keys: [] },
    { id: 'custom-a', title: '第二个', contexts: ['on_foot'], keys: [] },
    { id: '___', title: '第三个', contexts: [], keys: [] },
  ] });
  const custom = deck.pages.filter((page) => !page.builtin);
  assert.equal(custom.length, 3);
  assert.ok(custom[0].title.length <= 24);
  assert.deepEqual(custom[0].contexts, ['on_foot', 'eva']);
  // 第二个重复 ID 被规范化出新 ID；on_foot 已被前页占用而移除。
  assert.equal(new Set(custom.map((page) => page.id)).size, 3);
  assert.deepEqual(custom[1].contexts, []);
  assert.deepEqual(custom[2].contexts, []);
});

test('自定义页：新增、改名、重排、删除并自动修正当前页', () => {
  const deck = createDefaultDeck();
  const page = addCustomDeckPage(deck);
  assert.equal(page.id, 'custom-1');
  assert.equal(page.title, '自定义 1');
  assert.equal(page.builtin, false);
  assert.deepEqual(page.contexts, []);
  assert.equal(page.keys.length, 12);
  page.title = '采矿快捷';
  page.keys[0] = 'v_lights';
  deck.activePageId = page.id;
  assert.equal(moveDeckPage(deck, page.id, -1), true);
  assert.equal(deck.pages[deck.pages.length - 2].id, page.id);
  assert.equal(moveDeckPage(deck, page.id, 999), true);
  assert.equal(deck.pages[deck.pages.length - 1].id, page.id);
  assert.equal(moveDeckPage(deck, page.id, 1), false);
  assert.equal(deleteCustomPage(deck, 'pilot_scm'), false, '内置页不可删除');
  assert.equal(deleteCustomPage(deck, page.id), true);
  assert.equal(deck.pages.some((entry) => entry.id === page.id), false);
  assert.notEqual(deck.activePageId, page.id);
  assert.equal(deck.pages.some((entry) => entry.id === deck.activePageId), true);
});

test('自动切入条件可自定义且全配置唯一', () => {
  const deck = createDefaultDeck();
  const custom = addCustomDeckPage(deck);
  assignAutoContext(deck, custom.id, 'pilot_nav', true);
  assert.deepEqual(custom.contexts, ['pilot_nav']);
  assert.deepEqual(deck.pages.find((page) => page.id === 'pilot_nav').contexts, []);
  assert.equal(resolveAutoPage(deck, 'pilot_nav').id, custom.id);
  assignAutoContext(deck, 'pilot_scm', 'gunner', true);
  assert.ok(deck.pages.find((page) => page.id === 'pilot_scm').contexts.includes('gunner'));
  assert.ok(!deck.pages.find((page) => page.id === 'gunner').contexts.includes('gunner'));
  assignAutoContext(deck, 'pilot_scm', 'gunner', false);
  assert.equal(resolveAutoPage(deck, 'gunner'), null);
  assignAutoContext(deck, custom.id, 'not-real', true);
  assert.deepEqual(custom.contexts, ['pilot_nav']);
});

test('恢复内置页只替换该页，恢复全部则完全回默认', () => {
  const deck = createDefaultDeck();
  const pilot = deck.pages.find((page) => page.id === 'pilot_scm');
  pilot.title = '被改坏'; pilot.keys.fill(null);
  moveDeckPage(deck, 'pilot_scm', 2);
  assert.equal(resetBuiltinPage(deck, 'pilot_scm'), true);
  const restored = deck.pages.find((page) => page.id === 'pilot_scm');
  assert.equal(restored.title, '飞行驾驶');
  assert.equal(restored.keys[0], 'v_power_toggle_shields');
  assert.deepEqual(restored.contexts, ['pilot_scm']);
  assert.equal(resetBuiltinPage(deck, 'custom-1'), false);
  const fresh = resetAllDeck();
  assert.deepEqual(fresh, createDefaultDeck());
  assert.notEqual(fresh, deck);
});

test('序列化往返保留自定义、自动开关和当前页，不写入临时字段', () => {
  const deck = createDefaultDeck();
  deck.autoFollow = false;
  const custom = addCustomDeckPage(deck);
  custom.title = '我的舰桥';
  custom.keys[3] = 'foip_pushtotalk';
  assignAutoContext(deck, custom.id, 'eva', true);
  deck.activePageId = custom.id;
  deck.manualOverride = true;
  deck.transient = 'drop-me';
  const json = serializeDeckConfig(deck);
  assert.equal(json.includes('manualOverride'), false);
  assert.equal(json.includes('transient'), false);
  const restored = parseStoredDeck(json);
  assert.equal(restored.autoFollow, false);
  assert.equal(restored.activePageId, custom.id);
  assert.equal(restored.manualOverride, false);
  const copy = restored.pages.find((page) => page.id === custom.id);
  assert.equal(copy.title, '我的舰桥');
  assert.equal(copy.keys[3], 'foip_pushtotalk');
  assert.deepEqual(copy.contexts, ['eva']);
  assert.equal(resolveAutoPage(restored, 'eva').id, custom.id);
  assert.equal(resolveAutoPage(restored, 'on_foot').id, 'on_foot');
});
