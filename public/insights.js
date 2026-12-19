// 领域洞察纯逻辑：生命状态、舰船趋势、任务提醒、危险动作与状态镜像。
// 算法源自 StarDeck 1.0.1 的行为约定，并做了无依赖、可序列化、可测试的实现。

export const HOLD_TO_CONFIRM_MS = 1500;

export const DANGEROUS_ACTIONS = Object.freeze([
  'v_eject',
  'v_emergency_exit',
  'v_self_destruct',
  'v_jettison_volatile_cargo',
]);

const DANGEROUS_SET = new Set(DANGEROUS_ACTIONS);

export function requiresHoldConfirmation(actionId) {
  return typeof actionId === 'string' && DANGEROUS_SET.has(actionId);
}

const ATMOSPHERE_BANDS = [
  { max: 0.01, code: 'VAC', name: '真空', rangeLabel: '< 0.01 kg/m³' },
  { max: 0.3, code: 'THIN', name: '稀薄', rangeLabel: '0.01–0.3 kg/m³' },
  { max: 0.9, code: 'MID', name: '中等', rangeLabel: '0.3–0.9 kg/m³' },
  { max: Infinity, code: 'DENSE', name: '浓密', rangeLabel: '≥ 0.9 kg/m³' },
];

export function atmosphereBand(density) {
  const value = Number(density);
  if (!Number.isFinite(value) || value < 0) return null;
  for (const band of ATMOSPHERE_BANDS) {
    if (value < band.max) {
      return { code: band.code, name: band.name, rangeLabel: band.rangeLabel };
    }
  }
  return { ...ATMOSPHERE_BANDS[ATMOSPHERE_BANDS.length - 1] };
}

function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function getPath(object, path) {
  if (object == null) return null;
  let cursor = object;
  for (const part of path.split('.')) {
    if (cursor == null || typeof cursor !== 'object') return null;
    cursor = cursor[part];
  }
  return cursor;
}

function enumTail(value) {
  if (typeof value !== 'string' || !value) return null;
  const index = value.lastIndexOf('_');
  return (index >= 0 ? value.slice(index + 1) : value).toUpperCase();
}

export class LifeTracker {
  constructor(timeoutMs = 30000) {
    this.timeoutMs = Number(timeoutMs) || 30000;
    this.reset();
  }

  reset() {
    this.dead = false;
    this.deadSince = null;
    this.healthWasZero = false;
    this.seenSequence = null;
  }

  getState() {
    return { dead: this.dead, deadSince: this.deadSince };
  }

  observe(frame, { live = true, now = Date.now() } = {}) {
    const wasDead = this.dead;
    let reason = null;

    if (!live) {
      this.reset();
      return {
        dead: this.dead,
        changed: wasDead !== this.dead,
        deadSince: this.deadSince,
        reason: wasDead ? 'link' : null,
      };
    }

    const sequence = frame?.header?.sequence != null ? String(frame.header.sequence) : null;
    if (sequence !== null && sequence !== this.seenSequence) {
      this.seenSequence = sequence;
      const events = Array.isArray(frame?.events?.events) ? frame.events.events : [];
      for (const event of events) {
        const type = typeof event?.type === 'string' ? event.type : '';
        if (type === 'GAME_EVENT_TYPE_ACTOR_DEAD') {
          this.deadSince = now;
          this.dead = true;
          reason = 'event';
        } else if (type === 'GAME_EVENT_TYPE_ACTOR_SPAWN' || type === 'GAME_EVENT_TYPE_ACTOR_RESPAWN') {
          this.deadSince = null;
          this.dead = false;
          reason = 'event';
        }
      }
    }

    const health = frame?.actor?.vitals?.health;
    const current = toNumber(health?.current);
    const max = toNumber(health?.max);
    if (current !== null && max !== null && max > 0) {
      const zero = current <= 0;
      if (zero && !this.healthWasZero) {
        if (this.deadSince === null) this.deadSince = now;
        this.dead = true;
        reason = reason || 'health';
      } else if (!zero && this.healthWasZero) {
        this.deadSince = null;
        this.dead = false;
        reason = reason || 'health';
      }
      this.healthWasZero = zero;
    }

    if (this.dead && this.deadSince !== null && this.timeoutMs > 0 && now - this.deadSince >= this.timeoutMs) {
      this.deadSince = null;
      this.dead = false;
      reason = 'timeout';
    }

    return {
      dead: this.dead,
      changed: wasDead !== this.dead,
      deadSince: this.deadSince,
      reason: wasDead !== this.dead ? reason : null,
    };
  }
}

export class ShipWatch {
  constructor() {
    this.reset(Date.now());
  }

  reset(now = Date.now()) {
    this.regenBase = null;
    this.risen = null;
    this.fuelBase = null;
    this.draining = null;
    this.speedSamples = [];
    this.sampledAt = null;
    this.trend = [];
    this.criticalKeys = new Set();
    this.criticalSampled = false;
    this.lastView = ShipWatch.cleanView(false, now);
    return this.lastView;
  }

  static cleanView(active, now) {
    return {
      active,
      recharging: false,
      draining: null,
      acceleration: null,
      criticals: [],
      newCriticals: [],
      trend: [],
      latest: { shields: null, hull: null, hydrogen: null, quantum: null },
      frozen: false,
      at: now,
    };
  }

  observe(frame, { live = true, stale = false, now = Date.now() } = {}) {
    if (!live) return this.reset(now);
    const state = frame?.vehicle?.state;
    // 机外帧没有舰船状态：像 StarDeck 一样清空历史，重新入船后重新取样。
    if (!state) return this.reset(now);

    const previous = this.lastView || ShipWatch.cleanView(true, now);
    if (stale) {
      const frozen = {
        ...previous,
        newCriticals: [],
        frozen: true,
        at: now,
        trend: previous.trend.map((item) => ({ ...item })),
        criticals: [...previous.criticals],
        latest: { ...previous.latest },
      };
      this.lastView = frozen;
      return frozen;
    }

    const ins = state?.flight?.instruments;
    const shields = state?.shields;
    const shieldsLevel = toNumber(shields?.level) != null ? clamp01(toNumber(shields.level)) : null;
    const faces = Array.isArray(shields?.faces)
      ? shields.faces.map((face) => (toNumber(face) != null ? clamp01(toNumber(face)) : null))
      : [];
    const hull = toNumber(state?.health) != null ? clamp01(toNumber(state.health)) : null;
    const hydrogen = toNumber(ins?.hydrogen_fuel) != null ? clamp01(toNumber(ins.hydrogen_fuel)) : null;
    const quantum = ins?.quantum_fuel != null && toNumber(ins.quantum_fuel) != null
      ? clamp01(toNumber(ins.quantum_fuel))
      : null;
    const speed = toNumber(ins?.speed);

    const recharging = this.observeRecharge(shieldsLevel, now);
    const draining = this.observeDrain(hydrogen, quantum, now);
    const acceleration = this.observeSpeed(speed, now);
    this.sampleTrend(shieldsLevel, hull, now);

    const shieldsDown = shieldsLevel !== null && (faces.length ? faces.every((face) => face !== null && face <= 0) : shieldsLevel <= 0);
    const hullCritical = hull !== null && hull < 0.25;
    const hydrogenCritical = hydrogen !== null && hydrogen < 0.10;
    const quantumCritical = quantum !== null && quantum < 0.10;

    const currentKeys = [];
    if (shieldsDown) currentKeys.push('shields_down');
    if (hullCritical) currentKeys.push('hull');
    if (hydrogenCritical) currentKeys.push('hydrogen');
    if (quantumCritical) currentKeys.push('quantum');

    const newCriticals = this.criticalSampled ? currentKeys.filter((key) => !this.criticalKeys.has(key)) : [];
    this.criticalKeys = new Set(currentKeys);
    this.criticalSampled = true;

    this.lastView = {
      active: true,
      recharging,
      draining,
      acceleration,
      criticals: currentKeys,
      newCriticals,
      trend: this.trend.map((item) => ({ ...item })),
      latest: { shields: shieldsLevel, hull, hydrogen, quantum },
      frozen: false,
      at: now,
    };
    return this.lastView;
  }

  observeRecharge(level, now) {
    if (level === null) {
      this.regenBase = null;
      this.risen = null;
      return false;
    }
    if (this.regenBase === null) {
      this.regenBase = { at: now, level };
    } else {
      const { at, level: base } = this.regenBase;
      if (level < base - 0.002 || level <= 0) {
        this.risen = null;
        this.regenBase = { at: now, level };
      } else if (now - at >= 500) {
        if (level > base + 0.002) this.risen = now;
        this.regenBase = { at: now, level };
      }
    }
    return level > 0 && level < 0.999 && this.risen !== null && now - this.risen <= 1500;
  }

  observeDrain(hydrogen, quantum, now) {
    if (this.fuelBase === null) {
      this.fuelBase = { at: now, hydrogen, quantum };
      return this.draining;
    }
    if (now - this.fuelBase.at >= 1000) {
      const hydrogenFell = this.fuelBase.hydrogen !== null && hydrogen !== null
        ? this.fuelBase.hydrogen - hydrogen
        : 0;
      const quantumFell = this.fuelBase.quantum !== null && quantum !== null
        ? this.fuelBase.quantum - quantum
        : 0;
      this.draining = hydrogenFell <= 0 && quantumFell <= 0
        ? null
        : hydrogenFell >= quantumFell ? 'hydrogen' : 'quantum';
      this.fuelBase = { at: now, hydrogen, quantum };
    }
    return this.draining;
  }

  observeSpeed(speed, now) {
    if (speed === null) {
      this.speedSamples = [];
      return null;
    }
    this.speedSamples.push({ at: now, speed });
    while (this.speedSamples.length > 2 && now - this.speedSamples[1].at >= 1000) {
      this.speedSamples.shift();
    }
    const first = this.speedSamples[0];
    if (!first || this.speedSamples.length < 2) return null;
    const elapsedSeconds = (now - first.at) / 1000;
    return elapsedSeconds >= 0.4 ? (speed - first.speed) / elapsedSeconds : null;
  }

  sampleTrend(shields, hull, now) {
    if (this.sampledAt !== null && now - this.sampledAt < 1000) return;
    this.sampledAt = now;
    this.trend.push({ at: now, shields, hull });
    while (this.trend.length > 60) this.trend.shift();
  }
}

export class MissionWatch {
  constructor() {
    this.reset();
  }

  reset() {
    this.started = false;
    this.contractId = null;
    this.done = null;
    this.total = null;
    this.objective = null;
    this.objectiveShape = null;
    this.warnedExpiry = false;
    this.notifiedExpired = false;
  }

  observe(frame, { live = true, now = Date.now() } = {}) {
    if (!live) {
      this.reset();
      return { view: { kind: 'noData' }, notices: [], status: 'offline' };
    }

    const tracked = frame?.actor?.state?.tracked_contract;
    if (!tracked || !tracked.revision) {
      this.reset();
      return { view: { kind: 'none' }, notices: [], status: 'none' };
    }

    if (!tracked.details) {
      return {
        view: { kind: 'updating', revision: tracked.revision },
        notices: [],
        status: 'updating',
      };
    }

    const details = tracked.details;
    const rawId = typeof details.contract_id === 'string' && details.contract_id.trim()
      ? details.contract_id.trim()
      : typeof details.title === 'string' ? details.title.trim() : '';
    if (!rawId) {
      return { view: { kind: 'updating', revision: tracked.revision }, notices: [], status: 'updating' };
    }

    const title = typeof details.title === 'string' ? details.title.trim() : '未命名合同';
    const giver = typeof details.giver_name === 'string' ? details.giver_name.trim() : '';
    const objective = typeof details.current_objective?.text === 'string'
      ? details.current_objective.text.trim()
      : null;
    const done = toNumber(details.objectives_completed);
    const total = toNumber(details.objectives_total);
    const same = this.started && this.contractId === rawId;
    const wasStarted = this.started;
    const objectiveShape = objective === null ? null : shapeObjective(objective);
    const moved = same && objectiveShape !== this.objectiveShape;

    const notices = [];
    if (this.started && !same) {
      notices.push({ type: 'tracked', tone: 'info', title: `已追踪新合同：${title}`, detail: giver ? `发布方 · ${giver}` : '' });
    }
    if (same && done !== null && this.done !== null && done > this.done) {
      const finished = this.objective || '—';
      notices.push({
        type: 'objective_done',
        tone: 'ok',
        title: '目标完成',
        detail: `${finished} · ${Math.min(done, total ?? done)} / ${total ?? done} 完成`,
      });
    }
    if (this.started && moved && objective !== null) {
      notices.push({
        type: 'new_objective',
        tone: 'info',
        title: '新目标',
        detail: total !== null && total > 0 ? `目标 ${Math.min((done ?? 0) + 1, total)} / ${total}` : objective || '',
      });
    } else if (same && done === this.done && objective !== null && objective !== this.objective && !moved) {
      notices.push({ type: 'progress', tone: 'info', title: '任务进度更新', detail: objective });
    }

    this.started = true;
    if (!same) {
      this.warnedExpiry = false;
      this.notifiedExpired = false;
    }
    this.contractId = rawId;
    this.done = done;
    this.total = total;
    this.objective = objective;
    this.objectiveShape = objectiveShape;

    const endsAt = toNumber(details.ends_at_unix_ms);
    const leftMs = endsAt === null ? null : endsAt - now;
    // 进度类通知首帧静默；截止提醒独立，即使重新连上时合同已进入最后两分钟也要提示。
    if (leftMs !== null) {
      if (leftMs > 120000) {
        this.warnedExpiry = false;
        this.notifiedExpired = false;
      } else if (leftMs <= 0) {
        if (!this.notifiedExpired) {
          this.notifiedExpired = true;
          notices.push({ type: 'expired', tone: 'bad', title: '合同时限已到', detail: title });
        }
      } else if (!this.warnedExpiry) {
        this.warnedExpiry = true;
        notices.push({
          type: 'expiry_warning',
          tone: 'warn',
          title: '合同临近到期',
          detail: `${Math.max(1, Math.ceil(leftMs / 1000))} 秒后到期 · ${title}`,
        });
      }
    }

    return {
      view: {
        kind: 'tracked',
        title,
        giver,
        objective,
        done,
        total,
        leftMs,
        pending: tracked.pending === true,
      },
      notices,
      status: 'tracked',
    };
  }
}

function shapeObjective(text) {
  return String(text).replace(/\d+/g, '#');
}

const CONTROL_BINDINGS = [
  { action: 'v_toggle_landing_system', path: 'vehicle.state.flight.state.gear', kind: 'deploy', label: '起落架' },
  { action: 'v_vtol_toggle', path: 'vehicle.state.flight.state.vtol', kind: 'deploy', label: 'VTOL 推进器' },
  { action: 'v_transform_deploy', path: 'vehicle.state.flight.state.transformation', kind: 'cycle', direction: 'forward', label: '变形机构' },
  { action: 'v_transform_retract', path: 'vehicle.state.flight.state.transformation', kind: 'cycle', direction: 'back', label: '变形机构' },
  // 实机解耦后 Availability 的 false 标量被 proto3 省略，该消息会显示为 {}；它表示耦合标志为 false，而不是“未知/不可用”。
  { action: 'v_ifcs_vector_decoupling_toggle', path: 'vehicle.state.flight.settings.ifcs_coupled', kind: 'availability', invert: true, emptyIsOff: true, onLabel: '解耦中', offLabel: '耦合中', label: '飞行耦合' },
  { action: 'v_ifcs_toggle_esp', path: 'vehicle.state.flight.settings.ifcs_esp', kind: 'availability', label: '精确瞄准增强 ESP' },
  { action: 'v_ifcs_gravity_compensation_toggle', path: 'vehicle.state.flight.settings.ifcs_gravity_compensation', kind: 'availability', label: '重力补偿' },
  { action: 'v_ifcs_toggle_gforce_safety', path: 'vehicle.state.flight.settings.ifcs_g_safe', kind: 'availability', label: 'G-Safe 过载保护' },
  { action: 'v_ifcs_throttle_swap_mode', path: 'vehicle.state.flight.settings.ifcs_cruise_mode', kind: 'availability', label: '巡航油门模式' },
  { action: 'v_ifcs_speed_limiter_toggle', path: 'vehicle.state.flight.settings.ifcs_speed_limiter', kind: 'availability', label: '速度限制器' },
  { action: 'v_ifcs_proximity_assist_toggle', path: 'vehicle.state.flight.settings.ifcs_proximity_assist', kind: 'availability', label: '近距防撞辅助' },
  { action: 'v_ifcs_stability_toggle', path: 'vehicle.state.flight.settings.ifcs_stability', kind: 'availability', label: '稳定性辅助' },
  { action: 'v_ifcs_core_toggle', path: 'vehicle.state.flight.settings.ifcs_core', kind: 'availability', label: 'IFCS 核心' },
  { action: 'v_ifcs_wind_compensation_toggle', path: 'vehicle.state.flight.settings.ifcs_wind_compensation', kind: 'availability', label: '风力补偿' },
  { action: 'v_ifcs_command_toggle', path: 'vehicle.state.flight.settings.ifcs_command_behaviour', kind: 'availability', label: '操控面行为' },
  { action: 'v_power_toggle_thrusters', path: 'vehicle.state.power.engines', kind: 'bool', onLabel: '已供电', offLabel: '已断电', label: '主引擎电源' },
  { action: 'v_power_toggle_weapons', path: 'vehicle.state.power.weapons', kind: 'bool', onLabel: '已供电', offLabel: '已断电', label: '武器电源' },
  { action: 'v_power_toggle_shields', path: 'vehicle.state.power.shield_generators', kind: 'bool', onLabel: '已供电', offLabel: '已断电', label: '护盾电源' },
  { action: 'v_lights', path: 'vehicle.state.lights_enabled', kind: 'bool', onLabel: '已开启', offLabel: '已关闭', label: '外部灯光' },
  { action: 'v_toggle_all_doors', path: 'vehicle.state.doors.open_state', kind: 'doorOpen', label: '全体舱门' },
  { action: 'v_toggle_all_doorlocks', path: 'vehicle.state.doors.lock_state', kind: 'doorLock', label: '全体门锁' },
  { action: 'v_weapon_gimbals_state_toggle', path: 'weapons.settings.gimbals_locked', kind: 'bool', invert: true, onLabel: '云台自由', offLabel: '云台已锁定', label: '武器云台' },
  { action: 'v_weapon_staggered_fire_toggle', path: 'weapons.settings.staggered_fire', kind: 'bool', onLabel: '已启用', offLabel: '已停用', label: '错序射击' },
  { action: 'v_weapon_pip_prec_line_toggle', path: 'weapons.settings.precision_lines', kind: 'bool', onLabel: '已启用', offLabel: '已停用', label: '精确瞄准线' },
  { action: 'v_weapon_pip_combination_type_toggle', path: 'weapons.settings.use_single_pips', kind: 'bool', onLabel: '已启用', offLabel: '已停用', label: '合并准星' },
  { action: 'v_weapon_pip_toggle_lead_lag', path: 'weapons.settings.use_lag_pips', kind: 'bool', onLabel: '已启用', offLabel: '已停用', label: '射击提前量' },
  { action: 'v_weapon_pip_fade_toggle', path: 'weapons.settings.use_fading_pips', kind: 'bool', onLabel: '已启用', offLabel: '已停用', label: '渐隐准星' },
  { action: 'v_weapon_ui_scale_toggle', path: 'weapons.settings.magnified_ui', kind: 'bool', onLabel: '已启用', offLabel: '已停用', label: '武器界面缩放' },
  { action: 'v_power_toggle', kind: 'allPower', label: '全舰电源' },
  { action: 'v_light_amplification_toggle', kind: 'lightAmp', label: '座舱夜视增强' },
];

export { CONTROL_BINDINGS };

const POWER_KEYS = [
  'powerplants',
  'engines',
  'weapons',
  'coolers',
  'life_support',
  'gravity_generators',
  'sensors',
  'shield_generators',
  'shield_emitters',
];

function readMirror(binding, frame) {
  if (binding.kind === 'allPower') {
    const power = frame?.vehicle?.state?.power;
    if (!power) return 'unknown';
    return POWER_KEYS.every((key) => power[key] === true) ? 'on' : 'off';
  }
  if (binding.kind === 'lightAmp') {
    if (frame?.turret && typeof frame.turret.light_amplification === 'boolean') {
      return frame.turret.light_amplification ? 'on' : 'off';
    }
    const value = getPath(frame, 'vehicle.state.flight.settings.flight_light_amplification');
    return typeof value === 'boolean' ? (value ? 'on' : 'off') : 'unknown';
  }
  const value = getPath(frame, binding.path);
  if (value === null || value === undefined) {
    // proto3 会省略值为 false 的普通 bool。若父消息存在（例如 vehicle.state 或 power），字段缺失就是关闭态；
    // 只有父消息本身缺失时才表示“未知/无数据”。
    if (binding.kind === 'bool') {
      const parentPath = binding.path.slice(0, binding.path.lastIndexOf('.'));
      const parent = getPath(frame, parentPath);
      if (parent && typeof parent === 'object') return binding.invert ? 'on' : 'off';
    }
    return 'unknown';
  }

  if (binding.kind === 'deploy' || binding.kind === 'cycle') {
    const tail = enumTail(value);
    if (tail === 'RETRACTED' || tail === 'CLOSED') return 'off';
    if (tail === 'DEPLOYED' || tail === 'OPENED') return 'on';
    if (tail === 'DEPLOYING' || tail === 'RETRACTING') return 'transitioning';
    return 'unknown';
  }
  if (binding.kind === 'doorOpen') {
    const tail = enumTail(value);
    if (tail === 'OPENED') return 'on';
    if (tail === 'CLOSED') return 'off';
    return 'unknown';
  }
  if (binding.kind === 'doorLock') {
    const tail = enumTail(value);
    if (tail === 'LOCKED') return 'on';
    if (tail === 'UNLOCKED') return 'off';
    return 'unknown';
  }
  if (binding.kind === 'availability') {
    if (typeof value === 'object' && value !== null && 'enabled' in value) {
      if (value.enabled === false) return 'unavailable';
      const active = typeof value.active === 'boolean' ? value.active : null;
      const state = active !== null
        ? (active ? 'on' : 'off')
        : value.enabled === true ? 'on' : 'unknown';
      if (state === 'unknown') return 'unknown';
      return binding.invert ? (state === 'on' ? 'off' : 'on') : state;
    }
    if (typeof value === 'object' && value !== null && binding.emptyIsOff && !('enabled' in value) && !('active' in value)) {
      // 已安装的布尔开关在 false 时可能被省略成 {}：先按原始标志 off，再应用 invert。
      const state = 'off';
      return binding.invert ? (state === 'on' ? 'off' : 'on') : state;
    }
    if (typeof value === 'boolean') {
      const state = value ? 'on' : 'off';
      return binding.invert ? (state === 'on' ? 'off' : 'on') : state;
    }
    return 'unknown';
  }
  if (typeof value !== 'boolean') return 'unknown';
  const state = value ? 'on' : 'off';
  return binding.invert ? (state === 'on' ? 'off' : 'on') : state;
}

function mirrorLabel(binding, state) {
  if (binding.kind === 'deploy' || binding.kind === 'cycle') {
    if (state === 'on') return '已展开';
    if (state === 'off') return '已收起';
    if (state === 'transitioning') return '展开/收起中';
  }
  if (binding.kind === 'doorOpen') return state === 'on' ? '已打开' : state === 'off' ? '已关闭' : '未知';
  if (binding.kind === 'doorLock') return state === 'on' ? '已上锁' : state === 'off' ? '未上锁' : '未知';
  if (state === 'on') return binding.onLabel || '已启用';
  if (state === 'off') return binding.offLabel || '已停用';
  if (state === 'transitioning') return '动作执行中';
  if (state === 'unavailable') return '当前载具不适用';
  return '状态未知';
}

export function evaluateControl(actionId, frame, { stale = false } = {}) {
  const binding = CONTROL_BINDINGS.find((entry) => entry.action === actionId);
  if (!binding) return null;

  const state = readMirror(binding, frame);
  const result = {
    state,
    label: mirrorLabel(binding, state),
    canFire: false,
    reason: null,
    bindingLabel: binding.label,
  };

  if (binding.kind === 'cycle') {
    result.canFire = binding.direction === 'forward' ? state === 'off' : state === 'on';
    result.reason = result.canFire
      ? null
      : state === 'transitioning' ? '动作执行中，请稍候' : state === 'unknown' ? '状态未知，暂不允许发送' : state === 'unavailable' ? '当前载具不适用' : binding.direction === 'forward' ? '当前已展开' : '当前已收起';
  } else {
    result.canFire = state === 'on' || state === 'off';
    result.reason = result.canFire
      ? null
      : state === 'transitioning' ? '动作执行中，请稍候' : state === 'unavailable' ? '当前载具不适用' : '状态未知，暂不允许发送';
  }

  if (stale) {
    result.canFire = false;
    result.reason = '数据已冻结';
  }
  return result;
}
