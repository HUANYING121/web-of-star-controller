/* Web of Star Controller — 原生 ESM，无外部依赖。所有遥测文本只通过 textContent 写入。 */

import { ACTION_CATALOG } from './catalog.js?v=20261220-0510';
import {
  LifeTracker, ShipWatch, MissionWatch, evaluateControl, requiresHoldConfirmation,
  HOLD_TO_CONFIRM_MS, atmosphereBand,
} from './insights.js?v=20261220-0510';
import {
  DECK_SLOTS, DECK_SYSTEM_ACTIONS, DECK_CONTEXTS, DECK_STORAGE_KEY, isDeckSystemAction,
  createDefaultDeck, normalizeDeckConfig, parseStoredDeck, serializeDeckConfig,
  detectPlayerContext, resolveAutoPage, assignAutoContext, addCustomDeckPage,
  deleteCustomPage, resetBuiltinPage, resetAllDeck, moveDeckPage,
  deckSwitchFamily, presentDeckControl, resolveDeckSendAction, normalizeDeckActionId, buildDeckPickerCatalog,
} from './deck.js?v=20261220-0510';
import { initI18n, setLanguage, isEnglish } from './i18n.js?v=20261220-0510';

const $ = (id) => document.getElementById(id);
const API_HEADERS = { 'X-Control-Client': 'web-of-star-controller' };
const DEFAULT_ENDPOINT = '127.0.0.1:2942';
const CLIENT_BUILD = '20261220-0510';
const SCROLL_TAP_GUARD_MS = 380;
const PRESS_MOVE_CANCEL_PX = 12;

const state = {
  authenticated: false,
  snapshot: null,
  config: null,
  view: 'overview',
  events: [],
  lastEventSequence: null,
  search: '',
  hold: null,
  pending: new Set(),
  results: new Map(),
  controlsSig: '',
  controlsForce: true,
  eventsSource: null,
  renderQueued: false,
  toastTimer: null,
  toastQueue: [],
  toastBusy: false,
  authCheckTimer: null,
  life: new LifeTracker(),
  ship: new ShipWatch(),
  mission: new MissionWatch(),
  insights: { life: { dead: false, changed: false, deadSince: null }, ship: null, mission: null },
  insightLog: [],
  insightSeq: 0,
  dangerArm: null,
  lastScrollAt: 0,
  renderFailures: {},
  deck: {
    config: createDefaultDeck(), loaded: false, context: detectPlayerContext(null), manualOverride: false,
    edit: false, pickerSlot: null, pickerSearch: '', pickerTab: 'actions', pageEditor: false,
    revision: 0, lastAutoSwitch: null, storageAvailable: true,
  },
};

// ---------- small DOM helpers ----------
function h(tag, props = {}, ...children) {
  // 容错：第二个参数必须是属性对象；若调用方直接传入文本、数字或节点，自动视为子内容。
  if (props === null || (typeof props !== 'object' && typeof props !== 'function') || Array.isArray(props) || props instanceof Node) { children.unshift(props); props = {}; }
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (/^on[A-Z]/.test(key) && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  const append = (child) => {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { child.forEach(append); return; }
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  };
  children.forEach(append);
  return el;
}

function icon(name, cls = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  if (cls) svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function card(iconName, title, note, ...children) {
  const head = h('div', { class: 'card-head' }, h('div', { class: 'card-title' }, icon(iconName), title), note ? h('span', { class: 'card-note' }, note) : null);
  return h('div', { class: 'card' }, head, ...children);
}

function chip(text, tone = '', withDot = true) {
  return h('span', { class: `chip ${tone}`.trim() }, withDot ? h('span', { class: 'dot' }) : null, text);
}

function emptyState(title, detail = '') {
  return h('div', { class: 'empty' }, h('div', {}, title), detail ? h('div', { class: 'small', style: { marginTop: '5px' } }, detail) : null);
}

// ---------- numbers and domain labels ----------
const num = (v) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
// 游戏的 float 遥测会用 FLT_MAX（约 3.4028235e38）表示“未提供”；不要把它当成真实读数。
const flightNumber = (v, limit = 1000000) => { const n = num(v); return n === null || Math.abs(n) >= limit ? null : n; };
const flightFixed = (v, digits = 1, fallback = '—', limit = 1000000) => fixed(flightNumber(v, limit), digits, fallback);
const flightInteger = (v, fallback = '—', limit = 1000000) => integer(flightNumber(v, limit), fallback);
const fixed = (v, digits = 1, fallback = '—') => { const n = num(v); return n === null ? fallback : n.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits }); };
const integer = (v, fallback = '—') => { const n = num(v); return n === null ? fallback : Math.round(n).toLocaleString('zh-CN'); };
const pct = (ratio, digits = 0) => { const n = num(ratio); return n === null ? '—' : `${(Math.max(0, Math.min(1, n)) * 100).toFixed(digits)}%`; };
const ratioOf = (gauge) => { const c = num(gauge?.current), m = num(gauge?.max); return c === null || !m || m <= 0 ? null : Math.max(0, Math.min(1, c / m)); };
const labelOf = (map, value, fallback = '—') => (value === undefined || value === null || value === '' ? fallback : map[value] || String(value).replace(/_/g, ' '));
const clock = (ms) => { const n = num(ms); if (n === null) return '—'; const d = new Date(n); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }); };

const GAME_STATE = { GAME_STATE_UNSPECIFIED: '未知', GAME_STATE_FRONT_END: '主菜单', GAME_STATE_LOADING: '载入中', GAME_STATE_IN_GAME: '游戏世界' };
const VEHICLE_TYPE = { VEHICLE_TYPE_UNSPECIFIED: '未知', VEHICLE_TYPE_SPACESHIP: '宇宙飞船', VEHICLE_TYPE_GROUND: '地面载具', VEHICLE_TYPE_GRAVLEV: '悬浮载具', VEHICLE_TYPE_BOAT: '船只' };
const MASTER_MODE = { VEHICLE_MASTER_MODE_UNSPECIFIED: '未设定', VEHICLE_MASTER_MODE_NAVIGATION: '导航 NAV', VEHICLE_MASTER_MODE_SCM: 'SCM', VEHICLE_MASTER_MODE_STEALTH: '隐身' };
const DEPLOY = { VEHICLE_COMPONENT_DEPLOYMENT_STATE_UNSPECIFIED: '未知', VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED: '已收起', VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING: '展开中', VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED: '已展开', VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING: '收起中' };
const DOOR_OPEN = { DOOR_OPEN_STATE_UNSPECIFIED: '未知', DOOR_OPEN_STATE_OPENED: '已打开', DOOR_OPEN_STATE_CLOSED: '已关闭' };
const DOOR_LOCK = { DOOR_LOCK_STATE_UNSPECIFIED: '未知', DOOR_LOCK_STATE_UNLOCKED: '未上锁', DOOR_LOCK_STATE_LOCKED: '已上锁' };
const QT_STATE = { QUANTUM_TRAVEL_STATE_UNSPECIFIED: '未知', QUANTUM_TRAVEL_STATE_OFF: '已关闭', QUANTUM_TRAVEL_STATE_IDLE: '就绪', QUANTUM_TRAVEL_STATE_ALIGNING: '校准中', QUANTUM_TRAVEL_STATE_TRAVELING: '跃迁中', QUANTUM_TRAVEL_STATE_COOLDOWN: '冷却中' };
const COUNTER = { COUNTERMEASURE_TYPE_UNSPECIFIED: '反制措施', COUNTERMEASURE_TYPE_DECOY: '热诱饵', COUNTERMEASURE_TYPE_NOISE: '箔条干扰' };
const LOCOMOTION = { ACTOR_LOCOMOTION_STATE_UNSPECIFIED: '未知', ACTOR_LOCOMOTION_STATE_ON_FOOT: '徒步', ACTOR_LOCOMOTION_STATE_EVA: '舱外活动 EVA', ACTOR_LOCOMOTION_STATE_SEATED: '就座' };
const CREW_ROLE = { ACTOR_CREW_ROLE_UNSPECIFIED: '船员', ACTOR_CREW_ROLE_PILOT: '飞行员 / 驾驶员', ACTOR_CREW_ROLE_GUNNER: '炮手', ACTOR_CREW_ROLE_CREW: '其他船员' };
const OPERATOR_MODE = { ACTOR_OPERATOR_MODE_UNSPECIFIED: '未知', ACTOR_OPERATOR_MODE_INACTIVE: '未选择模式', ACTOR_OPERATOR_MODE_FLIGHT: '飞行', ACTOR_OPERATOR_MODE_COMBAT: '战斗', ACTOR_OPERATOR_MODE_TURRET: '炮塔', ACTOR_OPERATOR_MODE_MISSILE: '导弹操作', ACTOR_OPERATOR_MODE_SCANNING: '扫描', ACTOR_OPERATOR_MODE_MINING: '采矿', ACTOR_OPERATOR_MODE_QUANTUM_NAVIGATION: '量子导航', ACTOR_OPERATOR_MODE_REFUEL: '加油', ACTOR_OPERATOR_MODE_SALVAGE: '回收' };
const ANNUNCIATOR = { ANNUNCIATOR_STATE_UNSPECIFIED: '未知', ANNUNCIATOR_STATE_NOMINAL: '正常', ANNUNCIATOR_STATE_OFF: '关闭', ANNUNCIATOR_STATE_MINOR_FLASHING: '轻微 · 闪烁', ANNUNCIATOR_STATE_MINOR_ON: '轻微', ANNUNCIATOR_STATE_MAJOR_FLASHING: '严重 · 闪烁', ANNUNCIATOR_STATE_MAJOR_ON: '严重' };
const GAME_EVENT = { GAME_EVENT_TYPE_UNSPECIFIED: '未知事件', GAME_EVENT_TYPE_ACTOR_SPAWN: '角色进入世界', GAME_EVENT_TYPE_ACTOR_DEAD: '角色死亡', GAME_EVENT_TYPE_ACTOR_ENTER_SEAT: '进入座位 / 驾驶位', GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT: '离开座位', GAME_EVENT_TYPE_ACTOR_RESPAWN: '角色重生', GAME_EVENT_TYPE_ACTOR_DOWNED: '角色倒地失能' };

const annunciatorNames = { pwr: '动力', wpn: '武器', thr: '推进器', shld: '护盾', cool: '冷却', qdrv: '量子驱动', radr: '雷达', prox: '近距告警', hit: '受击', misl: '导弹告警' };
const powerNames = { powerplants: '反应堆', engines: '主引擎', weapons: '武器', coolers: '冷却器', life_support: '生命维持', gravity_generators: '重力发生器', sensors: '传感器', shield_generators: '护盾发生器', shield_emitters: '护盾发射器' };
const ifcsNames = { ifcs_coupled: '飞行耦合', ifcs_esp: '精确瞄准增强 ESP', ifcs_gravity_compensation: '重力补偿', ifcs_g_safe: 'G-Safe 过载保护', ifcs_cruise_mode: '巡航油门模式', ifcs_speed_limiter: '速度限制器', ifcs_proximity_assist: '近距防撞辅助', ifcs_proximity_assist_landing: '着陆近距辅助', ifcs_stability: '稳定性辅助', ifcs_core: 'IFCS 核心', ifcs_wind_compensation: '风力补偿', ifcs_command_behaviour: '操控面行为' };
const flightFlagNames = { ifcs_spacebreak_enables_boost: '刹车联动加力', advanced_hud_enabled_scm: '高级 HUD（SCM）', advanced_hud_enabled_nav: '高级 HUD（NAV）', advanced_hud_labels: '高级 HUD 标签', course_prediction: '航迹预测', ifcs_g_safe_disabled_by_boost: '加力时解除 G-Safe', flight_light_amplification: '座舱夜视增强' };

function cardinal(deg) { const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']; const n = num(deg); return n === null ? '—' : dirs[Math.round((((n % 360) + 360) % 360) / 45) % 8]; }
function duration(seconds) { const n = num(seconds); if (n === null) return '—'; const s = Math.max(0, Math.ceil(n)); if (s >= 3600) return `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function distance(meters) { const n = num(meters); if (n === null) return '—'; const a = Math.abs(n); if (a >= 1e9) return `${(n / 1e9).toFixed(2)} Gm`; if (a >= 1e6) return `${(n / 1e6).toFixed(2)} Mm`; if (a >= 1000) return `${(n / 1000).toFixed(1)} km`; return `${Math.round(n)} m`; }
function remaining(ms, now) { const n = num(ms); if (n === null) return '无时限'; const left = Math.max(0, n - num(now)); if (left <= 0) return '已到期'; const total = Math.ceil(left / 1000); if (total >= 3600) return `${Math.floor(total / 3600)} 小时 ${Math.floor(total % 3600 / 60)} 分`; const m = Math.floor(total / 60), s = total % 60; return m ? `${m} 分 ${s} 秒` : `${s} 秒`; }

// ---------- API ----------
async function api(path, method = 'GET', body, extraHeaders = {}) {
  const options = { method, credentials: 'same-origin', headers: { ...API_HEADERS, ...extraHeaders } };
  if (body !== undefined) { options.headers['Content-Type'] = 'application/json'; options.body = JSON.stringify(body); }
  try {
    const response = await fetch(path, options);
    let data = null;
    try { data = await response.json(); } catch { /* empty or non-JSON */ }
    if (response.status === 401 && path !== '/api/auth/pin') sessionExpired();
    return { httpOk: response.ok, status: response.status, data: data || {}, headers: response.headers };
  } catch {
    return { httpOk: false, status: 0, data: { ok: false, error: 'network_error' }, headers: new Headers() };
  }
}

const API_ERROR = {
  unauthorized: '后台会话暂时失效，请刷新页面。',
  invalid_endpoint: '地址格式无效，请输入本机地址，例如 127.0.0.1:2942。', invalid_passphrase: '请输入游戏内的遥测口令（1–128 个可见字符）。',
  invalid_action: '动作名称无效。', not_connected: '尚未连接游戏遥测，请先连接并等待实时数据。', action_not_allowed: '游戏当前未将此动作列入白名单。',
  invalid_hold_ms: '长按时长须在 250–10000 毫秒之间。', hold_not_allowed: '该动作不支持长按，请轻点触发。', rate_limited: '操作过快，请稍候再试。',
  network_error: '无法联系控制中心，请检查电脑上的后台服务与局域网连接。', forbidden: '请求来源校验失败，请刷新页面。', invalid_json: '请求格式无效。', internal_error: '控制中心内部出现错误，请查看后台日志。',
};
const apiError = (data) => API_ERROR[data?.error] || `请求失败：${data?.error || '未知错误'}`;

function reportClientError(kind, error, extra = {}) {
  try {
    const info = error && typeof error === 'object' ? error : { message: String(error ?? '未知错误') };
    fetch('/api/client-error', {
      method: 'POST', keepalive: true,
      headers: { ...API_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, build: CLIENT_BUILD, view: state.view, message: info.message || String(error), stack: info.stack || '', ...extra }),
    }).catch(() => {});
  } catch { /* 诊断失败不能影响页面 */ }
}

const TRIGGER_STATUS = {
  ok: ['已执行', 'ok'], rate_limited: ['操作过快', 'warn'], map_inactive: ['当前不可用', 'fail'], unknown_action: ['未被接受', 'fail'],
  failed: ['执行失败', 'fail'], hold_not_allowed: ['不支持长按', 'fail'], filtered: ['被游戏拦截', 'warn'], unspecified: ['结果未知', 'warn'],
};
const triggerMeta = (status) => TRIGGER_STATUS[status] || [String(status || '未知'), 'warn'];

// ---------- actions catalogue ----------
const GROUPS = ['飞行操控', '武器系统', '能源与防御', '舰体机构', '乘员座位', '行动模式', '玩家行动', '表情动作', '回收作业', '采矿作业', '扫描探测', '其他动作'];
// 目录快照之外仍可能由旧版游戏或演示器返回的动作，复用语义最接近的官方游戏图标。
const ACTION_ICON_FALLBACKS = {
  v_master_mode_set_stealth: ACTION_CATALOG.v_master_mode_set_scm?.icon,
  v_lower: ACTION_CATALOG.v_deploy_landing_system?.icon,
  v_nav: ACTION_CATALOG.v_master_mode_set_nav?.icon,
  v_scm: ACTION_CATALOG.v_master_mode_set_scm?.icon,
};
const KNOWN_ACTIONS = {
  v_flight_advanced_hud_toggle: ['高级 HUD', '飞行操控'], v_ifcs_command_toggle: ['操控面稳定', '飞行操控'], v_ifcs_core_toggle: ['IFCS 核心', '飞行操控'],
  v_ifcs_gravity_compensation_toggle: ['重力补偿', '飞行操控'], v_ifcs_proximity_assist_toggle: ['近距防撞辅助', '飞行操控'], v_ifcs_reset_gmeter_max: ['重置峰值过载', '飞行操控'],
  v_ifcs_speed_limiter_toggle: ['速度限制器', '飞行操控'], v_ifcs_stability_toggle: ['稳定性辅助', '飞行操控'], v_ifcs_throttle_swap_mode: ['巡航油门模式', '飞行操控'],
  v_ifcs_toggle_esp: ['精确瞄准增强 ESP', '武器系统'], v_ifcs_toggle_gforce_safety: ['G-Safe 过载保护', '飞行操控'], v_ifcs_vector_decoupling_toggle: ['飞行耦合 / 解耦', '飞行操控'],
  v_ifcs_wind_compensation_toggle: ['风力补偿', '飞行操控'], v_invoke_ping: ['扫描脉冲', '飞行操控'], v_light_amplification_toggle: ['座舱夜视增强', '舰体机构'],
  v_lights: ['外部灯光', '舰体机构'], v_master_mode_set_scm: ['主模式：SCM', '飞行操控'], v_master_mode_set_nav: ['主模式：导航 NAV', '飞行操控'],
  v_master_mode_set_stealth: ['主模式：隐身', '飞行操控'], v_operator_mode_cycle_forward: ['下一个操作员模式', '飞行操控'], v_power_toggle: ['全舰电源', '能源与防御'],
  v_power_toggle_shields: ['护盾电源', '能源与防御'], v_power_toggle_thrusters: ['推进器电源', '能源与防御'], v_power_toggle_weapons: ['武器电源', '能源与防御'],
  v_toggle_all_doorlocks: ['全体门锁', '舰体机构'], v_toggle_all_doors: ['全体舱门', '舰体机构'], v_toggle_landing_system: ['起落架系统', '舰体机构'],
  v_transform_deploy: ['展开变形机构', '舰体机构'], v_transform_retract: ['收起变形机构', '舰体机构'], v_vtol_toggle: ['VTOL 垂直起降', '舰体机构'],
  v_weapon_gimbals_state_toggle: ['武器云台锁定', '武器系统'], v_weapon_pip_combination_type_toggle: ['合并准星', '武器系统'], v_weapon_pip_fade_toggle: ['准星淡出', '武器系统'],
  v_weapon_pip_prec_line_toggle: ['精确瞄准线', '武器系统'], v_weapon_pip_toggle_lead_lag: ['射击提前量', '武器系统'], v_weapon_staggered_fire_toggle: ['武器错序射击', '武器系统'],
  v_weapon_ui_scale_toggle: ['武器界面缩放', '武器系统'],
};
function actionInfo(id) {
  const known = KNOWN_ACTIONS[id];
  const catalog = ACTION_CATALOG[id];
  const icon = catalog?.icon || ACTION_ICON_FALLBACKS[id] || null;
  if (known) return { name: isEnglish() ? (catalog?.shortLabel || known[0]) : known[0], group: known[1], raw: id, icon, shortLabel: catalog?.shortLabel, sourceCategory: catalog?.sourceCategory };
  if (catalog) return { name: isEnglish() ? (catalog.shortLabel || catalog.name) : catalog.name, group: catalog.group, raw: id, shortLabel: catalog.shortLabel, sourceCategory: catalog.sourceCategory, icon };
  const label = String(id || '').replace(/^v_/, '').replace(/_/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return { name: label || '未命名动作', group: '其他动作', raw: id, icon };
}

// 动作库按“一个功能一项”展示：on/off/toggle/set 变体已合并成单键开关或单键循环。
function deckPickerEntries() {
  return buildDeckPickerCatalog().map((entry) => {
    const info = actionInfo(entry.id);
    return { ...entry, info: { ...info, name: isEnglish() ? info.name : entry.name, group: entry.group, shortLabel: '' } };
  });
}

function actionGlyph(info, extraClass = '') {
  const glyph = h('span', { class: `action-glyph ${extraClass}`.trim(), 'aria-hidden': 'true' });
  if (!info?.icon) { glyph.classList.add('no-icon'); glyph.textContent = '◇'; return glyph; }
  const mask = `url("${info.icon}")`;
  glyph.classList.add('has-icon');
  glyph.style.setProperty('-webkit-mask-image', mask); glyph.style.setProperty('mask-image', mask);
  glyph.style.setProperty('-webkit-mask-repeat', 'no-repeat'); glyph.style.setProperty('mask-repeat', 'no-repeat');
  glyph.style.setProperty('-webkit-mask-position', 'center'); glyph.style.setProperty('mask-position', 'center');
  glyph.style.setProperty('-webkit-mask-size', 'contain'); glyph.style.setProperty('mask-size', 'contain');
  return glyph;
}

// ---------- telemetry insights ----------
const CRITICAL_NAMES = { shields_down: '护盾已全部失效', hull: '船体进入临界区', hydrogen: '氢燃料进入临界区', quantum: '量子燃料进入临界区' };

function atmosphereText(value) {
  const n = num(value);
  if (n === null) return '—';
  const band = atmosphereBand(n);
  return band ? `${band.name} · ${band.code}` : '—';
}

function pushInsight({ tone = 'info', title, detail = '', notify = true }) {
  if (!title) return;
  const entry = { id: ++state.insightSeq, at: Date.now(), tone, title, detail };
  state.insightLog.unshift(entry);
  if (state.insightLog.length > 30) state.insightLog.length = 30;
  if (notify) toast(`${title}${detail ? ` · ${detail}` : ''}`, tone === 'bad' ? 'error' : tone === 'warn' ? 'warn' : 'ok', 3800);
}

function sparkline(samples, key, tone, label) {
  const values = (Array.isArray(samples) ? samples : []).map((sample) => ({ at: sample.at, value: num(sample[key]) })).filter((sample) => sample.value !== null);
  const latest = values.length ? values[values.length - 1].value : null;
  const summary = latest === null ? '暂无数据' : `当前 ${Math.round(Math.max(0, Math.min(1, latest)) * 100)}% · ${values.length} 个采样`;
  const wrap = h('div', { class: 'trend-panel' }, h('div', { class: 'trend-head' }, h('span', {}, label), h('b', {}, summary)));
  if (values.length < 2) {
    wrap.append(h('div', { class: 'trend-empty' }, '样本积累中，约每秒记录一个点…'));
    return wrap;
  }
  const W = 240, H = 58, PAD = 5;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', `sparkline is-${tone}`); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${label}最近一分钟趋势，${summary}`);
  for (const ratio of [0.25, 0.5, 0.75]) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    const y = PAD + (1 - ratio) * (H - PAD * 2);
    line.setAttribute('x1', '0'); line.setAttribute('x2', String(W)); line.setAttribute('y1', y.toFixed(1)); line.setAttribute('y2', y.toFixed(1)); line.setAttribute('class', 'spark-guide');
    svg.append(line);
  }
  const points = values.map((sample, index) => {
    const x = PAD + (index / (values.length - 1)) * (W - PAD * 2);
    const y = PAD + (1 - Math.max(0, Math.min(1, sample.value))) * (H - PAD * 2);
    return [x, y];
  });
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' '));
  path.setAttribute('class', 'spark-trace'); svg.append(path);
  const [lastX, lastY] = points[points.length - 1];
  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dot.setAttribute('cx', lastX.toFixed(1)); dot.setAttribute('cy', lastY.toFixed(1)); dot.setAttribute('r', '2.8'); dot.setAttribute('class', 'spark-dot'); svg.append(dot);
  wrap.append(svg, h('div', { class: 'trend-scale' }, h('span', {}, '0%'), h('span', {}, '最近一分钟 · 最多 60 点'), h('span', {}, '100%')));
  return wrap;
}

function insightLogNode(limit = 5) {
  if (!state.insightLog.length) return h('div', { class: 'small muted insight-empty' }, '尚无推断提醒。任务、临界状态和角色生命变化会记录在这里。');
  return h('div', { class: 'insight-log' }, ...state.insightLog.slice(0, limit).map((entry) => h('div', { class: `insight-row is-${entry.tone}` }, h('time', {}, clock(entry.at)), h('div', {}, h('strong', {}, entry.title), entry.detail ? h('span', {}, entry.detail) : null))));
}

function derivedCard(includeLog = true) {
  const ship = state.insights.ship;
  if (!ship) return card('pulse', '趋势与状态推断', '等待遥测', emptyState('尚无舰船样本', '收到实时飞船遥测后，这里会显示回充、消耗、加速度和临界状态推断。'));
  const chips = [];
  if (ship.frozen) chips.push(chip('数据已冻结 · 推断暂停', 'warn'));
  if (!ship.active && !ship.frozen) chips.push(chip('遥测不可用 · 趋势历史已重置', 'warn'));
  if (ship.recharging) chips.push(chip('护盾回充中', 'on'));
  if (ship.draining === 'hydrogen') chips.push(chip('氢燃料正在消耗', 'warn'));
  if (ship.draining === 'quantum') chips.push(chip('量子燃料正在消耗', 'warn'));
  if (ship.acceleration !== null && ship.acceleration !== undefined) {
    const a = num(ship.acceleration);
    if (a !== null) chips.push(chip(`加速度 ${a > 0.05 ? '+' : ''}${fixed(a, 1)} m/s² ${a > 0.05 ? '↑' : a < -0.05 ? '↓' : '→'}`));
  }
  for (const key of ship.criticals || []) chips.push(chip(CRITICAL_NAMES[key] || key, 'bad'));
  if (!chips.length) chips.push(chip(ship.frozen ? '保留最后一次推断' : '实时推断 · 暂无异常', ship.frozen ? 'warn' : 'on'));
  const trend = ship.trend || [];
  return card('pulse', '趋势与状态推断', ship.frozen ? '已冻结' : ship.active ? '实时分析 · 不上报游戏' : '已暂停', h('div', { class: 'annunciators' }, ...chips), h('div', { class: 'trend-grid' }, sparkline(trend, 'shields', 'shield', '护盾总量'), sparkline(trend, 'hull', 'hull', '船体完整度')), includeLog ? h('div', { class: 'section-title' }, '近期推断提醒') : null, includeLog ? insightLogNode(5) : null);
}

// ---------- shared visual pieces ----------
function barRow(label, ratio, text, lowWarn = 0.35, lowBad = 0.18) {
  const r = num(ratio); const value = r === null ? 0 : Math.max(0, Math.min(1, r));
  const tone = r === null ? '' : value <= lowBad ? 'bad' : value <= lowWarn ? 'warn' : '';
  return h('div', { class: 'bar-row' }, h('span', { class: 'bar-label' }, label), h('div', { class: 'bar' }, h('i', { class: tone, style: { width: `${value * 100}%` } })), h('span', { class: 'bar-value' }, text));
}

function kv(rows) {
  return h('div', { class: 'kv' }, ...rows.filter(Boolean).map(([key, value]) => h('div', { class: 'kv-row' }, h('span', { class: 'kv-key' }, key), value instanceof Node ? value : h('span', { class: 'kv-val' }, value ?? '—'))));
}

function metric(label, value, unit = '', tone = '') {
  return h('div', { class: `metric ${tone}`.trim() }, h('span', { class: 'metric-label' }, label), h('span', { class: 'metric-value' }, value, unit ? h('span', { class: 'metric-unit' }, ` ${unit}`) : null));
}

function headingRing(heading) {
  const rawHeading = flightNumber(heading, 720);
  const deg = rawHeading === null ? null : ((rawHeading % 360) + 360) % 360; const normalized = deg === null ? 0 : deg;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 160 160'); svg.setAttribute('class', 'ring-face'); svg.setAttribute('aria-hidden', 'true');
  let markup = '<circle cx="80" cy="80" r="72" fill="none" stroke="rgba(124,164,200,.2)" stroke-width="1"/><circle cx="80" cy="80" r="62" fill="none" stroke="rgba(124,164,200,.08)" stroke-width="7"/>';
  for (let i = 0; i < 36; i += 1) { const major = i % 3 === 0; const angle = i * 10 * Math.PI / 180; const r1 = major ? 57 : 62; const r2 = 66; markup += `<line x1="${80 + Math.sin(angle) * r1}" y1="${80 - Math.cos(angle) * r1}" x2="${80 + Math.sin(angle) * r2}" y2="${80 - Math.cos(angle) * r2}" stroke="${major ? 'rgba(143,166,183,.65)' : 'rgba(143,166,183,.28)'}" stroke-width="${major ? 1.6 : 1}"/>`; }
  markup += `<path d="M80 8 75 16H85Z" fill="#f0b163"/><circle cx="80" cy="80" r="44" fill="rgba(7,13,20,.55)" stroke="rgba(85,215,191,.18)"/>`;
  svg.innerHTML = markup; // 仅使用本函数内固定构造的 SVG 刻度，不含遥测文本
  return h('div', { class: 'heading-ring', role: 'img', 'aria-label': deg === null ? '航向暂无数据' : `航向 ${fixed(deg, 0)} 度，${cardinal(deg)}` }, svg, h('i', { class: 'needle', style: { transform: `translateX(-50%) rotate(${normalized}deg)` } }), h('div', { class: 'heading-center' }, h('span', { class: 'heading-num' }, deg === null ? '—' : `${String(Math.round(normalized) % 360).padStart(3, '0')}°`), h('span', { class: 'heading-label' }, cardinal(deg))));
}

function infoRows(rows) {
  if (!rows.length) return emptyState('暂无数据');
  return h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fit,minmax(270px,1fr))' } }, ...rows);
}

// ---------- top bar and shell ----------
function showOnly(id) {
  for (const screen of ['lockScreen', 'connectScreen', 'appShell']) $(screen).hidden = screen !== id;
}

function bannerFor(s) {
  const status = s?.status || 'disconnected';
  if (status === 'live' && s?.stale) {
    return {
      title: '遥测数据已冻结',
      detail: s.staleSince ? `超过设定时限仍没有新的游戏帧内容（自 ${clock(s.staleSince)}）；屏幕保留最后一次读数，请勿把它们当作实时状态。` : '超过设定时限仍没有新的游戏帧内容；屏幕保留最后一次读数，请勿把它们当作实时状态。',
      tone: 'warn', action: '',
    };
  }
  if (status === 'live') return null;
  const detail = s?.statusDetail && !['stream_ended', 'allowlist_timeout'].includes(s.statusDetail) ? s.statusDetail : '';
  const map = {
    disconnected: ['尚未连接游戏遥测', '连接本机游戏服务后，这里会实时显示飞船与船员状态。', 'warn', '连接游戏'],
    connecting: ['正在连接游戏遥测', '正在验证口令并读取动作白名单，请稍候。', 'info', ''],
    waiting: ['已连接，等待遥测帧', '如果游戏仍在主菜单，请进入宇宙；进入后数据会自动出现。', 'info', ''],
    unauthenticated: ['游戏口令被拒绝', '请在游戏内重新复制 Game Telemetry Passphrase，然后更新连接口令。', 'bad', '更新口令'],
    resource_exhausted: ['游戏暂时限制了遥测请求', '游戏可能因连续尝试而短暂限流，控制中心会在退避后自动重试。', 'warn', '检查口令'],
    unavailable: ['无法连接游戏遥测服务', `请确认游戏正在运行并开启 Game Telemetry；控制中心会自动重试。${detail ? ` (${detail})` : ''}`, 'warn', '连接设置'],
    error: ['遥测连接发生错误', `${detail || '请检查游戏版本与遥测设置。'}`, 'bad', '连接设置'],
  };
  const entry = map[status] || map.error;
  return { title: entry[0], detail: entry[1], tone: entry[2], action: entry[3] };
}

function renderTop(s) {
  const status = s?.status || 'disconnected';
  const stale = status === 'live' && s?.stale === true;
  let meta = {
    disconnected: ['未连接', ''], connecting: ['连接中', 'warn'], waiting: ['等待遥测', 'warn'], live: ['实时同步', 'ok'], unauthenticated: ['口令被拒', 'bad'], resource_exhausted: ['请求限流', 'warn'], unavailable: ['等待游戏', 'warn'], error: ['连接错误', 'bad'],
  }[status] || ['未连接', ''];
  if (stale) meta = ['数据冻结', 'warn'];
  $('statusText').textContent = meta[0];
  $('statusDot').className = `status-dot ${meta[1]}`.trim();
  $('statusHz').textContent = stale ? '等待新帧' : status === 'live' ? `${fixed(s.telemetryHz, 1, '0.0')} Hz` : '— Hz';
  $('gameClock').textContent = clock(s?.frame?.header?.game_time_unix_ms);
  const shell = $('appShell'); shell.classList.toggle('is-stale', stale); shell.classList.toggle('is-dead', state.insights.life?.dead === true);
  const life = $('lifeBanner');
  if (life) life.hidden = state.insights.life?.dead !== true;
  const banner = bannerFor(s); const el = $('statusBanner');
  if (!banner) { el.hidden = true; return; }
  el.hidden = false; el.className = `status-banner is-${banner.tone}`;
  $('bannerTitle').textContent = banner.title; $('bannerDetail').textContent = banner.detail;
  const action = $('bannerAction'); action.hidden = !banner.action; action.textContent = banner.action;
  action.onclick = () => { if (banner.action === '连接游戏' || banner.action === '更新口令' || banner.action === '检查口令' || banner.action === '连接设置') openConnectScreen(); };
}

function enterShell() {
  showOnly('appShell');
  state.controlsForce = true;
  scheduleRender();
}

function switchView(view) {
  if (!['overview', 'ship', 'controls', 'crew', 'settings'].includes(view)) return;
  if (state.hold) cancelHold();
  state.view = view;
  for (const button of document.querySelectorAll('.nav-item')) { const active = button.dataset.view === view; button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active)); }
  for (const section of document.querySelectorAll('.view')) section.classList.toggle('is-active', section.dataset.view === view);
  // 切换页面时立即回到顶部；关掉平滑滚动，避免 iPad 上仍停留在总览的旧滚动位置。
  const content = document.querySelector('.content');
  if (content) { content.style.scrollBehavior = 'auto'; content.scrollTop = 0; content.scrollLeft = 0; content.scrollTo?.(0, 0); }
  // 用户重新点选该页时允许再次尝试渲染。
  delete state.renderFailures[view];
  if (view === 'controls') state.controlsForce = true;
  scheduleRender();
}

function scheduleRender() {
  if (state.renderQueued) return;
  state.renderQueued = true;
  requestAnimationFrame(() => {
    state.renderQueued = false;
    if (!state.authenticated || $('appShell').hidden) return;
    const s = state.snapshot;
    renderTop(s);
    const target = $(`view-${state.view}`);
    if (!target) return;
    if (state.renderFailures[state.view]) return;
    try {
      if (state.view === 'overview') renderOverview(target, s);
      else if (state.view === 'ship') renderShip(target, s);
      else if (state.view === 'controls') renderControls(target, s);
      else if (state.view === 'crew') renderCrew(target, s);
      else renderSettings(target, s);
    } catch (error) {
      state.renderFailures[state.view] = error;
      renderFailure(target, state.view, error);
      reportClientError(`render.${state.view}`, error);
    }
  });
}

function renderFailure(root, view, error) {
  const names = { overview: '总览', ship: '飞船', controls: '控制', crew: '船员', settings: '设置' };
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error || '未知错误');
  const retry = h('button', { class: 'btn btn-primary', type: 'button' }, '重新加载页面');
  retry.addEventListener('click', () => { delete state.renderFailures[view]; scheduleRender(); });
  const copy = h('button', { class: 'btn btn-ghost', type: 'button' }, '复制错误信息');
  copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(`${detail}\n${error?.stack || ''}`); toast('错误信息已复制', 'ok'); } catch { toast('复制失败，请截图此页面', 'warn'); } });
  root.replaceChildren(h('div', { class: 'card', style: { textAlign: 'center', padding: '32px 18px' } }, h('div', { class: 'brand-mark small', style: { margin: '0 auto 12px' } }, icon('alert')), h('h2', { style: { margin: '0 0 8px', fontSize: '19px' } }, `${names[view] || '此'}页面暂时没有正确渲染`), h('p', { class: 'muted', style: { margin: '0 auto 12px', maxWidth: '560px' } }, '可以先点「重新加载页面」；如果仍然失败，请复制下方错误信息反馈给开发者。'), h('pre', { style: { textAlign: 'left', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', padding: '12px', borderRadius: '10px', background: 'rgba(0,0,0,.28)', color: 'var(--amber)', fontSize: '12px', maxHeight: '220px', overflow: 'auto' } }, detail), h('div', { class: 'settings-actions', style: { maxWidth: '260px', margin: '14px auto 0' } }, retry, copy)));
}

function vitalTile(name, gauge) {
  const r = ratioOf(gauge);
  const tone = r === null ? '' : r <= 0.25 ? 'bad' : r <= 0.5 ? 'warn' : '';
  return h('div', { class: 'vital-mini' }, h('div', { class: 'vital-head' }, h('span', { class: 'vital-name' }, name), h('span', { class: 'vital-num', style: { fontSize: '14px' } }, r === null ? '—' : `${Math.round(r * 100)}%`)), h('div', { class: 'bar' }, h('i', { class: tone, style: { width: `${(r || 0) * 100}%` } })));
}

// ---------- overview ----------
function renderOverview(root, s) {
  const frame = s?.frame;
  const vehicle = frame?.vehicle?.state;
  const actor = frame?.actor;
  const nodes = [];
  if (!frame || !vehicle) {
    const offline = !s || ['disconnected', 'connecting', 'unavailable'].includes(s.status);
    nodes.push(h('div', { class: 'card', style: { textAlign: 'center', padding: '38px 20px' } }, h('div', { class: 'brand-mark small', style: { margin: '0 auto 12px' } }, icon('brand')), h('h2', { style: { margin: '0 0 6px', fontSize: '20px' } }, offline ? '等待接入舰载遥测' : '已连接到游戏客户端'), h('p', { class: 'muted', style: { margin: '0 auto', maxWidth: '520px' } }, offline ? '在电脑上启动游戏并开启 Game Telemetry，然后在连接页输入口令。' : s?.status === 'waiting' ? '尚未收到遥测帧。如果还在主菜单，请进入宇宙并坐入飞船或载具。' : '当前帧没有飞船或载具数据。')));
  }
  if (vehicle) nodes.push(renderHero(vehicle));
  const cards = [];
  if (vehicle) {
    const fl = vehicle.flight || {}; const ins = fl.instruments || {}; const st = fl.state || {};
    const atmo = atmosphereBand(flightNumber(ins.atmospheric_density, 10000));
    cards.push(card('control', '姿态与航向', `${st.is_landed ? '已着陆' : '航行中'}${atmo ? ` · 大气${atmo.name}` : ''}`, headingRing(ins.heading), h('div', { class: 'metrics-grid', style: { marginTop: '12px' } }, metric(atmo ? `大气密度 · ${atmo.code}` : '大气密度', flightFixed(ins.atmospheric_density, 3, '—', 10000), 'kg/m³'), metric('无线电高度', flightInteger(ins.radar_altitude), 'm'), metric('升降速度', flightFixed(ins.vertical_speed_indicator, 1, '—', 100000), 'm/s'))));

    const g = ins.g_meter;
    cards.push(card('pulse', '实时飞行仪表', atmo ? `大气 ${atmo.name} · ${atmo.code}` : null, h('div', { class: 'metrics-grid' }, metric('海拔高度', flightFixed(ins.altitude, 0), 'm'), metric('雷达高度', flightInteger(ins.radar_altitude), 'm'), metric('垂直速度', flightFixed(ins.vertical_speed_indicator, 1, '—', 100000), 'm/s'), metric('当前过载', flightFixed(g?.current, 2, '—', 1000), 'G'), metric('峰值过载', flightFixed(g?.max, 2, '—', 1000), 'G'), metric(atmo ? `大气密度 · ${atmo.code}` : '大气密度', flightFixed(ins.atmospheric_density, 3, '—', 10000), 'kg/m³')), h('div', { class: 'section-title' }, '推进剂与加力'), h('div', { class: 'fuel-list' }, barRow('氢燃料', ins.hydrogen_fuel, pct(ins.hydrogen_fuel, 0)), barRow('跃迁燃料', ins.quantum_fuel, pct(ins.quantum_fuel, 0)), barRow('加力储备', ins.boost?.reserves, pct(ins.boost?.reserves, 0), 0.3, 0.12))));

    const hull = vehicle.health; const shields = vehicle.shields;
    cards.push(card('shield', '舰体与护盾', null, h('div', { class: 'fuel-list' }, barRow('船体', hull, pct(hull, 0), 0.5, 0.25), barRow('护盾', shields?.level, pct(shields?.level, 0), 0.5, 0.25)), shields?.faces?.length ? h('div', { class: 'shield-grid', style: { marginTop: '12px' } }, ...shields.faces.map((face, i) => { const names = shields.faces.length === 1 ? ['整体'] : shields.faces.length === 2 ? ['前', '后'] : ['前', '后', '左', '右']; return h('div', { class: 'metric-card' }, metric(`${names[i] || `#${i + 1}`}护盾`, pct(face, 0), '', face <= 0.25 ? 'alert' : face <= 0.5 ? 'warn' : ''), h('div', { class: 'bar', style: { marginTop: '8px' } }, h('i', { class: face <= 0.25 ? 'bad' : face <= 0.5 ? 'warn' : '', style: { width: `${Math.max(0, Math.min(1, Number(face) || 0)) * 100}%` } }))); })) : h('div', { class: 'small muted', style: { marginTop: '10px' } }, '该载具未报告护盾数据')));

    cards.push(derivedCard(true));

    const debug = frame.game?.debug;
    if (actor) {
      const vit = actor.vitals || {};
      cards.push(card('crew', '船员生命概览', actor.state?.player_name || null, h('div', { class: 'vitals-mini' }, ...[[ '生命', vit.health ], [ '血氧', vit.oxygen ], [ '饥饿', vit.hunger ], [ '饮水', vit.thirst ]].map(([name, gauge]) => vitalTile(name, gauge)))));
    }

    const ann = vehicle.annunciators || {};
    const alerts = Object.entries(ann).filter(([, value]) => value && value !== 'ANNUNCIATOR_STATE_NOMINAL');
    const knownAnn = Object.values(ann).filter(Boolean);
    cards.push(card('alert', '系统告警面板', knownAnn.length ? `${alerts.length} 项需关注` : null, knownAnn.length ? h('div', { class: 'annunciators' }, alerts.length ? alerts.map(([key, value]) => { const major = /MAJOR/.test(value); return chip(`${annunciatorNames[key] || key} · ${labelOf(ANNUNCIATOR, value)}`, major ? 'bad' : 'warn'); }) : chip('所有监控系统正常', 'on')) : emptyState('此载具未报告告警面板数据')));
  }

  const loc = actor?.state?.location;
  const details = actor?.state?.tracked_contract?.details;
  if (actor) {
    cards.push(card('map', '位置与任务', actor.state?.player_name || null,
      loc?.hierarchy?.length ? h('div', { class: 'loc-path' }, ...loc.hierarchy.flatMap((item, i) => [...(i ? [h('span', { class: 'sep' }, '›')] : []), h('span', { class: i === loc.hierarchy.length - 1 ? 'here' : '' }, item.display_name || item.id || '未知')])) : emptyState('位置尚未同步'),
      loc?.jurisdiction?.display_name ? h('div', { class: 'small muted', style: { marginTop: '7px' } }, `司法辖区：${loc.jurisdiction.display_name}${loc.armistice_zone ? ' · 停火区' : ''}`) : null,
      h('div', { class: 'section-title' }, '正在追踪的合同'),
      actor.state?.tracked_contract?.revision ? (details ? h('div', {}, h('div', { style: { fontWeight: 650, marginBottom: '3px' } }, details.title || '未命名合同'), details.giver_name ? h('div', { class: 'small muted' }, `发布方 · ${details.giver_name}`) : null, details.current_objective?.text ? h('div', { class: 'small', style: { marginTop: '7px', color: 'var(--text-dim)' } }, details.current_objective.text) : null, h('div', { class: 'contract-progress' }, h('span', {}, '目标进度'), h('span', {}, `${details.objectives_completed ?? 0} / ${details.objectives_total ?? 0}`)), h('div', { class: 'bar' }, h('i', { style: { width: `${details.objectives_total ? Math.min(100, (details.objectives_completed / details.objectives_total) * 100) : 0}%` } })), details.ends_at_unix_ms ? h('div', { class: 'small muted', style: { marginTop: '9px' } }, `剩余时限 ${remaining(details.ends_at_unix_ms, s.now)}`) : null, s.contractPending ? h('div', { class: 'small muted', style: { marginTop: '5px' } }, '新版本合同详情同步中…') : null) : emptyState(s.contractPending ? '正在等待合同详情…' : '合同详情尚未到达')) : emptyState('当前未追踪合同')));
  }

  cards.push(actionLogCard(s, 5));
  if (vehicle) nodes.push(h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fit,minmax(285px,1fr))', marginTop: '12px' } }, ...cards));
  else if (cards.length) nodes.push(h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fit,minmax(285px,1fr))', marginTop: '12px' } }, ...cards));
  root.replaceChildren(...nodes);
}

function renderHero(vehicle) {
  const fl = vehicle.flight || {}; const ins = fl.instruments || {}; const master = vehicle.master_mode; const speed = flightNumber(ins.speed, 10000000);
  return h('div', { class: 'hero' },
    h('div', { class: 'vehicle-id' }, h('div', { class: 'vehicle-name' }, vehicle.name || vehicle.class_name || '未知飞船'), h('div', { class: 'vehicle-manu' }, [vehicle.manufacturer, labelOf(VEHICLE_TYPE, vehicle.type, '')].filter(Boolean).join(' · ') || '载具遥测'), h('div', { class: 'vehicle-meta' }, chip(master ? `主模式 ${labelOf(MASTER_MODE, master.mode)}` : '主模式 —', master ? 'on' : '', true), chip(fl.state?.is_landed ? '已着陆' : '航行中', fl.state?.is_landed ? 'warn' : 'on', true), vehicle.quantum_travel ? chip(`量子 ${labelOf(QT_STATE, vehicle.quantum_travel.state)}`, vehicle.quantum_travel.state === 'QUANTUM_TRAVEL_STATE_TRAVELING' ? 'on' : '', true) : null)),
    h('div', { class: 'speed-stack' }, h('div', { class: 'speed-value' }, speed === null ? '—' : integer(speed * 3.6)), h('div', { class: 'speed-unit' }, '千米 / 时 · KM/H'), h('div', { class: 'speed-tag' }, speed === null ? '速度遥测暂不可用' : `原始速度 ${fixed(speed, 1)} m/s`)));
}

function actionLogCard(s, limit = 5) {
  const log = s?.triggerLog || [];
  return card('control', '最近操作回执', log.length ? `共 ${log.length} 条` : null, log.length ? h('div', { class: 'log-list' }, ...log.slice(0, limit).map((entry) => { const meta = triggerMeta(entry.status); return h('div', { class: 'log-row' }, h('span', { class: 'log-time' }, clock(entry.at)), actionGlyph(actionInfo(entry.actionName), 'is-small'), h('span', { class: 'log-name' }, actionInfo(entry.actionName).name + (entry.holdMs ? ` · 长按 ${entry.holdMs} ms` : '')), h('span', { class: `log-badge ${meta[1] === 'ok' ? 'ok' : meta[1] === 'warn' ? 'warn' : 'fail'}` }, meta[0])); })) : emptyState('尚未在此设备上触发动作', '在「控制」页轻点或长按游戏允许的动作。'));
}

// ---------- ship ----------
function renderShip(root, s) {
  const frame = s?.frame; const v = frame?.vehicle?.state;
  if (!v) { root.replaceChildren(h('div', { class: 'settings-stack' }, card('ship', '飞船系统', null, emptyState(s?.status === 'waiting' ? '等待飞船遥测帧' : '当前没有可控制的载具', '进入飞船驾驶位后，飞控、能源、护盾、武器与量子状态会显示在这里。')))); return; }
  const fl = v.flight || {}, ins = fl.instruments || {}, ft = v.quantum_travel, st = fl.state || {}, settings = fl.settings || {};
  const cards = [];
  const gears = [['起落架', st.gear], ['VTOL 推进器', st.vtol], ['变形机构', st.transformation]].map(([name, value]) => [name, value ? labelOf(DEPLOY, value) : '不适用']);
  cards.push(card('ship', '载具识别与状态', labelOf(VEHICLE_TYPE, v.type, ''), kv([
    ['名称', v.name || '—'], ['内部型号', v.class_name || '—'], ['制造商', v.manufacturer || '—'], ['飞行模式', fl.state?.is_landed ? '已着陆' : '飞行 / 离地'], ['主模式', v.master_mode ? `${labelOf(MASTER_MODE, v.master_mode.mode)}${v.master_mode.spooled ? '' : '（切换中）'}` : '不支持'], ...gears,
    ['外部灯光', v.lights_enabled === true ? '开启' : v.lights_enabled === false ? '关闭' : '—'], ['舱门', v.doors ? `${labelOf(DOOR_OPEN, v.doors.open_state)} · ${labelOf(DOOR_LOCK, v.doors.lock_state)}` : '不适用'], ['座舱夜视增强', settings.flight_light_amplification === true ? '开启' : settings.flight_light_amplification === false ? '关闭' : '—'], ['炮塔夜视增强', frame.turret?.light_amplification === true ? '开启' : frame.turret ? '关闭' : '不适用'],
  ])));

  if (ft) {
    const spool = Math.max(0, Math.min(1, num(ft.spool_ratio) || 0)), calib = Math.max(0, Math.min(1, num(ft.calibration_ratio) || 0));
    cards.push(card('pulse', '量子跃迁', labelOf(QT_STATE, ft.state, '未知'), kv([
      ['驱动状态', labelOf(QT_STATE, ft.state)], ['跃迁目标', ft.destination?.display_name || '未锁定'], ['预计抵达', ft.eta_seconds != null ? duration(ft.eta_seconds) : '—'], ['剩余航程', ft.remaining_distance_m != null ? distance(ft.remaining_distance_m) : '—'],
    ]), h('div', { class: 'progress-label', style: { marginTop: '12px' } }, h('span', {}, '引擎充能'), h('b', {}, pct(spool))), h('div', { class: 'bar' }, h('i', { style: { width: `${spool * 100}%` } })), h('div', { class: 'progress-label', style: { marginTop: '11px' } }, h('span', {}, '目标校准'), h('b', {}, pct(calib))), h('div', { class: 'bar' }, h('i', { style: { width: `${calib * 100}%`, background: 'linear-gradient(90deg,#a97434,var(--amber))' } }))));
  }

  const speed = flightNumber(ins.speed, 10000000), g = ins.g_meter;
  const altitude = flightNumber(ins.altitude), radarAltitude = flightNumber(ins.radar_altitude), verticalSpeed = flightNumber(ins.vertical_speed_indicator, 100000);
  const heading = flightNumber(ins.heading, 720), gCurrent = flightNumber(g?.current, 1000), gMax = flightNumber(g?.max, 1000), atmosphereDensity = flightNumber(ins.atmospheric_density, 10000);
  cards.push(card('pulse', '飞行仪表详值', null, kv([
    ['速度', speed === null ? '—' : `${integer(speed * 3.6)} km/h  ·  ${fixed(speed, 1)} m/s`], ['海拔高度', altitude === null ? '—（仅在行星附近提供）' : `${integer(altitude)} m`], ['雷达 / 对地高度', radarAltitude === null ? '—' : `${fixed(radarAltitude, 1)} m`], ['垂直速度', verticalSpeed === null ? '—' : `${fixed(verticalSpeed, 1)} m/s${verticalSpeed > 0.05 ? ' ↑' : verticalSpeed < -0.05 ? ' ↓' : ''}`], ['过载 G', `${gCurrent === null ? '—' : `${fixed(gCurrent, 2)} G`}  /  峰值 ${gMax === null ? '—' : `${fixed(gMax, 2)} G`}`], ['航向', heading === null ? '—' : `${fixed(heading, 1)}°  ·  ${cardinal(heading)}`], ['大气密度', `${atmosphereDensity === null ? '—' : `${fixed(atmosphereDensity, 3)} kg/m³`} · ${atmosphereText(atmosphereDensity)}`], ['氢燃料', pct(ins.hydrogen_fuel, 1)], ['量子燃料', ins.quantum_fuel == null ? '不适用 / 未设置' : pct(ins.quantum_fuel, 1)], ['加力状态', ins.boost?.engaged ? `工作中 · 输出 ${pct(ins.boost.output)}` : '未启用'], ['加力储备', `${pct(ins.boost?.reserves, 1)}${ins.boost?.critical ? ' · 临界' : ''}`],
  ])));

  const shields = v.shields;
  const shieldNodes = shields ? [h('div', { class: 'fuel-list' }, barRow('总护盾', shields.level, pct(shields.level, 0), 0.5, 0.25)), shields.faces?.length ? h('div', { class: 'shield-grid', style: { marginTop: '12px' } }, ...shields.faces.map((face, i) => { const names = shields.faces.length === 1 ? ['整体护盾'] : shields.faces.length === 2 ? ['前护盾', '后护盾'] : ['前护盾', '后护盾', '左护盾', '右护盾']; return h('div', { class: 'metric-card' }, metric(names[i] || `护盾面 ${i + 1}`, pct(face, 0), '', face <= 0.25 ? 'alert' : face <= 0.5 ? 'warn' : ''), h('div', { class: 'bar', style: { marginTop: '8px' } }, h('i', { class: face <= 0.25 ? 'bad' : face <= 0.5 ? 'warn' : '', style: { width: `${Math.max(0, Math.min(1, Number(face) || 0)) * 100}%` } }))); })) : null] : [emptyState('该载具没有护盾控制器或未报告数据')];
  cards.push(card('shield', '舰体与护盾分布', shields?.faces?.length ? `${shields.faces.length} 面护盾` : null, h('div', { class: 'fuel-list', style: { marginBottom: '12px' } }, barRow('船体完整度', v.health, pct(v.health, 1), 0.5, 0.25)), ...shieldNodes));

  cards.push(derivedCard(false));

  if (v.power) cards.push(card('power', '能源分组', null, h('div', { class: 'power-grid' }, ...Object.entries(powerNames).map(([key, name]) => { const on = v.power[key] === true; return h('div', { class: `power-cell ${on ? 'on' : 'off'}` }, h('span', { class: 'power-name' }, name), h('span', { class: 'power-state' }, on ? '在线 ON' : '离线 OFF')); }))));
  else cards.push(card('power', '能源分组', null, emptyState('未报告电源状态')));

  const ifcsNodes = Object.entries(ifcsNames).map(([key, name]) => { const setting = settings[key]; if (!setting) return h('div', { class: 'ifcs-row na' }, h('span', { class: 'ifcs-name' }, name), h('span', { class: 'ifcs-state' }, '—')); const enabled = setting.enabled === true, active = setting.active === true; return h('div', { class: `ifcs-row ${!enabled ? 'na' : active ? 'on' : 'off'}` }, h('span', { class: 'ifcs-name' }, name), h('span', { class: 'ifcs-state' }, !enabled ? '未安装 / 不可用' : active ? '开启 · ACTIVE' : '待机 / 关闭')); });
  const flagRows = Object.entries(flightFlagNames).map(([key, name]) => [name, settings[key] === true ? '开启' : settings[key] === false ? '关闭' : '—']);
  cards.push(card('settings', 'IFCS 与飞控设置', '游戏遥测只读', h('div', { class: 'ifcs-list' }, ...ifcsNodes), h('div', { class: 'section-title' }, '辅助显示与加成'), kv(flagRows)));

  const weapons = frame.weapons;
  if (weapons) {
    const list = weapons.weapons || [];
    cards.push(card('control', '武器系统', weapons.preset_name || '当前预设', list.length ? h('div', {}, ...list.map((w) => { const ready = w.ready_to_fire === true; const state = !w.is_powered ? '离线' : ready ? '就绪' : w.contained_in_preset === false ? '未编组' : '待命'; return h('div', { class: 'weapon-row' }, h('span', { class: 'weapon-name' }, w.name || '未命名武器'), h('span', { class: `weapon-state ${ready ? 'ready' : ''}` }, state)); })) : emptyState('未报告武器挂点'), weapons.countermeasures?.length ? h('div', { class: 'section-title' }, '反制措施余量') : null, weapons.countermeasures?.length ? h('div', { class: 'counter-grid' }, ...weapons.countermeasures.map((c) => h('div', { class: 'count-chip' }, h('b', {}, integer(c.amount, '0')), h('span', {}, labelOf(COUNTER, c.type, '反制措施'))))) : null, weapons.settings ? h('div', { class: 'section-title' }, '武器控制选项') : null, weapons.settings ? kv([['云台锁定', weapons.settings.gimbals_locked ? '已锁定（固定前向）' : '自由云台'], ['错序射击', weapons.settings.staggered_fire ? '开启' : '关闭'], ['合并准星', weapons.settings.use_single_pips ? '开启' : '关闭'], ['提前量准星', weapons.settings.use_lag_pips ? '开启' : '关闭'], ['渐隐准星', weapons.settings.use_fading_pips ? '开启' : '关闭'], ['精确瞄准线', weapons.settings.precision_lines ? '开启' : '关闭']]) : null));
  }
  const debug = frame.game?.debug;
  if (debug) cards.push(card('pulse', '游戏诊断 · Debug Info', debug.shard_name || debug.shard_id || null, kv([
    ['客户端帧率', `${fixed(debug.fps, 1)} FPS  ·  帧时 ${fixed(debug.frame_time_ms, 1)} ms`], ['主线程 / 渲染线程', `${fixed(debug.main_thread_ms, 1)} ms  /  ${fixed(debug.render_thread_ms, 1)} ms`], ['GPU 帧时', debug.gpu_ms != null ? `${fixed(debug.gpu_ms, 1)} ms` : '—'], ['显存', debug.vram ? `${integer(debug.vram.used_mb)} / ${integer(debug.vram.budget_mb)} MiB` : '—'], ['网络往返 / 丢包', debug.network ? `${fixed(debug.network.ping_ms, 1)} ms / ${fixed(debug.network.packet_loss_percent, 1)}%` : '—'], ['服务器帧率', debug.server ? `${fixed(debug.server.fps, 1)} FPS · 卡顿 ${integer(debug.server.hitch_count, '0')}` : '—'], ['分片 / 模式', `${debug.shard_name || '—'} · ${frame.game?.game_mode || '—'}`], ['游戏世界时间', clock(debug.universe_time_unix_ms)],
  ])));
  root.replaceChildren(h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fit,minmax(295px,1fr))' } }, ...cards));
}

// ---------- crew ----------
function renderCrew(root, s) {
  const frame = s?.frame, actor = frame?.actor;
  if (!actor) { root.replaceChildren(h('div', { class: 'settings-stack' }, card('crew', '船员与角色', null, emptyState(s?.status === 'waiting' ? '等待角色遥测帧' : '尚未收到船员遥测', '进入宇宙并生成角色后，这里会显示生命体征、位置、司法区与追踪合同。')))); return; }
  const vit = actor.vitals || {}, st = actor.state || {}, env = actor.environment || {};
  const gaugeRow = (name, gauge, unit = '%', invert = false) => { const r = ratioOf(gauge), cur = num(gauge?.current), max = num(gauge?.max); const text = cur === null ? '—' : unit === '%' ? `${Math.round((r || 0) * 100)}%` : `${fixed(cur, 1)} ${unit}`; const lowBad = invert ? 0 : r !== null && r <= 0.25, lowWarn = invert ? 0 : r !== null && r <= 0.5; return h('div', { class: 'vital-card' }, h('div', { class: 'vital-head' }, h('span', { class: 'vital-name' }, name), h('span', { class: 'vital-num' }, text)), h('div', { class: 'bar' }, h('i', { class: cur !== null && unit !== '%' && (cur < 35.5 || cur > 38) ? 'warn' : lowBad ? 'bad' : lowWarn ? 'warn' : '', style: { width: `${Math.max(0, Math.min(1, r || 0)) * 100}%` } })), h('span', { class: 'small muted' }, cur === null ? '暂无数据' : `${fixed(cur, unit === '%' ? 0 : 1)} / ${fixed(max, unit === '%' ? 0 : 1)}${unit === '%' ? '' : ` ${unit}`}`)); };
  const vitals = h('div', { class: 'vitals-grid' }, gaugeRow('生命值', vit.health), gaugeRow('血氧饱和度', vit.oxygen), gaugeRow('饱食度', vit.hunger), gaugeRow('水分', vit.thirst), gaugeRow('核心体温', vit.body_temperature, '°C', true));
  const heartSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); heartSvg.setAttribute('viewBox', '0 0 24 24'); heartSvg.setAttribute('class', 'heart-icon'); heartSvg.setAttribute('aria-hidden', 'true'); heartSvg.innerHTML = '<path d="M12 20s-7.5-4.7-7.5-10.1A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 7.5 2.9C19.5 15.3 12 20 12 20Z"/>'; // 固定自绘心形
  const heart = h('div', { class: 'heart-block', style: { marginTop: '12px' } }, heartSvg, h('div', {}, h('div', { class: 'heart-num' }, integer(vit.heart_rate), h('span', { class: 'small muted', style: { fontSize: '12px', marginLeft: '5px' } }, 'BPM')), h('div', { class: 'heart-sub' }, '实时心率')), h('div', { style: { marginLeft: 'auto', textAlign: 'right' } }, h('div', { class: 'small muted' }, '局部重力'), h('div', { style: { fontFamily: 'var(--mono)', fontSize: '16px' } }, fixed(vit.gravity, 2), ' G'), h('div', { class: 'small muted', style: { marginTop: '3px' } }, `气压 ${fixed(vit.pressure, 3)} atm`)));

  const locNodes = st.location?.hierarchy?.length ? h('div', { class: 'loc-path' }, ...st.location.hierarchy.flatMap((item, i) => [...(i ? [h('span', { class: 'sep' }, '›')] : []), h('span', { class: i === st.location.hierarchy.length - 1 ? 'here' : '' }, item.display_name || item.id || '未知')])) : emptyState('位置尚未同步');
  const info = card('crew', '角色档案', st.player_name || null, kv([
    ['行动状态', labelOf(LOCOMOTION, st.locomotion)], ['当前座位', st.seat_name || '—'], ['船员角色', st.crew_role ? labelOf(CREW_ROLE, st.crew_role) : '—'], ['操作员模式', st.operator_mode ? labelOf(OPERATOR_MODE, st.operator_mode) : '—'], ['账户余额', st.uec_balance != null && st.uec_balance !== '' ? `${integer(st.uec_balance)} aUEC` : '—'], ['犯罪等级', st.crime_stat != null ? st.crime_stat === 0 ? '0 · 无犯罪记录' : `${st.crime_stat} 级` : '—'], ['执法辖区', st.location?.jurisdiction?.display_name || st.location?.jurisdiction?.id || '无 / 未知'], ['停火区域', st.location?.armistice_zone === true ? '是 · 武器受限' : st.location?.armistice_zone === false ? '否' : '—'],
  ]), h('div', { class: 'section-title' }, '当前位置'), locNodes);

  const temp = num(env.external_temperature), rad = num(env.ambient_radiation_rate);
  const environment = card('pulse', '所在环境', null, h('div', { class: 'metrics-grid' }, metric('外界温度', fixed(env.external_temperature, 1), '°C', temp !== null && (temp <= -20 || temp >= 40) ? 'warn' : ''), metric('环境辐射', fixed(env.ambient_radiation_rate, 3), rad !== null && rad >= 0.7 ? ' G' : ' rad', rad !== null && rad >= 0.7 ? 'alert' : rad !== null && rad >= 0.3 ? 'warn' : '')), h('div', { class: 'annunciators', style: { marginTop: '12px' } }, env.breathable_atmosphere === true ? chip('大气可呼吸', 'on') : env.breathable_atmosphere === false ? chip('大气不可呼吸 · 请佩戴头盔', 'bad') : chip('呼吸环境未知')));

  const c = st.tracked_contract, details = c?.details;
  let contract;
  if (!c?.revision) contract = card('doc', '追踪合同', null, emptyState('当前未追踪合同', '在游戏内接受并追踪合同后，这里会显示目标与时限。'));
  else if (!details) contract = card('doc', '追踪合同', null, emptyState('正在等待合同详情…', '游戏仅在新 revision 到达时发送详情。'));
  else { const done = num(details.objectives_completed) || 0, total = num(details.objectives_total) || 0; contract = card('doc', '追踪合同', `修订 #${c.revision}`, h('div', { style: { fontSize: '17px', fontWeight: 650, marginBottom: '3px' } }, details.title || '未命名合同'), h('div', { class: 'small muted' }, details.giver_name ? `发布方 · ${details.giver_name}` : '发布方未知'), details.current_objective?.text ? h('div', { class: 'vital-card', style: { marginTop: '11px' } }, h('div', { class: 'small muted' }, '当前目标'), h('div', { style: { fontSize: '13.5px' } }, details.current_objective.text)) : null, h('div', { class: 'contract-progress' }, h('span', {}, '目标进度'), h('span', {}, `${done} / ${total}`)), h('div', { class: 'bar' }, h('i', { style: { width: `${total ? Math.min(100, done / total * 100) : 0}%` } })), h('div', { class: 'kv', style: { marginTop: '10px' } }, h('div', { class: 'kv-row' }, h('span', { class: 'kv-key' }, '剩余时限'), h('span', { class: 'kv-val' }, remaining(details.ends_at_unix_ms, s.now))), details.ends_at_unix_ms ? h('div', { class: 'kv-row' }, h('span', { class: 'kv-key' }, '到期时间'), h('span', { class: 'kv-val' }, new Date(Number(details.ends_at_unix_ms)).toLocaleString('zh-CN', { hour12: false }))) : null), s.contractPending ? h('div', { class: 'small', style: { color: 'var(--amber)', marginTop: '8px' } }, '新版本的详情正在同步，当前显示上一版本内容。') : null); }

  const timeline = card('clock', '游戏事件时间线', state.events.length ? `最近 ${Math.min(state.events.length, 20)} 条` : null, state.events.length ? h('div', { class: 'timeline' }, ...state.events.slice(0, 20).map((ev) => h('div', { class: `timeline-item ${/DEAD|DOWNED/.test(ev.type) ? 'bad' : ''}` }, h('span', { class: 'timeline-dot' }), h('div', { class: 'timeline-body' }, h('div', { class: 'timeline-title' }, labelOf(GAME_EVENT, ev.type)), h('div', { class: 'timeline-time' }, clock(ev.at)))))) : emptyState('尚未收到游戏事件', '进入座位、重生或状态变化时，事件会出现在这里。'));
  root.replaceChildren(h('div', { class: 'settings-stack', style: { maxWidth: 'none' } }, card('crew', `生命体征 · ${st.player_name || '船员'}`, labelOf(LOCOMOTION, st.locomotion), vitals, heart), h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' } }, info, environment, contract, timeline)));
}

// ---------- controls ----------
function resetHoldButton(hold) {
  if (!hold?.button) return;
  hold.button.classList.remove('holding', 'is-arming');
  const name = hold.button.querySelector('.action-name'); if (name) name.textContent = hold.label;
  const bar = hold.button.querySelector('.action-holdbar'); if (bar) bar.style.width = '0%';
}

function cancelHold() {
  const hold = state.hold;
  if (!hold) { clearDangerArm(); return; }
  clearTimeout(hold.timer); if (hold.raf) cancelAnimationFrame(hold.raf);
  resetHoldButton(hold); state.hold = null; clearDangerArm();
}

function clearDangerArm(restore = true) {
  const arm = state.dangerArm;
  if (!arm) return;
  clearTimeout(arm.timer); state.dangerArm = null;
  if (!restore || !arm.button?.isConnected) return;
  arm.button.classList.remove('await-confirm');
  const name = arm.button.querySelector('.action-name'); if (name) name.textContent = arm.label;
  arm.button.setAttribute('aria-label', arm.ariaLabel || arm.label);
}

function renderLegacyControls(root, s, force = state.controlsForce) {
  state.controlsForce = false;
  if ((state.hold || state.pending.size || state.dangerArm) && !force) return;
  if (force && state.dangerArm) clearDangerArm(false);
  const actions = s?.actions;
  const vs = s?.frame?.vehicle?.state;
  // 只把状态镜像真正读取的字段纳入签名，避免速度/仪表每帧变化导致整页按钮重建。
  const controlFrame = [vs?.flight?.state, vs?.flight?.settings, vs?.power, vs?.doors, vs?.lights_enabled, s?.frame?.weapons?.settings, s?.frame?.turret?.light_amplification];
  const sig = JSON.stringify([actions, s?.status, s?.stale, s?.actionListState, s?.triggerLog?.length, controlFrame, state.search, [...state.results.values()].map((r) => [r.label, r.kind])]);
  if (!force && sig === state.controlsSig) return;
  state.controlsSig = sig;
  const now = Date.now();
  for (const [id, result] of state.results) if (result.until <= now) state.results.delete(id);
  const connected = Boolean(s?.frame) && ['waiting', 'live'].includes(s?.status);
  const usable = connected && s?.stale !== true;
  const search = h('input', { class: 'search-input', type: 'search', placeholder: '搜索中文用途、英文标签、原始 ID…', autocomplete: 'off', spellcheck: 'false', 'aria-label': '搜索可触发动作', value: state.search });
  search.addEventListener('input', () => { state.search = search.value; state.controlsForce = true; clearDangerArm(false); renderControls(root, state.snapshot, true); const again = root.querySelector('.search-input'); if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); } });
  const refresh = h('button', { class: `refresh-btn ${state.refreshing ? 'loading' : ''}`.trim(), type: 'button', title: '重新读取游戏动作白名单', 'aria-label': '刷新动作白名单', disabled: !usable || state.refreshing }, icon('refresh'));
  refresh.addEventListener('click', async () => {
    if (state.refreshing) return; state.refreshing = true; state.controlsForce = true; scheduleRender();
    const r = await api('/api/actions/refresh', 'POST', {}); state.refreshing = false; state.controlsForce = true;
    if (!r.httpOk) toast(apiError(r.data), 'error'); else toast('动作白名单已刷新', 'ok');
    scheduleRender();
  });
  const toolbar = h('div', { class: 'controls-toolbar' }, h('div', { class: 'search-wrap' }, icon('search'), search), refresh);
  let body;
  if (!connected || actions === null) {
    const loading = ['connecting', 'waiting'].includes(s?.status) || s?.actionListState === 'loading';
    const failed = s?.actionListState === 'error' || s?.status === 'unauthenticated';
    body = h('div', { class: 'controls-empty' }, loading ? '正在读取游戏允许的动作…' : failed ? '暂时无法读取可触发动作' : '尚未连接游戏遥测', h('p', {}, failed ? '请检查游戏状态与遥测口令；连接恢复后会自动重新读取白名单。' : loading ? '连接成功后，游戏会告诉我们当前允许触发哪些动作。' : '连接后，这里只显示游戏实际返回的白名单按钮。'));
  } else if (!actions.length) {
    body = h('div', { class: 'controls-empty' }, '游戏当前没有开放可触发动作', h('p', {}, '请在游戏内开启 Game Telemetry Actions，然后确认版本支持动作触发并重新连接。'));
  } else {
    const query = state.search.trim().toLowerCase();
    const grouped = new Map(GROUPS.map((g) => [g, []]));
    for (const action of actions) {
      const info = actionInfo(action.action_name);
      if (query && !`${info.name} ${action.action_name} ${action.category || ''} ${info.group} ${info.shortLabel || ''} ${info.sourceCategory || ''}`.toLowerCase().includes(query)) continue;
      if (!grouped.has(info.group)) grouped.set(info.group, []);
      grouped.get(info.group).push({ action, info });
    }
    const total = [...grouped.values()].reduce((n, arr) => n + arr.length, 0);
    const wrap = h('div', {});
    wrap.append(h('div', { class: 'action-group-title' }, h('strong', {}, query ? `匹配 ${total} / ${actions.length} 个动作` : `${actions.length} 个允许动作`), h('span', {}, s?.stale ? '遥测冻结：发送已暂停' : '仅由你的明确操作触发')));
    if (!total) wrap.append(h('div', { class: 'controls-empty' }, `没有动作匹配「${state.search.trim()}」`, h('p', {}, '试试中文用途、英文短标签、v_ 开头的原始 ID 或分类名称。')));
    for (const [group, list] of grouped) {
      if (!list.length) continue;
      wrap.append(h('div', { class: 'action-group-title' }, h('strong', {}, group), h('span', {}, `${list.length} 项`)));
      const grid = h('div', { class: 'action-grid' });
      for (const { action, info } of list) {
        const id = action.action_name, pending = state.pending.has(id), result = state.results.get(id);
        const dangerous = requiresHoldConfirmation(id);
        let control = null;
        try { control = evaluateControl(id, s?.frame, { stale: s?.stale === true }); } catch { control = null; }
        const blocked = Boolean(control && !control.canFire);
        const disabled = pending || !usable || blocked;
        const classes = ['action-btn', result ? `result-${result.kind}` : '', dangerous ? 'is-dangerous' : '', control ? `control-${control.state}` : '', blocked ? 'is-blocked' : ''].filter(Boolean).join(' ');
        const reason = s?.stale ? '遥测数据已冻结，恢复新帧后才能发送' : control?.reason || '';
        const button = h('button', { class: classes, type: 'button', disabled, 'data-action': id, title: reason || info.raw, 'aria-label': `${info.name}${control ? `，当前${control.label}` : ''}${dangerous ? '，危险动作，需要持续按住确认' : ''}` },
          h('span', { class: 'action-head' }, actionGlyph(info), h('span', { class: 'action-copy' }, h('span', { class: 'action-name' }, info.name), h('span', { class: 'action-id' }, `${info.raw}${info.shortLabel ? ` · ${info.shortLabel}` : ''}`))),
          h('span', { class: 'action-tags' },
            dangerous ? h('span', { class: 'action-tag danger' }, '危险 · 按住 1.5 秒确认') : null,
            control ? h('span', { class: `action-tag state-tag state-${control.state}` }, `当前：${control.label}`) : null,
            !dangerous && action.holdable ? h('span', { class: 'action-tag hold' }, '支持长按') : null,
            result ? h('span', { class: 'action-tag' }, result.label) : null),
          reason ? h('span', { class: 'action-reason' }, reason) : null, h('i', { class: 'action-holdbar' }));
        bindActionButton(button, action); grid.append(button);
      }
      wrap.append(grid);
    }
    body = wrap;
  }
  root.replaceChildren(toolbar, body);
}

function bindActionButton(button, action) {
  const id = action.action_name, holdable = action.holdable === true;
  const dangerous = requiresHoldConfirmation(id);
  button.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (button.disabled || state.pending.has(id) || state.hold) return;
    // 手指刚碰触正在滚动/惯性滑动的列表时，不进入按键按压流程。
    if (performance.now() - state.lastScrollAt < SCROLL_TAP_GUARD_MS) return;
    clearDangerArm();
    const label = button.querySelector('.action-name')?.textContent || actionInfo(id).name;
    const hold = { id, button, label, pointerId: event.pointerId, pointerType: event.pointerType, startX: event.clientX, startY: event.clientY, holdable, dangerous, startedAt: performance.now(), long: false, timer: null, raf: null, firing: false };
    state.hold = hold;
    if (dangerous) {
      button.classList.add('holding', 'is-arming');
      const tickDanger = () => {
        if (state.hold !== hold) return;
        const elapsed = performance.now() - hold.startedAt;
        // 满 1.5 秒只进入“已确认”状态；必须仍在原位且未滚动，并在 pointerup 时才真正发送。
        if (elapsed >= HOLD_TO_CONFIRM_MS) {
          const confirmedName = button.querySelector('.action-name'); if (confirmedName) confirmedName.textContent = '已确认 · 松开手指执行';
          const confirmedBar = button.querySelector('.action-holdbar'); if (confirmedBar) confirmedBar.style.width = '100%';
          return;
        }
        const name = button.querySelector('.action-name'); if (name) name.textContent = `按住确认 ${Math.min(1.5, elapsed / 1000).toFixed(1)} / 1.5 秒`;
        const bar = button.querySelector('.action-holdbar'); if (bar) bar.style.width = `${Math.min(100, elapsed / HOLD_TO_CONFIRM_MS * 100)}%`;
        hold.raf = requestAnimationFrame(tickDanger);
      };
      hold.raf = requestAnimationFrame(tickDanger);
      return;
    }
    if (!holdable) return;
    const tick = () => {
      if (state.hold !== hold || !hold.long) return;
      const elapsed = performance.now() - hold.startedAt; const seconds = Math.min(10, elapsed / 1000);
      button.classList.add('holding');
      const name = button.querySelector('.action-name'); if (name) name.textContent = elapsed >= 10000 ? '已达 10 秒上限 · 松开触发' : `长按中 ${seconds.toFixed(1)} 秒 · 松开触发`;
      const bar = button.querySelector('.action-holdbar'); if (bar) bar.style.width = `${Math.min(100, elapsed / 100)}%`;
      if (elapsed < 10000) hold.raf = requestAnimationFrame(tick);
    };
    hold.timer = setTimeout(() => { if (state.hold !== hold) return; hold.long = true; tick(); }, 450);
  });
  button.addEventListener('pointermove', (event) => {
    const hold = state.hold;
    if (!hold || hold.button !== button || hold.pointerId !== event.pointerId) return;
    // 触屏按住后开始滑动、或按压时手指明显漂移：立即取消，不发送动作。
    if (Math.hypot(event.clientX - hold.startX, event.clientY - hold.startY) > PRESS_MOVE_CANCEL_PX) cancelHold();
  });
  button.addEventListener('pointerup', (event) => {
    const hold = state.hold; if (!hold || hold.button !== button || hold.pointerId !== event.pointerId) return;
    if (performance.now() - state.lastScrollAt < SCROLL_TAP_GUARD_MS) { cancelHold(); return; }
    const elapsed = performance.now() - hold.startedAt;
    if (hold.dangerous) {
      if (elapsed >= HOLD_TO_CONFIRM_MS && !hold.firing) { hold.firing = true; cancelHold(); fireAction(id); }
      else cancelHold();
      return;
    }
    cancelHold();
    if (!holdable) fireAction(id);
    else if (hold.long) fireAction(id, Math.min(10000, Math.max(250, Math.round(elapsed))));
    else fireAction(id);
  });
  const cancel = (event) => { if (state.hold?.button === button && (event.pointerId === undefined || state.hold.pointerId === event.pointerId)) cancelHold(); };
  button.addEventListener('pointercancel', cancel); button.addEventListener('pointerleave', cancel);
  button.addEventListener('click', (event) => {
    if (event.detail !== 0 || button.disabled || state.pending.has(id)) return;
    if (!dangerous) { fireAction(id); return; }
    if (state.dangerArm?.id === id && state.dangerArm.button === button) { clearDangerArm(); fireAction(id); return; }
    clearDangerArm();
    const name = button.querySelector('.action-name'); const original = name?.textContent || actionInfo(id).name;
    button.classList.add('await-confirm'); if (name) name.textContent = '再次按 Enter / 空格确认';
    const ariaLabel = button.getAttribute('aria-label') || original; button.setAttribute('aria-label', `${original}，已进入待确认状态，四秒内再次激活以发送`);
    state.dangerArm = { id, button, label: original, ariaLabel, timer: setTimeout(() => { if (state.dangerArm?.button === button) clearDangerArm(); }, 4000) };
  });
  button.addEventListener('contextmenu', (event) => event.preventDefault());
}

// ---------- 分键控制台（单键操作面板） ----------
function loadDeckState() {
  const d = state.deck;
  try {
    const parsed = parseStoredDeck(localStorage.getItem(DECK_STORAGE_KEY));
    if (parsed) d.config = parsed;
    d.storageAvailable = true;
  } catch { d.storageAvailable = false; }
  d.context = detectPlayerContext(state.snapshot?.frame, { dead: state.insights.life?.dead === true });
  d.loaded = true;
  d.revision += 1;
}

function saveDeckOnly() {
  try { localStorage.setItem(DECK_STORAGE_KEY, serializeDeckConfig(state.deck.config)); state.deck.storageAvailable = true; }
  catch { state.deck.storageAvailable = false; }
}

function touchDeck(notice = null, tone = 'ok') {
  state.deck.revision += 1;
  state.controlsForce = true;
  saveDeckOnly();
  if (notice) toast(notice, tone);
  scheduleRender();
}

function currentDeckPage() {
  const cfg = state.deck.config;
  return cfg.pages.find((page) => page.id === cfg.activePageId) || cfg.pages[0];
}

function syncDeckContext(snapshot) {
  const d = state.deck;
  if (!d.loaded) return;
  const ctx = detectPlayerContext(snapshot?.frame, { dead: state.insights.life?.dead === true });
  const previous = d.context?.id;
  d.context = ctx;
  if (previous === ctx.id) return;
  if (d.config.autoFollow) {
    // 玩家手动选页只是临时覆盖；玩家状态真的改变后恢复自动跟随。
    if (d.manualOverride) d.manualOverride = false;
    const target = resolveAutoPage(d.config, ctx.id);
    if (target && target.id !== d.config.activePageId) {
      if (state.hold) cancelHold(); else clearDangerArm(false);
      const from = currentDeckPage()?.title || '';
      d.config.activePageId = target.id;
      d.lastAutoSwitch = { at: Date.now(), from, to: target.title, context: ctx.id };
      d.revision += 1;
      state.controlsForce = true;
      saveDeckOnly();
      if (state.view === 'controls') toast(`已自动切换到「${target.title}」`, 'ok', 1800);
    }
  }
  state.controlsForce = true;
}

function deckSelectPage(id, manual = true) {
  const d = state.deck, cfg = d.config;
  if (!cfg.pages.some((page) => page.id === id) || cfg.activePageId === id) return;
  if (state.hold) cancelHold(); else clearDangerArm(false);
  cfg.activePageId = id;
  const target = resolveAutoPage(cfg, d.context?.id);
  if (manual) d.manualOverride = cfg.autoFollow && (!target || target.id !== id);
  touchDeck();
}

function deckCyclePage(delta) {
  const cfg = state.deck.config, index = Math.max(0, cfg.pages.findIndex((page) => page.id === cfg.activePageId));
  const page = cfg.pages[(index + delta + cfg.pages.length) % cfg.pages.length];
  if (page) deckSelectPage(page.id, true);
}

function deckToggleAuto() {
  const d = state.deck, cfg = d.config;
  cfg.autoFollow = !cfg.autoFollow;
  d.manualOverride = false;
  if (cfg.autoFollow) {
    const target = resolveAutoPage(cfg, d.context?.id);
    if (target && target.id !== cfg.activePageId) {
      cfg.activePageId = target.id;
      d.lastAutoSwitch = { at: Date.now(), from: '', to: target.title, context: d.context.id };
    }
  }
  touchDeck(cfg.autoFollow ? '自动跟随已开启' : '自动跟随已关闭，可手动选择或绑定页面', 'ok');
}

function deckRestoreAuto() {
  const d = state.deck, cfg = d.config;
  d.manualOverride = false;
  cfg.autoFollow = true;
  const target = resolveAutoPage(cfg, d.context?.id);
  if (target && target.id !== cfg.activePageId) cfg.activePageId = target.id;
  touchDeck(target ? `已恢复自动跟随：${target.title}` : '当前状态没有专用布局，已恢复自动跟随', 'ok');
}

function openDeckPicker(slot) {
  if (state.hold) cancelHold(); else clearDangerArm(false);
  const d = state.deck;
  d.pickerSlot = slot; d.pickerSearch = ''; d.pickerTab = 'actions'; d.pageEditor = false; d.revision += 1; state.controlsForce = true; scheduleRender(); revealDeckEditor();
}

function revealDeckEditor() {
  // 编辑面板位于按键板下方；打开后滚到可视区域，避免 iPad 用户还要自己寻找。
  setTimeout(() => {
    const editor = document.querySelector('#view-controls .deck-editor');
    if (!editor) return;
    const content = document.querySelector('.content');
    if (content) content.style.scrollBehavior = 'auto';
    editor.scrollIntoView({ block: 'start', behavior: 'auto' });
  }, 90);
}

function closeDeckEditor() {
  const d = state.deck; d.pickerSlot = null; d.pageEditor = false; d.revision += 1; state.controlsForce = true; scheduleRender();
}

function assignDeckSlot(actionId) {
  const d = state.deck, page = currentDeckPage();
  if (!page || d.pickerSlot === null || d.pickerSlot < 0 || d.pickerSlot >= DECK_SLOTS) return;
  const slot = d.pickerSlot;
  page.keys[slot] = actionId || null;
  d.pickerSlot = null; d.revision += 1;
  touchDeck(actionId ? `键位 ${slot + 1} 已保存新动作` : `键位 ${slot + 1} 已清空`);
}

function clearDeckSlot() {
  const d = state.deck, page = currentDeckPage();
  if (!page || d.pickerSlot === null) return;
  const slot = d.pickerSlot;
  page.keys[slot] = null; d.pickerSlot = null; d.revision += 1;
  touchDeck(`键位 ${slot + 1} 已清空`);
}

function openDeckPageSettings() {
  const d = state.deck; d.pickerSlot = null; d.pageEditor = true; d.revision += 1; state.controlsForce = true; scheduleRender(); revealDeckEditor();
}

function deckCreateCustomPage() {
  const d = state.deck;
  const page = addCustomDeckPage(d.config);
  if (!page) { toast('最多可创建 32 个控制页面', 'warn'); return; }
  d.config.activePageId = page.id;
  d.manualOverride = d.config.autoFollow;
  d.edit = true; d.pageEditor = true; d.pickerSlot = null; d.revision += 1;
  touchDeck(`已创建「${page.title}」，可重命名并分配自动切入条件`); revealDeckEditor();
}

function deckDeleteActiveCustomPage() {
  const d = state.deck, page = currentDeckPage();
  if (!page || page.builtin || !deleteCustomPage(d.config, page.id)) return;
  d.config.activePageId = d.config.pages[0].id; d.pageEditor = false; d.manualOverride = false; d.revision += 1;
  touchDeck(`已删除自定义页面「${page.title}」`);
}

function deckResetActiveBuiltin() {
  const d = state.deck, page = currentDeckPage();
  if (!page?.builtin) return;
  if (!resetBuiltinPage(d.config, page.id)) return;
  d.config.activePageId = page.id; d.pageEditor = false; d.manualOverride = false; d.revision += 1;
  touchDeck(`「${page.title}」已恢复默认按键`);
}

function renderDeckKey(slot, id, s, runtimeMap, editing) {
  const page = currentDeckPage(), d = state.deck;
  if (!id) {
    const button = h('button', { class: `deck-key is-empty ${editing ? 'is-editing' : ''}`.trim(), type: 'button', disabled: !editing, 'aria-label': `空键位 ${slot + 1}` }, h('span', { class: 'deck-empty-plus' }, editing ? '+' : '·'), h('span', { class: 'deck-key-name' }, editing ? '分配动作' : '空键位'), h('span', { class: 'deck-key-id' }, `键位 ${String(slot + 1).padStart(2, '0')}`));
    if (editing) button.addEventListener('click', () => openDeckPicker(slot));
    return button;
  }
  if (isDeckSystemAction(id)) {
    const sys = DECK_SYSTEM_ACTIONS.find((item) => item.id === id) || { name: '面板控制', shortLabel: '面板控制', icon: 'control' };
    const symbols = { __deck_prev__: '◀', __deck_next__: '▶', __deck_auto__: '⟳' };
    const button = h('button', { class: `deck-key is-system control-${d.config.autoFollow ? 'on' : 'off'}`, type: 'button', 'data-deck-system': id },
      h('span', { class: 'deck-key-top' }, h('span', { class: 'deck-system-glyph', 'aria-hidden': 'true' }, symbols[id] || '◇'), h('i', { class: 'deck-key-led' })),
      h('span', { class: 'deck-key-name action-name' }, sys.shortLabel || sys.name), h('span', { class: 'deck-key-id' }, '面板控制'), h('span', { class: 'deck-key-state' }, id === '__deck_auto__' ? d.config.autoFollow ? '自动跟随已开启' : '恢复自动跟随' : '切换布局'),
      editing ? h('span', { class: 'deck-edit-badge' }, icon('settings')) : null, h('i', { class: 'action-holdbar' }));
    button.addEventListener('click', () => {
      if (performance.now() - state.lastScrollAt < SCROLL_TAP_GUARD_MS) return;
      if (editing) { openDeckPicker(slot); return; }
      if (id === '__deck_prev__') deckCyclePage(-1); else if (id === '__deck_next__') deckCyclePage(1); else deckRestoreAuto();
    });
    return button;
  }
  const family = deckSwitchFamily(id), canonical = family ? family.id : normalizeDeckActionId(id);
  const catalogInfo = actionInfo(canonical), info = family ? { ...catalogInfo, name: isEnglish() ? (catalogInfo.name || family.name) : family.name } : catalogInfo;
  const dangerous = !family && requiresHoldConfirmation(canonical);
  let control = null;
  try { control = evaluateControl(family?.mirrorId || canonical, s?.frame, { stale: s?.stale === true }); } catch { control = null; }
  control = presentDeckControl(family, control);
  // 普通开关发送 canonical；有方向性的单键（飞行耦合）根据当前状态选择专门的解耦/恢复耦合动作。
  let sendId = family ? resolveDeckSendAction(family, control) : canonical;
  let action = runtimeMap.get(sendId) || null;
  if (!action && sendId !== canonical) { sendId = canonical; action = runtimeMap.get(canonical) || null; }
  const pending = state.pending.has(sendId), result = state.results.get(sendId);
  const connected = Boolean(s?.frame) && ['waiting', 'live'].includes(s?.status), usable = connected && s?.stale !== true;
  const controlBlocked = Boolean(control && (family?.mirrorId ? !['on', 'off'].includes(control.state) : !control.canFire));
  let reason = '';
  if (!action) reason = connected || s?.actions !== null ? '游戏当前白名单未开放此功能' : '等待游戏动作白名单';
  else if (!usable) reason = s?.stale ? '遥测数据已冻结' : s?.status === 'waiting' ? '等待进入游戏世界' : '尚未连接游戏遥测';
  else if (controlBlocked) reason = control.reason || '当前状态不允许切换';
  const blocked = Boolean(reason), disabled = pending || blocked;
  const classes = ['deck-key', family ? `is-${family.kind}` : '', result ? `result-${result.kind}` : '', dangerous ? 'is-dangerous' : '', control ? `control-${control.state}` : '', control?.state === 'on' ? 'is-active' : '', blocked ? 'is-blocked' : '', editing ? 'is-editing' : '', (editing && state.deck.pickerSlot === slot) ? 'is-selected' : ''].filter(Boolean).join(' ');
  let stateText;
  if (result) stateText = result.label;
  else if (!action) stateText = '未开放';
  else if (family?.kind === 'cycle') stateText = '点按循环切换';
  else if (family && control) stateText = `开关：${control.label}`;
  else if (family) stateText = '点按切换开 / 关';
  else if (control) stateText = control.label;
  else if (dangerous) stateText = '按住 1.5 秒确认';
  else stateText = action.holdable ? '点按 / 长按' : '点按发送';
  const switchVisual = family?.kind === 'switch' ? h('i', { class: `deck-switch-visual ${control?.state === 'on' ? 'is-on' : control?.state === 'transitioning' ? 'is-busy' : ''}`.trim(), 'aria-hidden': 'true' }, h('b')) : family?.kind === 'cycle' ? h('i', { class: 'deck-cycle-mark', 'aria-hidden': 'true' }, '↻') : null;
  const foot = h('span', { class: 'deck-key-foot' }, h('span', { class: 'deck-key-state' }, stateText), switchVisual);
  const button = h('button', { class: classes, type: 'button', disabled: editing ? false : disabled, 'data-action': canonical, 'data-send-action': sendId, 'data-deck-slot': slot, title: reason || info.raw, 'aria-label': `${info.name}${family?.kind === 'switch' ? '，单键开关' : family?.kind === 'cycle' ? '，单键循环切换' : ''}${control ? `，当前${control.label}` : ''}${dangerous ? '，危险动作，需要持续按住确认' : ''}${editing ? '，点击更换键位' : ''}` },
    h('span', { class: 'deck-key-top' }, actionGlyph(info), h('i', { class: 'deck-key-led' })),
    h('span', { class: 'deck-key-name action-name' }, info.name),
    h('span', { class: 'deck-key-id' }, editing ? info.raw : info.group),
    foot,
    reason ? h('span', { class: 'deck-reason' }, reason) : null,
    editing ? h('span', { class: 'deck-edit-badge' }, icon('settings')) : null,
    h('i', { class: 'action-holdbar' }));
  if (editing) button.addEventListener('click', () => openDeckPicker(slot));
  else bindActionButton(button, action || { action_name: sendId, holdable: false });
  return button;
}

function renderDeckPicker(s, runtimeMap) {
  const d = state.deck, page = currentDeckPage(), slot = d.pickerSlot, current = page.keys[slot];
  const body = h('div', { class: 'deck-picker-list' });
  const query = d.pickerSearch.trim().toLowerCase();
  if (d.pickerTab === 'system') {
    const list = DECK_SYSTEM_ACTIONS.filter((sys) => !query || `${sys.name} ${sys.id}`.toLowerCase().includes(query));
    if (!list.length) body.append(h('div', { class: 'deck-picker-empty' }, '没有匹配的面板控制键'));
    for (const sys of list) {
      const item = h('button', { class: `deck-picker-item ${current === sys.id ? 'is-selected' : ''}`.trim(), type: 'button' }, h('span', { class: 'deck-picker-glyph deck-system-glyph' }, sys.id === '__deck_prev__' ? '◀' : sys.id === '__deck_next__' ? '▶' : '⟳'), h('span', { class: 'deck-picker-copy' }, h('strong', { class: 'deck-picker-name' }, sys.name), h('span', { class: 'deck-picker-id' }, sys.id)), h('span', { class: 'deck-picker-badge is-ready' }, '面板控制'));
      item.addEventListener('click', () => assignDeckSlot(sys.id)); body.append(item);
    }
  } else {
    const list = deckPickerEntries().filter((entry) => !query || `${entry.info.name} ${entry.id} ${entry.group} ${entry.keywords || ''}`.toLowerCase().includes(query));
    const groupOrder = [...GROUPS, ...new Set(list.map((item) => item.info.group).filter((g) => !GROUPS.includes(g)))];
    if (!list.length) body.append(h('div', { class: 'deck-picker-empty' }, `动作库中没有匹配「${d.pickerSearch.trim()}」的动作`));
    for (const group of groupOrder) {
      const items = list.filter((item) => item.info.group === group); if (!items.length) continue;
      body.append(h('div', { class: 'deck-picker-group' }, h('div', { class: 'deck-section-label' }, h('span', {}, group), h('small', {}, `${items.length} 项`)), ...items.map(({ id, info, kind }) => {
        const available = runtimeMap.has(id), selected = current === id;
        const typeLabel = kind === 'switch' ? '单键开关' : kind === 'cycle' ? '单键循环' : '瞬时按键';
        const item = h('button', { class: `deck-picker-item ${selected ? 'is-selected' : ''}`.trim(), type: 'button', 'data-pick-action': id, 'data-pick-kind': kind }, h('span', { class: 'deck-picker-glyph' }, actionGlyph(info, 'is-small')), h('span', { class: 'deck-picker-copy' }, h('strong', { class: 'deck-picker-name' }, info.name), h('span', { class: 'deck-picker-id' }, `${info.raw} · ${typeLabel}`)), h('span', { class: `deck-picker-badge ${available ? 'is-ready' : 'is-warn'}` }, available ? '可触发' : '白名单外'));
        item.addEventListener('click', () => assignDeckSlot(id)); return item;
      })));
    }
  }
  const search = h('input', { class: 'input deck-picker-search', type: 'search', placeholder: '搜索中文功能名或动作 ID…', autocomplete: 'off', spellcheck: 'false', value: d.pickerSearch, 'aria-label': '搜索动作库' });
  search.addEventListener('input', () => { d.pickerSearch = search.value; d.revision += 1; state.controlsForce = true; renderControls($('view-controls'), state.snapshot, true); const again = document.querySelector('.deck-picker-search'); if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); } });
  const tabs = h('div', { class: 'deck-picker-tabs' }, ...[['actions', `单键功能 · ${deckPickerEntries().length}`], ['system', '面板控制']].map(([id, label]) => { const button = h('button', { class: `deck-picker-tab ${d.pickerTab === id ? 'is-active' : ''}`.trim(), type: 'button' }, label); button.addEventListener('click', () => { d.pickerTab = id; d.pickerSearch = ''; d.revision += 1; state.controlsForce = true; scheduleRender(); }); return button; }));
  const clear = h('button', { class: 'btn btn-danger btn-small', type: 'button' }, '清空此键'); clear.addEventListener('click', clearDeckSlot);
  const close = h('button', { class: 'btn btn-ghost btn-small', type: 'button' }, '关闭编辑器'); close.addEventListener('click', closeDeckEditor);
  const currentInfo = current ? (isDeckSystemAction(current) ? (DECK_SYSTEM_ACTIONS.find((x) => x.id === current)?.name || current) : (isEnglish() ? actionInfo(current).name : deckSwitchFamily(current)?.name || actionInfo(current).name)) : '空键位';
  const closeX = h('button', { class: 'icon-btn', type: 'button', 'aria-label': '关闭编辑器' }, icon('x')); closeX.addEventListener('click', closeDeckEditor);
  return h('div', { class: 'deck-editor' }, h('div', { class: 'deck-editor-head' }, h('div', {}, h('div', { class: 'deck-kicker' }, `正在编辑 · 键位 ${slot + 1}`), h('h3', {}, `第 ${Math.floor(slot / 4) + 1} 行 · 第 ${slot % 4 + 1} 列`), h('p', {}, `当前：${currentInfo}。开/关/切换变体已合并为一个功能键，选择后立即保存。`)), closeX), tabs, h('div', { class: 'search-wrap' }, icon('search'), search), h('div', { class: 'deck-alert' }, icon('alert'), '每个功能只占一个键：有镜像状态的按键直接显示开/关；瞬时动作保留单次点按；危险动作仍需按住确认。发送始终受实时白名单限制。'), body, h('div', { class: 'deck-editor-actions' }, clear, close));
}

function renderDeckPageSettings() {
  const d = state.deck, page = currentDeckPage();
  if (!page) return null;
  const title = h('input', { class: 'input', type: 'text', maxlength: '24', value: page.title, 'aria-label': '页面名称' });
  title.addEventListener('input', () => { page.title = title.value.slice(0, 24) || '未命名页面'; d.revision += 1; saveDeckOnly(); });
  title.addEventListener('change', () => { state.controlsForce = true; scheduleRender(); });
  const options = DECK_CONTEXTS.map((ctx) => {
    const checked = page.contexts.includes(ctx.id);
    const checkbox = h('input', { type: 'checkbox', checked });
    const label = h('label', { class: `deck-context-option ${checked ? 'is-checked' : ''}`.trim() }, checkbox, h('strong', {}, ctx.label), h('span', {}, ctx.detail));
    checkbox.addEventListener('change', () => { assignAutoContext(d.config, page.id, ctx.id, checkbox.checked); touchDeck(checkbox.checked ? `玩家状态「${ctx.label}」将自动打开「${page.title}」` : `已取消自动切入「${ctx.label}」`); });
    return label;
  });
  const index = d.config.pages.findIndex((x) => x.id === page.id);
  const earlier = h('button', { class: 'btn btn-ghost btn-small', type: 'button', disabled: index === 0 }, '前移'); earlier.addEventListener('click', () => { moveDeckPage(d.config, page.id, -1); d.revision += 1; touchDeck('页面顺序已调整'); });
  const later = h('button', { class: 'btn btn-ghost btn-small', type: 'button', disabled: index === d.config.pages.length - 1 }, '后移'); later.addEventListener('click', () => { moveDeckPage(d.config, page.id, 1); d.revision += 1; touchDeck('页面顺序已调整'); });
  const reset = h('button', { class: 'btn btn-ghost btn-small', type: 'button' }, page.builtin ? '恢复本页默认' : '删除自定义页面');
  reset.addEventListener('click', () => { if (page.builtin) deckResetActiveBuiltin(); else deckDeleteActiveCustomPage(); });
  const close = h('button', { class: 'btn btn-primary btn-small', type: 'button' }, '完成设置'); close.addEventListener('click', closeDeckEditor);
  const closeX = h('button', { class: 'icon-btn', type: 'button', 'aria-label': '关闭页面设置' }, icon('x')); closeX.addEventListener('click', closeDeckEditor);
  return h('div', { class: 'deck-editor deck-page-form' }, h('div', { class: 'deck-editor-head' }, h('div', {}, h('div', { class: 'deck-kicker' }, page.builtin ? '内置布局设置' : '自定义布局设置'), h('h3', {}, '页面名称与自动切入条件')), closeX), h('label', { class: 'deck-field' }, h('span', {}, '页面名称'), title), h('div', { class: 'deck-section-label' }, h('span', {}, '自动跟随玩家状态'), h('small', {}, '每个状态同时只能绑定一个页面；勾选会自动转移到本页')), h('div', { class: 'deck-context-grid' }, ...options), h('div', { class: 'deck-section-label' }, h('span', {}, '页面顺序')), h('div', { class: 'deck-page-order' }, earlier, later, reset, close));
}

function renderControls(root, s, force = state.controlsForce) {
  state.controlsForce = false;
  const d = state.deck;
  if ((state.hold || state.pending.size || state.dangerArm) && !force) return;
  if (force && state.dangerArm) clearDangerArm(false);
  const actions = s?.actions, runtimeMap = new Map((Array.isArray(actions) ? actions : []).map((action) => [action.action_name, action]));
  const page = currentDeckPage(), cfg = d.config, ctx = d.context || detectPlayerContext(null);
  const controlFrame = [s?.frame?.vehicle?.state?.flight?.state, s?.frame?.vehicle?.state?.flight?.settings, s?.frame?.vehicle?.state?.power, s?.frame?.vehicle?.state?.doors, s?.frame?.vehicle?.state?.lights_enabled, s?.frame?.weapons?.settings, s?.frame?.turret?.light_amplification];
  const sig = JSON.stringify([actions, s?.status, s?.stale, s?.actionListState, s?.triggerLog?.length, controlFrame, d.revision, cfg.activePageId, cfg.autoFollow, d.manualOverride, d.edit, d.pickerSlot, d.pickerSearch, d.pickerTab, d.pageEditor, ctx.id, d.storageAvailable, [...state.results.values()].map((r) => [r.label, r.kind])]);
  if (!force && sig === state.controlsSig) return;
  state.controlsSig = sig;
  const now = Date.now(); for (const [id, result] of state.results) if (result.until <= now) state.results.delete(id);
  const connected = Boolean(s?.frame) && ['waiting', 'live'].includes(s?.status);
  const autoTarget = resolveAutoPage(cfg, ctx.id);
  const autoActive = cfg.autoFollow && !d.manualOverride && autoTarget?.id === page.id;
  const contextClass = !cfg.autoFollow ? 'is-off' : d.manualOverride ? 'is-manual' : 'is-auto';
  const toggle = h('button', { class: `deck-toggle ${cfg.autoFollow ? 'is-on' : ''}`.trim(), type: 'button', role: 'switch', 'aria-checked': String(cfg.autoFollow), title: '根据玩家状态自动切换控制页面' }, h('i', {}), `自动跟随${cfg.autoFollow ? '已开' : '已关'}`);
  toggle.addEventListener('click', deckToggleAuto);
  const editButton = h('button', { class: `btn btn-small deck-edit-toggle ${d.edit ? 'is-active btn-primary' : 'btn-ghost'}`.trim(), type: 'button' }, icon(d.edit ? 'check' : 'settings'), d.edit ? '完成编辑' : '编辑按键');
  editButton.addEventListener('click', () => { if (state.hold) cancelHold(); d.edit = !d.edit; d.pickerSlot = null; d.pageEditor = false; d.revision += 1; state.controlsForce = true; scheduleRender(); });
  const heroMain = h('div', { class: 'deck-hero-main' }, h('div', { class: 'brand-mark mini', 'aria-hidden': 'true' }, icon('control')), h('div', {}, h('div', { class: 'deck-kicker' }, '分键控制台 · 控制面板'), h('h2', { class: 'deck-title' }, page.title), h('div', { class: 'deck-context-line' }, h('span', { class: `deck-context ${contextClass}` }, icon(ctx.icon || 'crew'), `${ctx.label}${ctx.detail ? ` · ${ctx.detail}` : ''}`), d.lastAutoSwitch && cfg.autoFollow ? h('span', { class: 'deck-detail' }, `最近自动切换：${clock(d.lastAutoSwitch.at)} → ${d.lastAutoSwitch.to}`) : null), h('p', { class: 'deck-detail' }, cfg.autoFollow ? d.manualOverride ? '当前是手动选页的临时覆盖；玩家状态变化后会自动恢复跟随。' : autoActive ? '正在跟随游戏遥测；玩家状态改变时自动打开对应控制布局。' : autoTarget ? `当前状态对应「${autoTarget.title}」，可点「恢复自动」回到该页。` : '当前玩家状态没有绑定专用布局；保持现有页面并继续监听状态变化。' : '自动跟随已关闭；点击页面标签可手动切换，或重新开启自动跟随。') ));
  const heroActions = h('div', { class: 'deck-hero-actions' }, toggle, d.manualOverride && cfg.autoFollow ? (() => { const btn = h('button', { class: 'btn btn-small btn-primary', type: 'button' }, icon('refresh'), '恢复自动'); btn.addEventListener('click', deckRestoreAuto); return btn; })() : null, editButton);
  const hero = h('section', { class: 'deck-hero' }, heroMain, heroActions);

  const tabs = h('div', { class: 'deck-tabs', role: 'tablist', 'aria-label': '控制布局页面' });
  for (const item of cfg.pages) {
    const bound = item.contexts.length > 0, active = item.id === page.id, autoHere = bound && item.id === autoTarget?.id;
    const tab = h('button', { class: `deck-tab ${active ? 'is-active' : ''}`.trim(), type: 'button', role: 'tab', 'aria-selected': String(active), 'data-deck-page': item.id, title: bound ? `自动切入：${item.contexts.map((id) => DECK_CONTEXTS.find((c) => c.id === id)?.label || id).join('、')}` : '手动布局' }, bound ? h('i', { class: `deck-tab-dot ${autoHere ? 'is-auto' : ''}`.trim() }) : null, h('span', {}, item.title), !item.builtin ? h('small', { class: 'deck-tab-custom' }, '自定义') : null);
    tab.addEventListener('click', () => { if (d.edit) { d.config.activePageId = item.id; d.pageEditor = true; d.pickerSlot = null; d.revision += 1; state.controlsForce = true; scheduleRender(); } else deckSelectPage(item.id, true); });
    tabs.append(tab);
  }
  if (d.edit) { const add = h('button', { class: 'deck-tab-add', type: 'button' }, '+ 新建页面'); add.addEventListener('click', deckCreateCustomPage); tabs.append(add); }

  const assigned = page.keys.filter(Boolean).length;
  const boardHead = h('div', { class: 'deck-board-head' }, h('div', {}, h('strong', { class: 'deck-board-title' }, page.title), h('span', { class: 'deck-board-meta' }, `${assigned} / ${DECK_SLOTS} 键位已分配 · ${page.contexts.length ? `自动条件 ${page.contexts.map((id) => DECK_CONTEXTS.find((c) => c.id === id)?.label || id).join(' / ')}` : '仅手动选择'}`)), h('div', { class: 'deck-board-state' }, h('span', { class: 'deck-badge ' + (connected && !s?.stale ? 'is-ready' : 'is-warn') }, connected && !s?.stale ? '控制链路就绪' : s?.stale ? '遥测冻结 · 已锁定' : '等待游戏遥测'), d.edit ? h('span', { class: 'deck-badge is-warn' }, '编辑模式 · 点按键更换') : null));
  const grid = h('div', { class: 'deck-grid' }, ...Array.from({ length: DECK_SLOTS }, (_, slot) => renderDeckKey(slot, page.keys[slot], s, runtimeMap, d.edit)));
  const board = h('section', { class: 'deck-board' }, boardHead, grid);

  let footerText;
  if (d.edit) footerText = '编辑模式：点按键打开动作库；页面标签可直接重命名、设置自动切入条件和顺序。更改会立即保存到本设备。';
  else if (!connected || actions === null) footerText = '控制面板布局可离线编辑；连接游戏并进入宇宙后，按键会按实时状态、白名单和镜像状态点亮。';
  else if (!actions.length) footerText = '游戏未开放可触发动作；可在编辑模式先准备自定义布局，并在游戏设置中开启 Game Telemetry Actions。';
  else footerText = '每个功能只占一个单键：可开/关的功能整键拨动并显示实时状态；瞬时功能保持单次点按；危险动作需持续按住 1.5 秒。青绿亮键为已开启，虚线键为当前不可发送。';
  const footer = h('div', { class: 'deck-footer' }, icon('pulse'), h('span', {}, footerText), !d.storageAvailable ? h('span', { class: 'deck-badge is-warn' }, '浏览器禁止本地存储，本次更改不会保留') : null);

  const parts = [hero, tabs, board];
  if (d.edit) {
    const tools = h('div', { class: 'deck-page-tools' }, (() => { const b = h('button', { class: 'btn btn-ghost btn-small', type: 'button' }, icon('settings'), '本页设置'); b.addEventListener('click', openDeckPageSettings); return b; })(), (() => { const b = h('button', { class: 'btn btn-ghost btn-small', type: 'button' }, icon('control'), '修改按键'); b.addEventListener('click', () => { const first = page.keys.findIndex((x) => x); openDeckPicker(first >= 0 ? first : 0); }); return b; })(), (() => { const b = h('button', { class: 'btn btn-ghost btn-small', type: 'button' }, icon('refresh'), d.confirmReset ? '再次点击确认恢复全部默认' : '恢复全部默认布局'); b.addEventListener('click', () => { if (!d.confirmReset) { d.confirmReset = true; d.revision += 1; state.controlsForce = true; scheduleRender(); setTimeout(() => { if (d.confirmReset) { d.confirmReset = false; d.revision += 1; state.controlsForce = true; if (state.view === 'controls') scheduleRender(); } }, 4000); return; } d.confirmReset = false; d.config = resetAllDeck(); d.manualOverride = false; d.lastAutoSwitch = null; d.revision += 1; touchDeck('所有控制布局已恢复默认'); }); return b; })());
    parts.push(tools);
    if (d.pickerSlot !== null) parts.push(renderDeckPicker(s, runtimeMap));
    else if (d.pageEditor) parts.push(renderDeckPageSettings());
  }
  parts.push(footer);
  root.replaceChildren(h('div', { class: 'deck-shell' }, ...parts));
}

async function fireAction(id, holdMs) {
  if (state.pending.has(id)) return;
  if (performance.now() - state.lastScrollAt < SCROLL_TAP_GUARD_MS) return;
  const snapshot = state.snapshot;
  if (!snapshot?.frame || snapshot.status !== 'live' || snapshot.stale === true) { toast('遥测未处于实时新鲜状态，动作未发送。', 'warn'); return; }
  const control = evaluateControl(id, snapshot.frame, { stale: false });
  if (control && !control.canFire) { toast(control.reason || '当前状态不允许发送该动作。', 'warn'); return; }
  state.pending.add(id); state.controlsForce = true; scheduleRender();
  const body = holdMs ? { actionName: id, holdMs } : { actionName: id };
  const response = await api('/api/actions/trigger', 'POST', body);
  let kind = 'fail', label;
  if (response.httpOk && response.data.ok === true) { const meta = triggerMeta(response.data.status); kind = meta[1] === 'ok' ? 'ok' : 'fail'; label = meta[0]; }
  else label = apiError(response.data);
  state.pending.delete(id);
  const until = Date.now() + 1800; state.results.set(id, { kind, label, until });
  state.controlsForce = true; scheduleRender();
  setTimeout(() => { if (state.results.get(id)?.until === until) { state.results.delete(id); state.controlsForce = true; scheduleRender(); } }, 1850);
}

// ---------- settings ----------
function renderSettings(root, s) {
  const cfg = state.config || {};
  const connection = card('link', '游戏遥测连接', null, kv([
    ['当前状态', bannerFor(s)?.title || '实时同步'], ['上游地址', s?.endpoint || cfg.endpoint || DEFAULT_ENDPOINT], ['上游范围', '仅电脑本机回环（127.0.0.1）'], ['遥测数据质量', s?.status === 'live' ? s?.stale ? `已冻结${s.staleSince ? ` · 自 ${clock(s.staleSince)}` : ''}` : '持续收到新内容' : '—'], ['遥测回调率', s?.status === 'live' ? `${fixed(s.telemetryHz, 1)} Hz · 已接收 ${integer(s.frameCount, '0')} 帧${s?.stale ? '（重复/无新帧）' : ''}` : '—'], ['最近收帧', s?.receivedAt ? clock(s.receivedAt) : '—'], ['游戏会话', s?.frame?.game ? labelOf(GAME_STATE, s.frame.game.state) : '—'],
  ]), h('div', { class: 'settings-actions', style: { marginTop: '13px' } },
    h('button', { class: 'btn btn-primary', type: 'button', onClick: () => openConnectScreen() }, icon('link', 'btn-icon'), s?.status === 'disconnected' ? '连接游戏遥测' : '重新连接 / 更换口令'),
    s?.status && s.status !== 'disconnected' ? h('button', { class: 'btn btn-danger', type: 'button', onClick: disconnectGame }, '断开游戏遥测') : null));

  const urls = Array.isArray(cfg.lanUrls) ? cfg.lanUrls : [];
  const access = card('map', 'iPad 访问地址', '同一 Wi-Fi', urls.length ? h('div', { class: 'url-list' }, ...urls.map((url) => h('div', { class: 'url-item' }, url))) : h('div', { class: 'privacy-note' }, '未发现私有局域网 IPv4 地址。请确认电脑已连接 Wi-Fi 或以太网，然后重启控制中心；仍可先在电脑上使用本机地址。'), h('div', { class: 'setting-row', style: { marginTop: '8px' } }, h('span', { class: 'setting-name' }, '电脑本机地址'), h('span', { class: 'setting-val' }, cfg.localUrl || 'http://127.0.0.1:8787')), h('div', { class: 'small muted', style: { marginTop: '9px', lineHeight: '1.65' } }, '在 iPad Safari 直接打开上方局域网地址即可，无需访问码。首次启动若 Windows 防火墙询问，请只允许「专用网络」。'));

  const about = card('settings', '版本与安全', null, kv([['控制中心', `Web of Star Controller v${cfg.version || '1.0.0'} · 非官方社区项目`], ['遥测 SDK', `Star Citizen SDK ${cfg.sdkVersion || '5.0.4'} / schema v1`], ['界面语言', '简体中文'], ['后台运行', 'npm run bg · 关闭终端不影响服务']]), h('div', { class: 'privacy-note', style: { marginTop: '12px' } }, '游戏口令只随连接请求发送到这台电脑上的控制中心进程并保存在内存中；不会写入磁盘、日志或遥测快照，也不会被回传给浏览器。浏览器不会把口令存入 localStorage 或 sessionStorage。'), h('div', { class: 'privacy-note', style: { marginTop: '9px', color: 'var(--amber)', borderColor: 'rgba(240,177,99,.22)', background: 'rgba(240,177,99,.06)' } }, '已启用局域网直连：同一网络内能访问此端口的设备都可查看遥测并操作允许的动作，请只在可信的家庭或专用局域网使用。网页使用未加密的 HTTP，游戏口令在 Wi-Fi 上并非加密传输，不要将端口暴露到互联网。'), h('div', { class: 'settings-actions', style: { marginTop: '13px' } }, h('button', { class: 'btn btn-ghost', type: 'button', onClick: () => { refreshConfig().then(() => { toast('设置已刷新', 'ok'); scheduleRender(); }); } }, icon('refresh', 'btn-icon'), '刷新设置')));

  root.replaceChildren(h('div', { class: 'settings-stack' }, connection, access, about));
}

async function refreshConfig() { const r = await api('/api/config'); if (r.httpOk && r.data) state.config = r.data; }

async function disconnectGame() {
  const r = await api('/api/disconnect', 'POST', {});
  if (!r.httpOk) { toast(apiError(r.data), 'error'); return; }
  toast('已断开游戏遥测', 'ok'); openConnectScreen();
}

function toast(text, type = 'ok', ms = 2400) {
  state.toastQueue.push({ text, type, ms });
  if (!state.toastBusy) nextToast();
}

function nextToast() {
  const el = $('toast'); const item = state.toastQueue.shift();
  if (!item) { state.toastBusy = false; el.hidden = true; return; }
  state.toastBusy = true; clearTimeout(state.toastTimer); el.hidden = false;
  el.className = `toast ${item.type === 'error' ? 'is-error' : item.type === 'warn' ? 'is-warn' : ''}`.trim();
  el.replaceChildren(icon(item.type === 'error' ? 'x' : item.type === 'warn' ? 'alert' : 'check'), h('span', {}, item.text));
  state.toastTimer = setTimeout(() => { el.hidden = true; state.toastBusy = false; nextToast(); }, item.ms || 2400);
}

// ---------- direct LAN access and upstream connection ----------
const LOCK_DEFAULT = '暂时无法连接电脑上的控制中心，请确认后台服务正在运行。';

function showLock(message = LOCK_DEFAULT, tone = '') {
  state.authenticated = false; closeEvents(); clearTimeout(state.authCheckTimer);
  cancelHold(); state.pending.clear(); state.hold = null;
  $('passphraseInput').value = ''; $('passphraseInput').type = 'password';
  showOnly('lockScreen');
  const msg = $('lockMsg'); msg.textContent = message; msg.className = `lock-msg ${tone}`.trim();
}

function sessionExpired() { window.location.reload(); }

async function afterAuth() {
  await refreshConfig();
  const r = await api('/api/status');
  if (!r.httpOk) { if (r.status === 401) sessionExpired(); return; }
  state.snapshot = r.data; state.lastEventSequence = null; state.events = []; ingestEvents(r.data?.frame); ingestInsights(r.data); openEvents();
  syncDeckContext(r.data);
  if (r.data?.status === 'disconnected') openConnectScreen(); else enterShell();
}

function openConnectScreen() {
  if (!state.authenticated) { showLock(); return; }
  cancelHold(); $('passphraseInput').value = ''; $('passphraseInput').type = 'password';
  $('endpointInput').value = state.snapshot?.endpoint || state.config?.endpoint || DEFAULT_ENDPOINT;
  $('connectSub').textContent = '把本机游戏遥测服务接入 Web of Star Controller。口令只用于本次连接，不会保存在浏览器或电脑磁盘。';
  const msg = $('connectMsg'); msg.textContent = ''; msg.className = 'form-msg'; $('connectSubmit').disabled = false; $('connectSubmit').querySelector('span').textContent = '连接';
  showOnly('connectScreen');
  if (state.snapshot?.status === 'unauthenticated' || state.snapshot?.status === 'resource_exhausted') $('passphraseInput').focus(); else $('endpointInput').focus();
}

async function submitConnect(event) {
  event.preventDefault();
  const endpoint = $('endpointInput').value.trim(), pass = $('passphraseInput').value;
  const msg = $('connectMsg'), submit = $('connectSubmit');
  msg.className = 'form-msg';
  if (!/^(localhost|127\.0\.0\.1|\[::1\]|::1):(\d{1,5})$/.test(endpoint)) { msg.textContent = API_ERROR.invalid_endpoint; return; }
  if (!pass.trim()) { msg.textContent = '请输入游戏内复制的 Game Telemetry Passphrase。'; $('passphraseInput').focus(); return; }
  submit.disabled = true; submit.querySelector('span').textContent = '正在连接…'; msg.textContent = '正在把口令交给电脑上的控制中心…'; msg.className = 'form-msg is-ok';
  const r = await api('/api/connect', 'POST', { endpoint, passphrase: pass });
  submit.disabled = false; submit.querySelector('span').textContent = '连接';
  if (!r.httpOk) { msg.className = 'form-msg'; msg.textContent = r.status === 0 ? API_ERROR.network_error : apiError(r.data); return; }
  $('passphraseInput').value = ''; mailConnected();
}

function mailConnected() {
  enterShell();
}

function closeEvents() { if (state.eventsSource) { state.eventsSource.close(); state.eventsSource = null; } }

function ingestEvents(frame) {
  const seq = frame?.header?.sequence != null ? String(frame.header.sequence) : null;
  if (!seq || seq === state.lastEventSequence) return;
  state.lastEventSequence = seq;
  const events = frame?.events?.events;
  if (!Array.isArray(events) || !events.length) return;
  const at = num(frame.header.game_time_unix_ms) || Date.now();
  for (const event of events) { if (event?.type) state.events.unshift({ type: event.type, at }); }
  if (state.events.length > 60) state.events.length = 60;
}

function ingestInsights(snapshot) {
  const frame = snapshot?.frame;
  const live = snapshot?.status === 'live';
  const now = num(snapshot?.now) ?? Date.now();
  const stale = snapshot?.stale === true;
  const life = state.life.observe(frame, { live, now });
  const ship = state.ship.observe(frame, { live, stale, now });
  const mission = state.mission.observe(frame, { live, now });
  state.insights = { life, ship, mission };
  if (live && life.changed) {
    if (life.dead) pushInsight({ tone: 'bad', title: '角色死亡', detail: life.reason === 'event' ? '检测到死亡事件，等待重生' : '生命值已归零，等待重生或恢复' });
    else if (life.reason === 'timeout') pushInsight({ tone: 'warn', title: '死亡状态已超时解除', detail: '30 秒内未收到重生或生命恢复，请以游戏画面为准' });
    else pushInsight({ tone: 'ok', title: '角色已重生 / 恢复', detail: '死亡状态已解除' });
  }
  if (live && !stale) {
    for (const key of ship.newCriticals || []) pushInsight({ tone: 'bad', title: CRITICAL_NAMES[key] || key, detail: '舰船遥测刚进入临界阈值' });
    for (const notice of mission.notices || []) pushInsight({ tone: notice.tone || 'info', title: notice.title, detail: notice.detail || '' });
  }
}

function acceptSnapshot(snapshot) {
  state.snapshot = snapshot; ingestEvents(snapshot?.frame); ingestInsights(snapshot);
  if (snapshot?.status !== 'live' || snapshot?.stale === true) { if (state.hold) cancelHold(); else clearDangerArm(); }
  syncDeckContext(snapshot);
  scheduleRender();
}

function openEvents() {
  closeEvents();
  const source = new EventSource('/api/events'); state.eventsSource = source;
  source.addEventListener('snapshot', (event) => { if (!state.authenticated) return; try { acceptSnapshot(JSON.parse(event.data)); } catch { /* ignore malformed frame envelope */ } });
  source.onerror = () => {
    if (state.authenticated) { clearTimeout(state.authCheckTimer); state.authCheckTimer = setTimeout(async () => { if (!state.authenticated) return; const r = await api('/api/auth'); if (r.httpOk && r.data.authenticated === false) sessionExpired(); }, 1200); }
  };
}

function bindStaticEvents() {
  for (const button of document.querySelectorAll('.nav-item')) button.addEventListener('click', () => switchView(button.dataset.view));
  const scrollingArea = document.querySelector('.content');
  if (scrollingArea) scrollingArea.addEventListener('scroll', () => {
    state.lastScrollAt = performance.now();
    if (state.hold) cancelHold(); else clearDangerArm();
  }, { passive: true });
  const abortUnfinishedPress = () => { if (state.hold) cancelHold(); else clearDangerArm(); };
  window.addEventListener('blur', abortUnfinishedPress);
  document.addEventListener('visibilitychange', () => { if (document.hidden) abortUnfinishedPress(); });
  $('statusPill').addEventListener('click', () => switchView('settings'));
  const langButton = $('langToggle');
  const syncLanguageButton = () => {
    const en = isEnglish(); langButton.textContent = en ? '中文' : 'EN';
    langButton.title = en ? '切换为中文' : 'Switch to English'; langButton.setAttribute('aria-label', langButton.title);
  };
  langButton.addEventListener('click', () => { setLanguage(isEnglish() ? 'zh' : 'en'); syncLanguageButton(); state.controlsForce = true; scheduleRender(); });
  window.addEventListener('languagechange', () => { syncLanguageButton(); state.controlsForce = true; scheduleRender(); });
  syncLanguageButton();
  $('connectForm').addEventListener('submit', submitConnect);
  $('connectLater').addEventListener('click', () => { $('passphraseInput').value = ''; enterShell(); });
  $('passToggle').addEventListener('click', () => { const input = $('passphraseInput'); const showing = input.type === 'text'; input.type = showing ? 'password' : 'text'; $('passToggle').setAttribute('aria-label', showing ? '显示口令' : '隐藏口令'); });
}

async function bootstrap() {
  initI18n();
  loadDeckState();
  bindStaticEvents();
  const auth = await api('/api/auth');
  if (auth.httpOk && auth.data.authenticated === true) { state.authenticated = true; await afterAuth(); }
  else showLock(auth.status === 0 ? API_ERROR.network_error : LOCK_DEFAULT, auth.status === 0 ? 'is-error' : '');
}

window.addEventListener('error', (event) => { if (event.error) reportClientError('window.error', event.error, { source: event.filename || '', line: event.lineno || 0, column: event.colno || 0 }); });
window.addEventListener('unhandledrejection', (event) => { reportClientError('unhandledrejection', event.reason); });

bootstrap();
