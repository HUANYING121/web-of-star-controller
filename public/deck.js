/**
 * Web of Star Controller — Stream Deck 配置与玩家状态检测引擎。
 * 纯 ESM，不依赖 DOM；app.js 负责绘制，Node 测试可直接导入本模块。
 */
import { ACTION_CATALOG } from './catalog.js?v=20261220-0450';

export const DECK_COLUMNS = 4;
export const DECK_SLOTS = 12;
export const DECK_STORAGE_KEY = 'webofstar.deck.v1';
export const DECK_VERSION = 2;
export const DECK_MAX_PAGES = 32;
export const DECK_TITLE_MAX = 24;

export const DECK_CONTEXTS = Object.freeze([
  Object.freeze({ id: 'pilot_scm', label: '飞行驾驶', detail: 'SCM 飞行中', icon: 'ship' }),
  Object.freeze({ id: 'pilot_nav', label: '导航与量子', detail: 'NAV 主模式或量子跃迁中', icon: 'pulse' }),
  Object.freeze({ id: 'pilot_landed', label: '着陆与地面', detail: '已着陆或起落架已展开', icon: 'map' }),
  Object.freeze({ id: 'gunner', label: '炮手作战', detail: '炮手、炮塔、导弹或战斗操作位', icon: 'control' }),
  Object.freeze({ id: 'mining', label: '采矿作业', detail: '采矿操作员模式', icon: 'power' }),
  Object.freeze({ id: 'salvage', label: '回收作业', detail: '回收操作员模式', icon: 'refresh' }),
  Object.freeze({ id: 'scanning', label: '扫描探测', detail: '扫描操作员模式', icon: 'eye' }),
  Object.freeze({ id: 'on_foot', label: '徒步行动', detail: '角色在飞船外地面行动', icon: 'crew' }),
  Object.freeze({ id: 'eva', label: '舱外活动', detail: '零重力 EVA', icon: 'crew' }),
  Object.freeze({ id: 'incapacitated', label: '失能 / 等待重生', detail: '生命归零或已死亡', icon: 'alert' }),
  Object.freeze({ id: 'unknown', label: '等待遥测', detail: '尚未收到可判定的玩家或载具状态', icon: 'clock' }),
]);

export const DECK_SYSTEM_ACTIONS = Object.freeze([
  Object.freeze({ id: '__deck_prev__', name: '上一组按键', shortLabel: '上一页', glyph: '◀', icon: '◀' }),
  Object.freeze({ id: '__deck_next__', name: '下一组按键', shortLabel: '下一页', glyph: '▶', icon: '▶' }),
  Object.freeze({ id: '__deck_auto__', name: '恢复自动跟随', shortLabel: '自动跟随', glyph: '↺', icon: '↺' }),
]);

// 一个逻辑功能只对应一个键。on/off/toggle/set 等协议变体在这里归并；
// 默认发送 canonical id；有状态镜像的开关在界面上只显示一个可切换开/关的键。
export const DECK_SWITCH_FAMILIES = Object.freeze([
  { id: 'v_lights', name: '外部灯光', kind: 'switch', variants: ['v_lights', 'v_lights_on', 'v_lights_off'] },
  { id: 'v_light_amplification_toggle', name: '座舱夜视增强', kind: 'switch', variants: ['v_light_amplification_toggle', 'v_light_amplification_on', 'v_light_amplification_off'] },
  { id: 'v_toggle_landing_system', name: '起落架系统', kind: 'switch', variants: ['v_toggle_landing_system', 'v_deploy_landing_system', 'v_retract_landing_system'] },
  { id: 'v_flight_advanced_hud_toggle', name: '高级 HUD', kind: 'switch', variants: ['v_flight_advanced_hud_toggle', 'v_flight_advanced_hud_on', 'v_flight_advanced_hud_off'] },
  { id: 'v_ifcs_toggle_gforce_safety', name: 'G-Safe 过载保护', kind: 'switch', variants: ['v_ifcs_toggle_gforce_safety', 'v_ifcs_gsafe_on', 'v_ifcs_gsafe_off'] },
  { id: 'v_ifcs_proximity_assist_toggle', name: '近距防撞辅助', kind: 'switch', variants: ['v_ifcs_proximity_assist_toggle', 'v_ifcs_proximity_assist_on', 'v_ifcs_proximity_assist_off'] },
  // 遥测原值 active=true 表示已耦合；单键面板按玩家直觉显示 ON=耦合、OFF=解耦。
  // 实测游戏语义：显示 ON=已耦合，点按发送 decoupling_off 关闭耦合向量；显示 OFF=已解耦，点按发送 decoupling_on 恢复耦合。
  { id: 'v_ifcs_vector_decoupling_toggle', name: '飞行耦合', kind: 'switch', invertMirror: true, directionalActions: { on: 'v_ifcs_vector_decoupling_off', off: 'v_ifcs_vector_decoupling_on' }, variants: ['v_ifcs_vector_decoupling_toggle', 'v_ifcs_vector_decoupling_on', 'v_ifcs_vector_decoupling_off'] },
  { id: 'v_vtol_toggle', name: 'VTOL 垂直起降', kind: 'switch', variants: ['v_vtol_toggle', 'v_vtol_on', 'v_vtol_off'] },
  { id: 'v_ifcs_command_toggle', name: '操控面稳定', kind: 'switch', variants: ['v_ifcs_command_toggle', 'v_ifcs_command_on', 'v_ifcs_command_off'] },
  { id: 'v_ifcs_core_toggle', name: 'IFCS 核心', kind: 'switch', variants: ['v_ifcs_core_toggle', 'v_ifcs_core_on', 'v_ifcs_core_off'] },
  { id: 'v_ifcs_gravity_compensation_toggle', name: '重力补偿', kind: 'switch', variants: ['v_ifcs_gravity_compensation_toggle', 'v_ifcs_gravity_compensation_on', 'v_ifcs_gravity_compensation_off'] },
  { id: 'v_ifcs_speed_limiter_toggle', name: '速度限制器', kind: 'switch', variants: ['v_ifcs_speed_limiter_toggle', 'v_ifcs_speed_limiter_on', 'v_ifcs_speed_limiter_off'] },
  { id: 'v_ifcs_stability_toggle', name: '稳定性辅助', kind: 'switch', variants: ['v_ifcs_stability_toggle', 'v_ifcs_stability_on', 'v_ifcs_stability_off'] },
  { id: 'v_ifcs_wind_compensation_toggle', name: '风力补偿', kind: 'switch', variants: ['v_ifcs_wind_compensation_toggle', 'v_ifcs_wind_compensation_on', 'v_ifcs_wind_compensation_off'] },
  { id: 'v_ifcs_throttle_swap_mode', name: '巡航油门模式', kind: 'switch', variants: ['v_ifcs_throttle_swap_mode', 'v_ifcs_throttle_set_sticky', 'v_ifcs_throttle_set_normal'] },
  { id: 'v_transform_cycle', name: '变形机构', kind: 'switch', mirrorId: 'v_transform_deploy', variants: ['v_transform_cycle', 'v_transform_deploy', 'v_transform_retract'] },
  { id: 'v_power_toggle', name: '全舰电源', kind: 'switch', variants: ['v_power_toggle', 'v_power_set_on', 'v_power_set_off'] },
  { id: 'v_power_toggle_shields', name: '护盾电源', kind: 'switch', variants: ['v_power_toggle_shields', 'v_power_set_shields_on', 'v_power_set_shields_off'] },
  { id: 'v_power_toggle_thrusters', name: '推进器电源', kind: 'switch', variants: ['v_power_toggle_thrusters', 'v_power_set_thrusters_on', 'v_power_set_thrusters_off'] },
  { id: 'v_power_toggle_weapons', name: '武器电源', kind: 'switch', variants: ['v_power_toggle_weapons', 'v_power_set_weapons_on', 'v_power_set_weapons_off'] },
  { id: 'v_toggle_all_doors', name: '全体舱门', kind: 'switch', variants: ['v_toggle_all_doors', 'v_open_all_doors', 'v_close_all_doors'] },
  { id: 'v_toggle_all_doorlocks', name: '全体门锁', kind: 'switch', variants: ['v_toggle_all_doorlocks', 'v_lock_all_doors', 'v_unlock_all_doors'] },
  { id: 'v_toggle_all_portlocks', name: '全体舱口锁', kind: 'switch', variants: ['v_toggle_all_portlocks', 'v_lock_all_ports', 'v_unlock_all_ports'] },
  { id: 'v_weapon_gimbals_state_toggle', name: '武器云台锁定', kind: 'switch', variants: ['v_weapon_gimbals_state_toggle', 'v_weapon_gimbals_state_set_locked', 'v_weapon_gimbals_state_set_unlocked'] },
  { id: 'v_weapon_pip_combination_type_toggle', name: '合并准星', kind: 'switch', variants: ['v_weapon_pip_combination_type_toggle', 'v_weapon_pip_combination_type_set_combined_weapon_group', 'v_weapon_pip_combination_type_set_single'] },
  { id: 'v_weapon_pip_fade_toggle', name: '准星淡出', kind: 'switch', variants: ['v_weapon_pip_fade_toggle', 'v_weapon_pip_fade_on', 'v_weapon_pip_fade_off'] },
  { id: 'v_weapon_pip_prec_line_toggle', name: '精确瞄准线', kind: 'switch', variants: ['v_weapon_pip_prec_line_toggle', 'v_weapon_pip_prec_line_on', 'v_weapon_pip_prec_line_off'] },
  { id: 'v_weapon_pip_toggle_lead_lag', name: '射击提前量', kind: 'switch', variants: ['v_weapon_pip_toggle_lead_lag', 'v_weapon_pip_set_lead', 'v_weapon_pip_set_lag'] },
  { id: 'v_weapon_staggered_fire_toggle', name: '武器错序射击', kind: 'switch', variants: ['v_weapon_staggered_fire_toggle', 'v_weapon_staggered_fire_on', 'v_weapon_staggered_fire_off'] },
  { id: 'v_weapon_ui_scale_toggle', name: '武器界面缩放', kind: 'switch', variants: ['v_weapon_ui_scale_toggle', 'v_weapon_ui_scale_on', 'v_weapon_ui_scale_off'] },
  { id: 'v_ifcs_toggle_esp', name: '精确瞄准增强 ESP', kind: 'switch', variants: ['v_ifcs_toggle_esp'] },
  { id: 'mobiglas', name: 'mobiGlas 手环界面', kind: 'cycle', variants: ['mobiglas'] },
  { id: 'toggle_flashlight', name: '手电筒', kind: 'cycle', variants: ['toggle_flashlight'] },
  { id: 'toggleEquipHelmet', name: '切换头盔', kind: 'cycle', variants: ['toggleEquipHelmet'] },
  { id: 'v_salvage_toggle_gimbal_mode', name: '回收云台模式', kind: 'cycle', variants: ['v_salvage_toggle_gimbal_mode'] },
  { id: 'v_salvage_toggle_beam_spacing_axis', name: '回收光束间距轴', kind: 'cycle', variants: ['v_salvage_toggle_beam_spacing_axis'] },
  { id: 'v_toggle_mining_laser_type', name: '采矿激光类型', kind: 'cycle', variants: ['v_toggle_mining_laser_type'] },
  { id: 'hmd_theater_mode_toggle', name: 'VR 影院模式', kind: 'cycle', variants: ['hmd_theater_mode_toggle'] },
  { id: 'v_salvage_cycle_modifiers_focused', name: '循环当前回收增幅', kind: 'cycle', variants: ['v_salvage_cycle_modifiers_focused'] },
  { id: 'v_salvage_cycle_modifiers_left', name: '循环左回收增幅', kind: 'cycle', variants: ['v_salvage_cycle_modifiers_left'] },
  { id: 'v_salvage_cycle_modifiers_right', name: '循环右回收增幅', kind: 'cycle', variants: ['v_salvage_cycle_modifiers_right'] },
  { id: 'v_salvage_cycle_modifiers_structural', name: '循环结构回收增幅', kind: 'cycle', variants: ['v_salvage_cycle_modifiers_structural'] },
  { id: 'foip_cyclechannel', name: '循环通讯频道', kind: 'cycle', variants: ['foip_cyclechannel'] },
  { id: 'v_master_mode_cycle', name: '切换驾驶模式', kind: 'cycle', variants: ['v_master_mode_cycle', 'v_master_mode_set_scm', 'v_master_mode_set_nav'] },
  { id: 'v_operator_mode_cycle_forward', name: '循环操作员模式', kind: 'cycle', variants: ['v_operator_mode_cycle_forward', 'v_operator_mode_cycle_back', 'v_set_flight_mode', 'v_set_guns_mode', 'v_set_mining_mode', 'v_set_quantum_mode', 'v_set_refuel_mode', 'v_set_salvage_mode', 'v_set_scan_mode'] },
].map((entry) => Object.freeze({ ...entry, variants: Object.freeze(entry.variants) })));

const SWITCH_FAMILY_BY_ACTION = new Map();
for (const family of DECK_SWITCH_FAMILIES) for (const actionId of family.variants) SWITCH_FAMILY_BY_ACTION.set(actionId, family);

export function normalizeDeckActionId(actionId) {
  const family = SWITCH_FAMILY_BY_ACTION.get(actionId);
  return family ? family.id : actionId;
}

export function deckSwitchFamily(actionId) {
  return SWITCH_FAMILY_BY_ACTION.get(actionId) || null;
}

/** 将通用状态镜像转换为此单键面板更直观的开/关语义（例如飞行耦合 ON=已耦合）。 */
export function presentDeckControl(family, control) {
  if (!control || !family?.invertMirror) return control;
  if (control.state === 'on') return { ...control, state: 'off', label: '已解耦' };
  if (control.state === 'off') return { ...control, state: 'on', label: '已耦合' };
  return control;
}

/** 单键根据当前展示状态选择明确的单向动作；没有 directionalActions 时使用 canonical 动作。 */
export function resolveDeckSendAction(family, presentedControl) {
  if (!family) return null;
  const direction = presentedControl?.state === 'on' ? 'on' : presentedControl?.state === 'off' ? 'off' : null;
  return direction && family.directionalActions?.[direction] ? family.directionalActions[direction] : family.id;
}

/** 动作库视图：成对的开关变体只列一项，其余真正独立的瞬时动作保持一项。 */
export function buildDeckPickerCatalog() {
  const variantIds = new Set();
  for (const family of DECK_SWITCH_FAMILIES) for (const actionId of family.variants) variantIds.add(actionId);
  const entries = DECK_SWITCH_FAMILIES.map((family) => ({
    id: family.id, name: family.name, group: ACTION_CATALOG[family.id].group, kind: family.kind,
    keywords: family.variants.join(' '), variants: family.variants.slice(),
  }));
  for (const [id, item] of Object.entries(ACTION_CATALOG)) {
    if (variantIds.has(id)) continue;
    entries.push({ id, name: item.name, group: item.group, kind: 'momentary', keywords: id + ' ' + (item.shortLabel || ''), variants: [id] });
  }
  return entries;
}

const SYSTEM_IDS = new Set(DECK_SYSTEM_ACTIONS.map((entry) => entry.id));
const CONTEXT_IDS = new Set(DECK_CONTEXTS.map((entry) => entry.id));
const CONTEXT_ORDER = new Map(DECK_CONTEXTS.map((entry, index) => [entry.id, index]));
const BUILTIN_IDS = new Set(['pilot_scm', 'pilot_nav', 'pilot_landed', 'gunner', 'mining', 'salvage', 'scanning', 'on_foot', 'social']);

// v1 的飞行驾驶默认指纹。仅用于识别“从未改过键位”的旧默认布局并升级到 v2；任何自定义键位都不会被覆盖。
const V1_PILOT_SCM_DEFAULT_KEYS = Object.freeze([
  'v_master_mode_cycle', 'v_ifcs_vector_decoupling_toggle', 'v_ifcs_toggle_gforce_safety', 'v_ifcs_toggle_esp',
  'v_ifcs_reset_gmeter_max', 'v_ifcs_stability_toggle', 'v_ifcs_proximity_assist_toggle', 'v_ifcs_speed_limiter_toggle',
  'v_toggle_landing_system', 'v_lights', 'v_invoke_ping', '__deck_next__',
]);

const DEFAULT_PAGE_DEFS = Object.freeze([
  {
    id: 'pilot_scm', title: '飞行驾驶', icon: 'ship', contexts: ['pilot_scm'],
    keys: [
      // 第一行：电量分配（各分组电源开关）；第二行：起落架、驾驶模式、灯光；保留下一页入口。
      'v_power_toggle_shields', 'v_power_toggle_thrusters', 'v_power_toggle_weapons', 'v_power_toggle',
      'v_toggle_landing_system', 'v_master_mode_cycle', 'v_lights', '__deck_next__',
      null, null, null, null,
    ],
  },
  {
    id: 'pilot_nav', title: '量子航行', icon: 'pulse', contexts: ['pilot_nav'],
    keys: [
      'v_toggle_qdrive_engagement', 'v_master_mode_cycle', 'v_starmap', 'v_target_hail',
      'v_toggle_docking_request', 'v_atc_request', 'v_atc_loading_area_request', 'v_power_toggle_shields',
      'v_power_toggle_thrusters', 'v_invoke_ping', '__deck_prev__', '__deck_next__',
    ],
  },
  {
    id: 'pilot_landed', title: '着陆与地面', icon: 'map', contexts: ['pilot_landed'],
    keys: [
      'v_toggle_landing_system', 'v_vtol_toggle', 'v_flightready', 'v_toggle_all_doors',
      'v_toggle_all_doorlocks', 'v_lights', 'v_transform_cycle', 'v_ifcs_toggle_gforce_safety',
      'v_power_toggle_shields', 'v_ifcs_reset_gmeter_max', '__deck_prev__', '__deck_next__',
    ],
  },
  {
    id: 'gunner', title: '炮手作战', icon: 'control', contexts: ['gunner'],
    keys: [
      'v_power_toggle_weapons', 'v_power_toggle_shields', 'v_power_toggle_thrusters', 'v_weapon_gimbals_state_toggle',
      'v_weapon_staggered_fire_toggle', 'v_weapon_pip_toggle_lead_lag', 'v_weapon_pip_fade_toggle', 'v_weapon_pip_prec_line_toggle',
      'v_weapon_ui_scale_toggle', 'v_invoke_ping', '__deck_prev__', '__deck_next__',
    ],
  },
  {
    id: 'mining', title: '采矿作业', icon: 'power', contexts: ['mining'],
    keys: [
      'v_toggle_mining_laser_type', 'v_mining_use_consumable1', 'v_mining_use_consumable2', 'v_mining_use_consumable3',
      'v_mining_use_permanent_modifier', 'v_operator_mode_cycle_forward', 'v_scanning_trigger_scan', 'v_invoke_ping',
      'v_power_toggle_shields', 'v_lights', '__deck_prev__', '__deck_next__',
    ],
  },
  {
    id: 'salvage', title: '回收作业', icon: 'refresh', contexts: ['salvage'],
    keys: [
      'v_salvage_toggle_gimbal_mode', 'v_salvage_reset_gimbal', 'v_salvage_focus_all_heads', 'v_salvage_focus_left',
      'v_salvage_focus_right', 'v_salvage_focus_fracture', 'v_salvage_focus_disintegrate', 'v_salvage_increase_beam_spacing',
      'v_salvage_decrease_beam_spacing', 'v_salvage_cycle_modifiers_focused', '__deck_prev__', '__deck_next__',
    ],
  },
  {
    id: 'scanning', title: '扫描探测', icon: 'eye', contexts: ['scanning'],
    keys: [
      'v_scanning_trigger_scan', 'v_inc_scan_focus_level', 'v_dec_scan_focus_level', 'v_invoke_ping',
      'v_operator_mode_cycle_forward', 'v_master_mode_cycle', 'v_flight_advanced_hud_toggle', 'v_ifcs_toggle_gforce_safety',
      'v_power_toggle_shields', 'v_lights', '__deck_prev__', '__deck_next__',
    ],
  },
  {
    id: 'on_foot', title: '徒步与舱外', icon: 'crew', contexts: ['on_foot', 'eva'],
    keys: [
      'mobiglas', 'toggle_flashlight', 'v_starmap', 'pc_pit_inventory',
      'foip_pushtotalk', 'foip_pushtotalk_proximity', 'visor_wipe', 'toggleEquipHelmet',
      'headtrack_recenter_device', 'emote_wave', 'emote_salute', '__deck_next__',
    ],
  },
  {
    id: 'social', title: '交流与表情', icon: 'link', contexts: [],
    keys: [
      'emote_wave', 'emote_salute', 'emote_greet', 'emote_agree', 'emote_disagree', 'emote_laugh',
      'emote_cheer', 'emote_clap', 'emote_dance', 'emote_point', '__deck_prev__', '__deck_next__',
    ],
  },
]);

function copyDefaultPage(def) {
  return {
    id: def.id, title: def.title, icon: def.icon, builtin: true,
    contexts: Array.isArray(def.contexts) ? def.contexts.slice() : [],
    keys: Array.from({ length: DECK_SLOTS }, (_, index) => def.keys[index] ?? null),
  };
}

export function defaultDeckPages() {
  return DEFAULT_PAGE_DEFS.map(copyDefaultPage);
}

export function createDefaultDeck() {
  return {
    version: DECK_VERSION,
    autoFollow: true,
    activePageId: 'pilot_scm',
    manualOverride: false,
    pages: defaultDeckPages(),
  };
}

export function isDeckSystemAction(actionId) {
  return typeof actionId === 'string' && SYSTEM_IDS.has(actionId);
}

export function deckSystemAction(actionId) {
  if (!isDeckSystemAction(actionId)) return null;
  const found = DECK_SYSTEM_ACTIONS.find((entry) => entry.id === actionId);
  return { ...found, glyph: found.glyph || found.icon };
}

function enumTail(value) {
  if (typeof value !== 'string') return '';
  const at = value.lastIndexOf('_');
  return at >= 0 ? value.slice(at + 1) : value;
}

function contextInfo(id) {
  return DECK_CONTEXTS.find((entry) => entry.id === id) || DECK_CONTEXTS[DECK_CONTEXTS.length - 1];
}

/**
 * 只读取遥测快照中的离散状态字段，不依据遥测自动触发任何动作。
 * 返回的 id 可供 resolveAutoPage(config, id) 使用。
 */
export function detectPlayerContext(frame, { dead = false } = {}) {
  if (dead) return { ...contextInfo('incapacitated') };
  if (!frame || typeof frame !== 'object') return { ...contextInfo('unknown') };

  const actor = frame.actor && typeof frame.actor === 'object' ? frame.actor : null;
  const actorState = actor && actor.state && typeof actor.state === 'object' ? actor.state : {};
  const health = actor && actor.vitals && actor.vitals.health;
  const healthNow = health && health.current !== undefined && health.current !== null && health.current !== '' ? Number(health.current) : null;
  const healthMax = health && health.max !== undefined && health.max !== null && health.max !== '' ? Number(health.max) : null;
  if (healthNow !== null && Number.isFinite(healthNow) && healthNow <= 0 && (healthMax === null || !Number.isFinite(healthMax) || healthMax > 0)) {
    return { ...contextInfo('incapacitated') };
  }

  const role = enumTail(actorState.crew_role);
  const operator = enumTail(actorState.operator_mode);
  if (operator === 'MINING') return { ...contextInfo('mining') };
  if (operator === 'SALVAGE') return { ...contextInfo('salvage') };
  if (operator === 'SCANNING') return { ...contextInfo('scanning') };
  // 飞行员在战斗/武器操作模式下仍由 crew_role=PILOT 标识，不能仅凭 operator_mode=COMBAT 判成炮手。
  // 炮手：明确坐在炮手位，或非驾驶员处于炮塔/导弹操作位；COMBAT 仅作为非驾驶员操作位的补充信号。
  const dedicatedGunner = operator === 'TURRET' || operator === 'MISSILE';
  const nonPilotCombat = role !== 'PILOT' && operator === 'COMBAT';
  if (role === 'GUNNER' || dedicatedGunner || nonPilotCombat) {
    return { ...contextInfo('gunner') };
  }

  const vehicle = frame.vehicle && frame.vehicle.state && typeof frame.vehicle.state === 'object' ? frame.vehicle.state : null;
  if (vehicle) {
    const flightState = vehicle.flight && vehicle.flight.state && typeof vehicle.flight.state === 'object' ? vehicle.flight.state : {};
    const landed = flightState.is_landed === true;
    const gear = enumTail(flightState.gear);
    const qt = enumTail(vehicle.quantum_travel && vehicle.quantum_travel.state);
    const master = enumTail(vehicle.master_mode && vehicle.master_mode.mode);
    if (qt === 'ALIGNING' || qt === 'TRAVELING') return { ...contextInfo('pilot_nav') };
    if (landed || gear === 'DEPLOYED' || gear === 'DEPLOYING') return { ...contextInfo('pilot_landed') };
    if (master === 'NAVIGATION' || master === 'NAV' || master === 'STEALTH') return { ...contextInfo('pilot_nav') };
    return { ...contextInfo('pilot_scm') };
  }

  if (actor) {
    const locomotion = enumTail(actorState.locomotion);
    if (locomotion === 'EVA') return { ...contextInfo('eva') };
    return { ...contextInfo('on_foot') };
  }
  return { ...contextInfo('unknown') };
}

function cleanTitle(value, fallback) {
  const text = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, DECK_TITLE_MAX) : '';
  return text || fallback;
}

function cleanIcon(value, fallback) {
  return typeof value === 'string' && /^[a-z][a-z0-9_-]{0,23}$/.test(value) ? value : fallback;
}

function validContextList(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((entry) => typeof entry === 'string' && CONTEXT_IDS.has(entry)))]
    .sort((a, b) => CONTEXT_ORDER.get(a) - CONTEXT_ORDER.get(b));
}

function validActionId(value) {
  return typeof value === 'string' && (SYSTEM_IDS.has(value) || Object.prototype.hasOwnProperty.call(ACTION_CATALOG, value));
}

function slugCustomId(raw, used, counter) {
  let id = typeof raw === 'string' ? raw.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) : '';
  if (!id || !/^[a-z][a-z0-9_-]*$/.test(id) || BUILTIN_IDS.has(id)) id = 'custom-' + counter;
  if (used.has(id)) {
    let suffix = 2;
    while (used.has(id + '-' + suffix) && suffix < 10000) suffix += 1;
    id = id + '-' + suffix;
  }
  return id;
}

/** 将本地存储或旧版本数据规范化为安全、固定 12 键的 Deck 配置。 */
export function normalizeDeckConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return createDefaultDeck();
  const rawVersion = Number.isFinite(Number(raw.version)) ? Number(raw.version) : 0;
  const pages = [];
  const usedIds = new Set();
  const rawPages = Array.isArray(raw.pages) ? raw.pages.slice(0, DECK_MAX_PAGES) : [];
  let customCounter = 0;

  for (const item of rawPages) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rawId = typeof item.id === 'string' ? item.id.trim() : '';
    const builtin = BUILTIN_IDS.has(rawId);
    let id;
    if (builtin) {
      if (usedIds.has(rawId)) continue;
      id = rawId;
    } else {
      customCounter += 1;
      id = slugCustomId(rawId, usedIds, customCounter);
    }
    const template = builtin ? DEFAULT_PAGE_DEFS.find((entry) => entry.id === id) : null;
    const rawKeys = Array.isArray(item.keys) ? item.keys : null;
    const keys = new Array(DECK_SLOTS);
    const usedKeys = new Set();
    for (let index = 0; index < DECK_SLOTS; index += 1) {
      const candidate = rawKeys ? rawKeys[index] : template ? template.keys[index] : null;
      if (!validActionId(candidate)) { keys[index] = null; continue; }
      const canonical = normalizeDeckActionId(candidate);
      // 旧版本保存的 on/off/deploy/retract 等别名归并到同一个单键开关；同页重复别名只保留第一个。
      if (usedKeys.has(canonical)) { keys[index] = null; continue; }
      usedKeys.add(canonical);
      keys[index] = canonical;
    }
    // v1→v2：仅升级从未改过键位的旧版飞行默认页；已保存的自定义键位/空槽/标题/状态条件保持原样。
    const untouchedV1Pilot = builtin && id === 'pilot_scm' && rawVersion < 2 && rawKeys && rawKeys.length === DECK_SLOTS
      && rawKeys.every((candidate, index) => normalizeDeckActionId(typeof candidate === 'string' ? candidate : null) === V1_PILOT_SCM_DEFAULT_KEYS[index]);
    if (untouchedV1Pilot) {
      for (let index = 0; index < DECK_SLOTS; index += 1) keys[index] = template.keys[index] ?? null;
    }
    const page = {
      id,
      title: cleanTitle(item.title, builtin ? template.title : '自定义 ' + customCounter),
      icon: builtin ? template.icon : cleanIcon(item.icon, 'custom'),
      builtin,
      contexts: validContextList(item.contexts !== undefined ? item.contexts : builtin ? template.contexts : []),
      keys,
    };
    pages.push(page);
    usedIds.add(id);
  }

  for (const def of DEFAULT_PAGE_DEFS) {
    if (!usedIds.has(def.id)) {
      pages.push(copyDefaultPage(def));
      usedIds.add(def.id);
    }
  }
  // 内置页面永远保留；超过总页数上限时从尾部删减自定义页。
  while (pages.length > DECK_MAX_PAGES) {
    let removeAt = -1;
    for (let index = pages.length - 1; index >= 0; index -= 1) {
      if (!pages[index].builtin) { removeAt = index; break; }
    }
    if (removeAt < 0) break;
    pages.splice(removeAt, 1);
  }

  // 同一个自动触发条件全配置只能绑定到一个页面，靠前页面优先。
  const claimed = new Set();
  for (const page of pages) {
    page.contexts = page.contexts.filter((contextId) => {
      if (claimed.has(contextId)) return false;
      claimed.add(contextId);
      return true;
    });
  }

  const wantedActive = typeof raw.activePageId === 'string' ? raw.activePageId : '';
  return {
    version: DECK_VERSION,
    autoFollow: raw.autoFollow !== false && raw.autoFollow !== 0 && raw.autoFollow !== 'false',
    activePageId: pages.some((page) => page.id === wantedActive) ? wantedActive : pages[0].id,
    manualOverride: false,
    pages,
  };
}

export function resolveAutoPage(config, contextId) {
  if (!config || !Array.isArray(config.pages) || typeof contextId !== 'string') return null;
  return config.pages.find((page) => Array.isArray(page.contexts) && page.contexts.includes(contextId)) || null;
}

/** 直接修改 config：一个 context 只属于一个页面，便于用户明确指定自动切入目标。 */
export function assignAutoContext(config, pageId, contextId, enabled) {
  if (!config || !Array.isArray(config.pages) || !CONTEXT_IDS.has(contextId)) return config;
  const target = config.pages.find((page) => page.id === pageId);
  if (!target) return config;
  if (enabled) {
    for (const page of config.pages) page.contexts = page.contexts.filter((entry) => entry !== contextId);
    target.contexts = validContextList(target.contexts.concat(contextId));
  } else {
    target.contexts = target.contexts.filter((entry) => entry !== contextId);
  }
  return config;
}

export function addCustomDeckPage(config) {
  if (!config || !Array.isArray(config.pages) || config.pages.length >= DECK_MAX_PAGES) return null;
  let number = config.pages.filter((page) => !page.builtin).length + 1;
  let id = 'custom-' + number;
  while (config.pages.some((page) => page.id === id)) { number += 1; id = 'custom-' + number; }
  const page = { id, title: '自定义 ' + number, icon: 'custom', builtin: false, contexts: [], keys: new Array(DECK_SLOTS).fill(null) };
  config.pages.push(page);
  return page;
}

export function deleteCustomPage(config, pageId) {
  if (!config || !Array.isArray(config.pages) || config.pages.length <= 1) return false;
  const index = config.pages.findIndex((page) => page.id === pageId && !page.builtin);
  if (index < 0) return false;
  config.pages.splice(index, 1);
  if (!config.pages.some((page) => page.id === config.activePageId)) config.activePageId = config.pages[0].id;
  return true;
}

function enforceUniqueContexts(pages) {
  const claimed = new Set();
  for (const page of pages) {
    page.contexts = validContextList(page.contexts).filter((contextId) => {
      if (claimed.has(contextId)) return false;
      claimed.add(contextId);
      return true;
    });
  }
}

export function resetBuiltinPage(config, pageId) {
  if (!config || !Array.isArray(config.pages)) return false;
  const index = config.pages.findIndex((page) => page.id === pageId && page.builtin);
  const def = DEFAULT_PAGE_DEFS.find((entry) => entry.id === pageId);
  if (index < 0 || !def) return false;
  config.pages.splice(index, 1, copyDefaultPage(def));
  enforceUniqueContexts(config.pages);
  return true;
}

export function resetAllDeck() {
  return createDefaultDeck();
}

export function moveDeckPage(config, pageId, delta) {
  if (!config || !Array.isArray(config.pages) || !Number.isFinite(Number(delta))) return false;
  const from = config.pages.findIndex((page) => page.id === pageId);
  if (from < 0) return false;
  const to = Math.max(0, Math.min(config.pages.length - 1, from + Math.trunc(Number(delta))));
  if (to === from) return false;
  const moved = config.pages.splice(from, 1)[0];
  config.pages.splice(to, 0, moved);
  return true;
}

export function serializeDeckConfig(config) {
  const normalized = normalizeDeckConfig(config);
  return JSON.stringify({
    version: DECK_VERSION,
    autoFollow: normalized.autoFollow,
    activePageId: normalized.activePageId,
    pages: normalized.pages.map((page) => ({ id: page.id, title: page.title, icon: page.icon, contexts: page.contexts.slice(), keys: page.keys.slice() })),
  });
}

export function parseStoredDeck(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  try {
    const raw = JSON.parse(text);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    return normalizeDeckConfig(raw);
  } catch {
    return null;
  }
}
