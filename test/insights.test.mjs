import test from 'node:test';
import assert from 'node:assert/strict';

import {
  HOLD_TO_CONFIRM_MS,
  DANGEROUS_ACTIONS,
  requiresHoldConfirmation,
  atmosphereBand,
  LifeTracker,
  ShipWatch,
  MissionWatch,
  CONTROL_BINDINGS,
  evaluateControl,
} from '../public/insights.js';

function frame(overrides = {}) {
  return {
    header: { sequence: '1' },
    game: { state: 'GAME_STATE_IN_GAME', menu_open: false },
    vehicle: { state: {} },
    events: { events: [] },
    ...overrides,
  };
}

function shipFrame(overrides = {}) {
  return frame({
    vehicle: {
      state: {
        health: 1,
        shields: { level: 1, faces: [1, 1, 1, 1] },
        flight: { instruments: { hydrogen_fuel: 1, quantum_fuel: 0.5, speed: 100 } },
      },
    },
    ...overrides,
  });
}

function eventFrame(type, sequence = '1', extras = {}) {
  return frame({ header: { sequence }, events: { events: [{ type }] }, ...extras });
}

test('危险动作保护常量与判断', () => {
  assert.equal(HOLD_TO_CONFIRM_MS, 1500);
  assert.equal(DANGEROUS_ACTIONS.length, 4);
  assert.equal(requiresHoldConfirmation('v_eject'), true);
  assert.equal(requiresHoldConfirmation('v_self_destruct'), true);
  assert.equal(requiresHoldConfirmation('v_lights'), false);
});

test('大气密度分级与边界', () => {
  assert.equal(atmosphereBand(-1), null);
  assert.equal(atmosphereBand('nope'), null);
  assert.equal(atmosphereBand(0.009).code, 'VAC');
  assert.equal(atmosphereBand(0.01).code, 'THIN');
  assert.equal(atmosphereBand(0.3).code, 'MID');
  assert.equal(atmosphereBand(0.9).code, 'DENSE');
  assert.equal(atmosphereBand(2).name, '浓密');
});

test('生命状态：死亡事件、同序列只消费一次、重生', () => {
  const life = new LifeTracker();
  let out = life.observe(eventFrame('GAME_EVENT_TYPE_ACTOR_DEAD'), { now: 1000 });
  assert.equal(out.dead, true);
  assert.equal(out.changed, true);
  assert.equal(out.reason, 'event');

  out = life.observe(eventFrame('GAME_EVENT_TYPE_ACTOR_DEAD'), { now: 1100 });
  assert.equal(out.changed, false);
  assert.equal(life.dead, true);

  out = life.observe(eventFrame('GAME_EVENT_TYPE_ACTOR_RESPAWN', '2'), { now: 2000 });
  assert.equal(out.dead, false);
  assert.equal(out.changed, true);
});

test('生命状态：生命值归零边沿与 max 为 0 不误判', () => {
  const life = new LifeTracker();
  const health = (current, max) => frame({ actor: { vitals: { health: { current, max } } } });

  assert.equal(life.observe(health(0, 0), { now: 1000 }).dead, false);
  assert.equal(life.observe(health(0, 100), { now: 2000 }).dead, true);
  assert.equal(life.observe(health(0, 100), { now: 3000 }).changed, false);
  assert.equal(life.observe(health(1, 100), { now: 4000 }).dead, false);
});

test('生命状态：断线清除与超时', () => {
  const life = new LifeTracker(30000);
  life.observe(eventFrame('GAME_EVENT_TYPE_ACTOR_DEAD'), { now: 1000 });
  const offline = life.observe(null, { live: false, now: 2000 });
  assert.equal(offline.dead, false);
  assert.equal(offline.reason, 'link');

  life.observe(eventFrame('GAME_EVENT_TYPE_ACTOR_DEAD', '5'), { now: 5000 });
  assert.equal(life.dead, true);
  const timedOut = life.observe(eventFrame('GAME_EVENT_TYPE_ACTOR_SPAWN', '5'), { now: 36000 });
  assert.equal(timedOut.dead, false);
});

test('舰船观察：离线重置与冻结保留', () => {
  const ship = new ShipWatch();
  ship.observe(shipFrame(), { now: 1000 });
  const frozen = ship.observe(shipFrame({ header: { sequence: '2' } }), { stale: true, now: 2000 });
  assert.equal(frozen.frozen, true);
  assert.equal(frozen.newCriticals.length, 0);
  assert.equal(frozen.active, true);

  const offline = ship.observe(null, { live: false, now: 3000 });
  assert.equal(offline.active, false);
  assert.equal(offline.trend.length, 0);
  assert.equal(offline.draining, null);
});

test('舰船观察：护盾回充与满值不算回充', () => {
  const ship = new ShipWatch();
  ship.observe(shipFrame(), { now: 0 });
  ship.observe(shipFrame({ vehicle: { state: { shields: { level: 0.5, faces: [0.5] } } } }), { now: 400 });
  const rising = ship.observe(shipFrame({ vehicle: { state: { shields: { level: 0.55, faces: [0.55] } } } }), { now: 900 });
  assert.equal(rising.recharging, true);

  const full = ship.observe(shipFrame(), { now: 2000 });
  assert.equal(full.recharging, false);
});

test('舰船观察：燃料消耗选择更快的氢', () => {
  const ship = new ShipWatch();
  ship.observe(shipFrame(), { now: 0 });
  const drained = ship.observe(shipFrame({
    vehicle: { state: { flight: { instruments: { hydrogen_fuel: 0.7, quantum_fuel: 0.5, speed: 100 } } } },
  }), { now: 1100 });
  assert.equal(drained.draining, 'hydrogen');
});

test('舰船观察：速度加速度与趋势采样', () => {
  const ship = new ShipWatch();
  ship.observe(shipFrame(), { now: 0 });
  assert.equal(ship.observe(shipFrame(), { now: 300 }).acceleration, null);
  const accelerated = ship.observe(shipFrame({
    vehicle: { state: { flight: { instruments: { hydrogen_fuel: 1, quantum_fuel: 0.5, speed: 101 } } } },
  }), { now: 500 });
  assert.ok(Math.abs(accelerated.acceleration - 2) < 0.01);
  assert.equal(accelerated.trend.length, 1);
});

test('舰船观察：临界边沿恢复后再次触发', () => {
  const ship = new ShipWatch();
  ship.observe(shipFrame(), { now: 0 });
  const first = ship.observe(shipFrame({ vehicle: { state: { health: 0.2, shields: { level: 0.4, faces: [0.4] } } } }), { now: 1000 });
  assert.deepEqual(first.newCriticals, ['hull']);
  assert.equal(ship.observe(shipFrame({ vehicle: { state: { health: 0.2, shields: { level: 0.4, faces: [0.4] } } } }), { now: 2000 }).newCriticals.length, 0);

  ship.observe(shipFrame(), { now: 3000 });
  const second = ship.observe(shipFrame({ vehicle: { state: { health: 0.2, shields: { level: 0.4, faces: [0.4] } } } }), { now: 4000 });
  assert.deepEqual(second.newCriticals, ['hull']);
});

test('舰船观察：首个样本已临界时不误报边沿，离船后重新取样', () => {
  const ship = new ShipWatch();
  const critical = shipFrame({ vehicle: { state: { health: 0.2, shields: { level: 0.4, faces: [0.4] } } } });
  const first = ship.observe(critical, { now: 0 });
  assert.deepEqual(first.criticals, ['hull']);
  assert.deepEqual(first.newCriticals, []);
  assert.equal(ship.observe(critical, { now: 500 }).newCriticals.length, 0);
  assert.equal(ship.observe(frame({ vehicle: null }), { now: 1000 }).active, false);
  const backInShip = ship.observe(critical, { now: 1500 });
  assert.deepEqual(backInShip.criticals, ['hull']);
  assert.deepEqual(backInShip.newCriticals, []);
});

function trackedFrame(details, sequence = '1') {
  return frame({
    header: { sequence },
    actor: { state: { tracked_contract: { revision: 1, details } } },
  });
}

test('任务观察：无合同、pending 与首次静默', () => {
  const missions = new MissionWatch();
  assert.equal(missions.observe(frame(), { now: 1000 }).status, 'none');
  assert.equal(missions.observe(trackedFrame(null), { now: 2000 }).status, 'updating');
  const first = missions.observe(trackedFrame({ title: 'A', current_objective: { text: '去 1 号点' }, objectives_completed: 0, objectives_total: 3 }), { now: 3000 });
  assert.equal(first.notices.length, 0);
  assert.equal(first.status, 'tracked');
});

test('任务观察：完成与新目标在数字变化时分别提醒', () => {
  const missions = new MissionWatch();
  missions.observe(trackedFrame({ title: 'A', current_objective: { text: '送达 10 箱' }, objectives_completed: 0, objectives_total: 3 }), { now: 1000 });
  const out = missions.observe(trackedFrame({ title: 'A', current_objective: { text: '消灭 5 艘' }, objectives_completed: 1, objectives_total: 3 }, '2'), { now: 2000 });
  assert.deepEqual(out.notices.map((n) => n.type), ['objective_done', 'new_objective']);
});

test('任务观察：数字折叠后同形只发进度、换合同发 tracked', () => {
  const missions = new MissionWatch();
  missions.observe(trackedFrame({ title: 'A', current_objective: { text: '行驶 10 km' }, objectives_completed: 1, objectives_total: 3 }), { now: 1000 });
  const progress = missions.observe(trackedFrame({ title: 'A', current_objective: { text: '行驶 8 km' }, objectives_completed: 1, objectives_total: 3 }, '2'), { now: 2000 });
  assert.deepEqual(progress.notices.map((n) => n.type), ['progress']);

  const tracked = missions.observe(trackedFrame({ title: 'B', current_objective: { text: '到达' }, objectives_completed: 0, objectives_total: 1 }, '3'), { now: 3000 });
  assert.equal(tracked.notices[0].type, 'tracked');
});

test('任务观察：目标文本暂时为空不虚构新目标，重新出现后才通知', () => {
  const missions = new MissionWatch();
  missions.observe(trackedFrame({ title: 'A', current_objective: { text: '抵达机库' }, objectives_completed: 1, objectives_total: 2 }), { now: 1000 });
  const cleared = missions.observe(trackedFrame({ title: 'A', current_objective: null, objectives_completed: 1, objectives_total: 2 }, '2'), { now: 2000 });
  assert.deepEqual(cleared.notices, []);
  const next = missions.observe(trackedFrame({ title: 'A', current_objective: { text: '交付货物' }, objectives_completed: 1, objectives_total: 2 }, '3'), { now: 3000 });
  assert.deepEqual(next.notices.map((notice) => notice.type), ['new_objective']);
});

test('任务观察：首次发现即临近截止也提醒一次，延期后允许再次提醒', () => {
  const missions = new MissionWatch();
  assert.deepEqual(missions.observe(trackedFrame({ title: 'A', current_objective: { text: '待命' }, objectives_completed: 0, objectives_total: 1, ends_at_unix_ms: 200000 }), { now: 100000 }).notices.map((n) => n.type), ['expiry_warning']);
  assert.equal(missions.observe(trackedFrame({ title: 'A', current_objective: { text: '待命' }, objectives_completed: 0, objectives_total: 1, ends_at_unix_ms: 200000 }, '2'), { now: 100500 }).notices.length, 0);
  assert.equal(missions.observe(trackedFrame({ title: 'A', current_objective: { text: '待命' }, objectives_completed: 0, objectives_total: 1, ends_at_unix_ms: 200000 }, '3'), { now: 100500 }).notices.length, 0);

  missions.observe(trackedFrame({ title: 'A', current_objective: { text: '待命' }, objectives_completed: 0, objectives_total: 1, ends_at_unix_ms: 600000 }, '4'), { now: 110000 });
  assert.deepEqual(missions.observe(trackedFrame({ title: 'A', current_objective: { text: '待命' }, objectives_completed: 0, objectives_total: 1, ends_at_unix_ms: 600000 }, '5'), { now: 540000 }).notices.map((n) => n.type), ['expiry_warning']);
});

test('状态镜像：布尔、反相与不适用', () => {
  assert.equal(evaluateControl('v_not_real', frame()), null);
  assert.equal(evaluateControl('v_lights', frame({ vehicle: { state: { lights_enabled: true } } })).canFire, true);
  assert.equal(evaluateControl('v_lights', frame({ vehicle: { state: { lights_enabled: false } } })).state, 'off');
  assert.equal(evaluateControl('v_lights', frame()).state, 'off');
  assert.equal(evaluateControl('v_lights', frame()).canFire, true);
  // 实机 proto3：普通 bool=false 被省略。父消息存在时，缺失字段应视为关闭且允许点按，不可误判成未知后禁用。
  const omittedLights = evaluateControl('v_lights', frame({ vehicle: { state: {} } }));
  assert.equal(omittedLights.state, 'off');
  assert.equal(omittedLights.label, '已关闭');
  assert.equal(omittedLights.canFire, true);
  const omittedEnginePower = evaluateControl('v_power_toggle_thrusters', frame({ vehicle: { state: { power: { weapons: true } } } }));
  assert.equal(omittedEnginePower.state, 'off');
  assert.equal(omittedEnginePower.canFire, true);

  const coupled = evaluateControl('v_ifcs_vector_decoupling_toggle', frame({ vehicle: { state: { flight: { settings: { ifcs_coupled: { enabled: true, active: true } } } } } }));
  assert.equal(coupled.state, 'off');
  assert.equal(coupled.label, '耦合中');
  // 实机解耦：protobuf 默认标量省略后遥测对象为 {}，必须仍允许恢复耦合。
  const wireDecoupled = evaluateControl('v_ifcs_vector_decoupling_toggle', frame({ vehicle: { state: { flight: { settings: { ifcs_coupled: {} } } } } }));
  assert.equal(wireDecoupled.state, 'on');
  assert.equal(wireDecoupled.label, '解耦中');
  assert.equal(wireDecoupled.canFire, true);

  const gimbal = evaluateControl('v_weapon_gimbals_state_toggle', frame({ weapons: { settings: { gimbals_locked: true } } }));
  assert.equal(gimbal.state, 'off');
  assert.equal(gimbal.label, '云台已锁定');
  const freeGimbal = evaluateControl('v_weapon_gimbals_state_toggle', frame({ weapons: { settings: { gimbals_locked: false } } }));
  assert.equal(freeGimbal.state, 'on');
  assert.equal(freeGimbal.label, '云台自由');
});

test('状态镜像：部署、舱门、门锁与过渡期', () => {
  assert.equal(evaluateControl('v_toggle_landing_system', frame({ vehicle: { state: { flight: { state: { gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED' } } } } })).state, 'on');
  assert.equal(evaluateControl('v_toggle_landing_system', frame({ vehicle: { state: { flight: { state: { gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING' } } } } })).canFire, false);
  assert.equal(evaluateControl('v_toggle_all_doors', frame({ vehicle: { state: { doors: { open_state: 'DOOR_OPEN_STATE_OPENED' } } } })).state, 'on');
  assert.equal(evaluateControl('v_toggle_all_doorlocks', frame({ vehicle: { state: { doors: { lock_state: 'DOOR_LOCK_STATE_LOCKED' } } } })).state, 'on');
});

test('状态镜像：循环两个方向、全舰电源、夜视优先炮塔、冻结', () => {
  const retracted = frame({ vehicle: { state: { flight: { state: { transformation: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED' } } } } });
  const deployed = frame({ vehicle: { state: { flight: { state: { transformation: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED' } } } } });
  assert.equal(evaluateControl('v_transform_deploy', retracted).canFire, true);
  assert.equal(evaluateControl('v_transform_deploy', deployed).canFire, false);
  assert.equal(evaluateControl('v_transform_retract', deployed).canFire, true);
  assert.equal(evaluateControl('v_transform_retract', retracted).canFire, false);
  assert.equal(evaluateControl('v_transform_deploy', retracted).label, '已收起');
  assert.equal(evaluateControl('v_transform_retract', deployed).label, '已展开');

  const power = { powerplants: true, engines: true, weapons: true, coolers: true, life_support: true, gravity_generators: true, sensors: true, shield_generators: true, shield_emitters: true };
  assert.equal(evaluateControl('v_power_toggle', frame({ vehicle: { state: { power } } })).state, 'on');
  assert.equal(evaluateControl('v_power_toggle', frame({ vehicle: { state: { power: { ...power, engines: false } } } })).state, 'off');

  const amp = evaluateControl('v_light_amplification_toggle', frame({ turret: { light_amplification: true }, vehicle: { state: { flight: { settings: { flight_light_amplification: false } } } } }));
  assert.equal(amp.state, 'on');

  assert.equal(evaluateControl('v_lights', frame({ vehicle: { state: { lights_enabled: true } } }), { stale: true }).canFire, false);
  assert.equal(evaluateControl('v_lights', frame({ vehicle: { state: { lights_enabled: true } } }), { stale: true }).reason, '数据已冻结');
});

test('状态镜像：Availability 不可用与 active 优先', () => {
  const unavailable = evaluateControl('v_ifcs_toggle_esp', frame({ vehicle: { state: { flight: { settings: { ifcs_esp: { enabled: false, active: true } } } } } }));
  assert.equal(unavailable.state, 'unavailable');
  assert.equal(unavailable.canFire, false);

  const on = evaluateControl('v_ifcs_toggle_esp', frame({ vehicle: { state: { flight: { settings: { ifcs_esp: { enabled: true, active: true } } } } } }));
  assert.equal(on.state, 'on');
  assert.equal(on.canFire, true);
});

test('控制绑定表完整且动作唯一', () => {
  assert.ok(CONTROL_BINDINGS.length >= 29);
  const actions = CONTROL_BINDINGS.map((entry) => entry.action);
  assert.equal(new Set(actions).size, actions.length);
});
