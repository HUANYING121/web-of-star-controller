import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const PROTO_ROOT = path.join(ROOT, 'starcitizen-sdk-sc-5.0.4', 'crates', 'sc-telemetry-proto', 'proto');
const API_PROTO = path.join(PROTO_ROOT, 'sc', 'game', 'telemetry', 'v1', 'api.proto');

const packageDefinition = protoLoader.loadSync(API_PROTO, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: false,
  oneofs: false,
  includeDirs: [PROTO_ROOT],
});
const grpcObject = grpc.loadPackageDefinition(packageDefinition);
const TelemetryService = grpcObject.sc.game.telemetry.v1.GameTelemetryService.service;

const KNOWN_ACTIONS = [
  ['v_flight_advanced_hud_toggle', 'spaceship_general', false],
  ['v_ifcs_command_toggle', 'spaceship_flight', false],
  ['v_ifcs_core_toggle', 'spaceship_flight', false],
  ['v_ifcs_gravity_compensation_toggle', 'spaceship_flight', false],
  ['v_ifcs_proximity_assist_toggle', 'spaceship_flight', false],
  ['v_ifcs_reset_gmeter_max', 'spaceship_flight', false],
  ['v_ifcs_speed_limiter_toggle', 'spaceship_flight', false],
  ['v_ifcs_stability_toggle', 'spaceship_flight', false],
  ['v_ifcs_throttle_swap_mode', 'spaceship_flight', false],
  ['v_ifcs_toggle_esp', 'spaceship_flight', false],
  ['v_ifcs_toggle_gforce_safety', 'spaceship_flight', false],
  ['v_ifcs_vector_decoupling_toggle', 'spaceship_flight', false],
  ['v_ifcs_vector_decoupling_on', 'spaceship_flight', false],
  ['v_ifcs_vector_decoupling_off', 'spaceship_flight', false],
  ['v_ifcs_wind_compensation_toggle', 'spaceship_flight', false],
  ['v_invoke_ping', 'spaceship_general', true],
  ['v_light_amplification_toggle', 'spaceship_general', false],
  ['v_lights', 'spaceship_general', false],
  ['v_lower', 'spaceship_general', false],
  ['v_master_mode_cycle', 'spaceship_flight', false],
  ['v_master_mode_set_scm', 'spaceship_flight', false],
  ['v_master_mode_set_nav', 'spaceship_flight', false],
  ['v_master_mode_set_stealth', 'spaceship_flight', false],
  ['v_nav', 'spaceship_flight', false],
  ['v_operator_mode_cycle_forward', 'spaceship_flight', false],
  ['v_power_toggle', 'spaceship_power', false],
  ['v_power_toggle_shields', 'spaceship_power', false],
  ['v_power_toggle_thrusters', 'spaceship_power', false],
  ['v_power_toggle_weapons', 'spaceship_power', false],
  ['v_scm', 'spaceship_flight', false],
  ['v_toggle_all_doorlocks', 'spaceship_general', false],
  ['v_toggle_all_doors', 'spaceship_general', false],
  ['v_toggle_landing_system', 'spaceship_general', false],
  ['v_transform_deploy', 'spaceship_general', false],
  ['v_transform_retract', 'spaceship_general', false],
  ['v_vtol_toggle', 'spaceship_general', false],
  ['v_weapon_gimbals_state_toggle', 'spaceship_weapons', false],
  ['v_weapon_pip_combination_type_toggle', 'spaceship_weapons', false],
  ['v_weapon_pip_fade_toggle', 'spaceship_weapons', false],
  ['v_weapon_pip_prec_line_toggle', 'spaceship_weapons', false],
  ['v_weapon_pip_toggle_lead_lag', 'spaceship_weapons', false],
  ['v_weapon_staggered_fire_toggle', 'spaceship_weapons', false],
  ['v_weapon_ui_scale_toggle', 'spaceship_weapons', false],
  // 危险动作由 Web of Star Controller 前端独立做 1.5 秒确认；模拟器故意把它们标为不可 holdable，验证两层规则不会混淆。
  ['v_eject', 'seat_general', false],
  ['v_emergency_exit', 'seat_general', false],
  ['v_self_destruct', 'spaceship_general', false],
  ['v_jettison_volatile_cargo', 'spaceship_mining', false],
].map(([action_name, category, holdable]) => ({ action_name, category, holdable }));

function bearerPassphrase(metadata) {
  const values = metadata?.get?.('authorization') || [];
  const header = values[0];
  if (typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length);
}

function statusError(code, message) {
  const error = new Error(message);
  error.code = code;
  error.details = message;
  return error;
}

export async function startMockServer({
  host = '127.0.0.1',
  port = 0,
  passphrase = 'demo',
  intervalMs = 200,
  streamMode = 'normal',
  afterFrames = 0,
  listErrorCode = null,
  listUnauthorized = false,
  triggerStatus = 'TRIGGER_GAME_ACTION_STATUS_OK',
  triggerErrorCode = null,
} = {}) {
  const state = {
    lightsEnabled: true,
    gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED',
    vtol: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED',
    transformation: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED',
    doorOpen: 'DOOR_OPEN_STATE_CLOSED',
    doorLock: 'DOOR_LOCK_STATE_LOCKED',
    powerAll: true,
    shieldPower: true,
    thrusterPower: true,
    weaponPower: true,
    coupled: true,
    gSafe: true,
    esp: true,
    core: true,
    gravityComp: true,
    windComp: true,
    speedLimiter: true,
    proximity: true,
    stability: true,
    command: true,
    lightAmp: false,
    gimbalLocked: false,
    masterMode: 'VEHICLE_MASTER_MODE_SCM',
  };

  const stats = { streams: 0, framesSent: 0, listCalls: 0, triggerCalls: 0 };
  const streamIntervals = new Set();
  let sequence = 0;
  const startedAt = Date.now();

  const triggerStatusName = (value) => {
    const raw = String(value || 'TRIGGER_GAME_ACTION_STATUS_OK');
    return raw.startsWith('TRIGGER_GAME_ACTION_STATUS_') ? raw : `TRIGGER_GAME_ACTION_STATUS_${raw}`;
  };
  const triggerStatusShort = (value) => String(value || 'TRIGGER_GAME_ACTION_STATUS_OK')
    .replace(/^TRIGGER_GAME_ACTION_STATUS_/, '');

  function gauge(current, max) {
    return { current, max };
  }

  function availability(enabled, active) {
    return { enabled, active };
  }

  function buildFrame(firstFrame) {
    sequence += 1;
    const t = (Date.now() - startedAt) / 1000;
    const speed = 420 + Math.sin(t * 0.55) * 24;
    const heading = (94 + t * 0.35) % 360;
    const heartRate = 76 + Math.sin(t * 1.1) * 6;
    const gCurrent = 1.0 + Math.sin(t * 0.8) * 0.35;
    const gMax = 2.9;
    const shieldFaces = [
      0.95 + Math.sin(t * 0.7) * 0.02,
      0.88 + Math.cos(t * 0.6) * 0.03,
      0.83 + Math.sin(t * 0.5) * 0.02,
      0.90 + Math.cos(t * 0.4) * 0.02,
    ];
    const shieldLevel = Math.min(1, Math.max(0, shieldFaces.reduce((a, b) => a + b, 0) / 4 + 0.03));
    const endsAtUnixMs = String(startedAt + 26 * 60 * 1000);
    const universeTimeUnixMs = String(Date.now() + 930 * 24 * 60 * 60 * 1000);

    const frame = {
      header: {
        sequence: String(sequence),
        game_time_unix_ms: String(Date.now()),
      },
      game: {
        state: 'GAME_STATE_IN_GAME',
        menu_open: false,
        game_mode: 'SC_Default',
        debug: {
          fps: 57.4 + Math.sin(t * 0.9) * 2.2,
          frame_time_ms: 17.2 + Math.sin(t * 0.9) * 0.7,
          main_thread_ms: 9.3 + Math.sin(t * 0.8) * 0.5,
          render_thread_ms: 4.1 + Math.cos(t * 0.6) * 0.4,
          gpu_ms: 12.1 + Math.sin(t * 0.5) * 0.8,
          vram: { used_mb: 7610, budget_mb: 12288 },
          network: {
            ping_ms: 34 + Math.sin(t * 0.4) * 3,
            packet_loss_percent: 0.1,
            bits_per_second_in: 900_000,
            bits_per_second_out: 380_000,
          },
          server: {
            fps: 29.8,
            min_frame_time_ms: 18.2,
            max_frame_time_ms: 74.5,
            hitch_count: 1,
          },
          universe_time_unix_ms: universeTimeUnixMs,
          shard_id: 'shard-usa-east-019',
          shard_name: 'USA East 019',
        },
      },
      vehicle: {
        state: {
          name: 'RSI 宙斯 Mk II ES',
          class_name: 'RSI_Zeus_Mk2_ES',
          manufacturer: 'Roberts Space Industries',
          type: 'VEHICLE_TYPE_SPACESHIP',
          lights_enabled: state.lightsEnabled,
          health: 0.94,
          doors: {
            open_state: state.doorOpen,
            lock_state: state.doorLock,
          },
          annunciators: {
            pwr: 'ANNUNCIATOR_STATE_NOMINAL',
            wpn: 'ANNUNCIATOR_STATE_NOMINAL',
            thr: 'ANNUNCIATOR_STATE_NOMINAL',
            shld: 'ANNUNCIATOR_STATE_NOMINAL',
            cool: 'ANNUNCIATOR_STATE_NOMINAL',
            qdrv: 'ANNUNCIATOR_STATE_NOMINAL',
            radr: 'ANNUNCIATOR_STATE_NOMINAL',
            prox: 'ANNUNCIATOR_STATE_NOMINAL',
            hit: 'ANNUNCIATOR_STATE_NOMINAL',
            misl: 'ANNUNCIATOR_STATE_NOMINAL',
          },
          flight: {
            state: {
              is_landed: false,
              gear: state.gear,
              vtol: state.vtol,
              transformation: state.transformation,
            },
            settings: {
              ifcs_coupled: availability(true, state.coupled),
              ifcs_esp: availability(true, state.esp),
              ifcs_gravity_compensation: availability(true, state.gravityComp),
              ifcs_g_safe: availability(true, state.gSafe),
              ifcs_cruise_mode: availability(true, false),
              ifcs_spacebreak_enables_boost: false,
              ifcs_speed_limiter: availability(true, state.speedLimiter),
              ifcs_proximity_assist: availability(true, state.proximity),
              ifcs_proximity_assist_landing: availability(true, false),
              ifcs_stability: availability(true, state.stability),
              ifcs_core: availability(true, state.core),
              advanced_hud_enabled_scm: true,
              advanced_hud_enabled_nav: false,
              advanced_hud_labels: true,
              course_prediction: true,
              ifcs_wind_compensation: availability(true, state.windComp),
              ifcs_g_safe_disabled_by_boost: false,
              ifcs_command_behaviour: availability(true, state.command),
              flight_light_amplification: state.lightAmp,
            },
            instruments: {
              speed,
              hydrogen_fuel: 0.78,
              quantum_fuel: 0.67,
              g_meter: gauge(gCurrent, gMax),
              boost: {
                engaged: false,
                output: 0.12,
                reserves: 0.84,
                critical: false,
              },
              altitude: 12840 + Math.sin(t * 0.2) * 90,
              radar_altitude: 2180 + Math.sin(t * 0.3) * 120,
              vertical_speed_indicator: Math.sin(t * 0.4) * 4.2,
              atmospheric_density: 0.32,
              heading,
            },
          },
          power: {
            powerplants: state.powerAll,
            engines: state.thrusterPower,
            weapons: state.weaponPower,
            coolers: state.powerAll,
            life_support: state.powerAll,
            gravity_generators: state.powerAll,
            sensors: state.powerAll,
            shield_generators: state.shieldPower,
            shield_emitters: state.shieldPower,
          },
          shields: {
            level: shieldLevel,
            faces: shieldFaces,
          },
          master_mode: {
            mode: state.masterMode,
            spooled: true,
          },
          quantum_travel: {
            state: 'QUANTUM_TRAVEL_STATE_IDLE',
            spool_ratio: 0.03,
            calibration_ratio: 0,
          },
        },
      },
      weapons: {
        settings: {
          fallback_convergence_distance: true,
          magnified_ui: false,
          precision_lines: true,
          staggered_fire: false,
          use_lag_pips: true,
          use_single_pips: false,
          use_fading_pips: true,
          gimbals_locked: state.gimbalLocked,
        },
        preset_index: 0,
        preset_name: '全部武器',
        weapons: [
          { name: 'CF-337 豹猫激光连发炮', is_powered: state.weaponPower, ready_to_fire: true, contained_in_preset: true },
          { name: 'CF-337 豹猫激光连发炮', is_powered: state.weaponPower, ready_to_fire: true, contained_in_preset: true },
          { name: '神射手导弹挂架', is_powered: state.weaponPower, ready_to_fire: true, contained_in_preset: true },
        ],
        countermeasures: [
          { type: 'COUNTERMEASURE_TYPE_DECOY', amount: 48 },
          { type: 'COUNTERMEASURE_TYPE_NOISE', amount: 24 },
        ],
      },
      actor: {
        vitals: {
          health: gauge(100, 100),
          oxygen: gauge(100, 100),
          hunger: gauge(74, 100),
          thirst: gauge(62, 100),
          body_temperature: gauge(36.8, 37.5),
          heart_rate: heartRate,
          gravity: 1.0,
          pressure: 1.0,
          intoxication_level: 0,
        },
        state: {
          locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED',
          crew_role: 'ACTOR_CREW_ROLE_PILOT',
          seat_name: 'Pilot Seat',
          uec_balance: '1284500',
          operator_mode: 'ACTOR_OPERATOR_MODE_FLIGHT',
          location: {
            hierarchy: [
              { id: 'stanton', display_name: '斯坦顿星系' },
              { id: 'microtech', display_name: '微科星' },
              { id: 'new_babbage', display_name: '新巴贝奇' },
            ],
            jurisdiction: { id: 'uee', display_name: 'UEE 管制区' },
            armistice_zone: true,
          },
          tracked_contract: {
            revision: 7,
            ...(firstFrame
              ? {
                  details: {
                    contract_id: 'delivery_meds_microtech',
                    title: '货运：医疗物资补给',
                    giver_name: '本地货运公会',
                    current_objective: { text: '将医疗物资运送至新巴贝奇医院' },
                    objectives_completed: 2,
                    objectives_total: 4,
                    ends_at_unix_ms: endsAtUnixMs,
                  },
                }
              : {}),
          },
          crime_stat: 0,
          player_name: 'Vega_Runner',
        },
        environment: {
          external_temperature: -31 + Math.sin(t * 0.2) * 2,
          ambient_radiation_rate: 0.08,
          breathable_atmosphere: false,
        },
      },
    };

    if (firstFrame) {
      frame.events = {
        events: [{ type: 'GAME_EVENT_TYPE_ACTOR_ENTER_SEAT' }],
      };
    }
    return frame;
  }

  function applyAction(actionName, holdMs) {
    const toggle = (key) => { state[key] = !state[key]; };
    switch (actionName) {
      case 'v_lights': toggle('lightsEnabled'); break;
      case 'v_toggle_landing_system':
        state.gear = state.gear === 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED'
          ? 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED'
          : 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED';
        break;
      case 'v_vtol_toggle':
        state.vtol = state.vtol === 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED'
          ? 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED'
          : 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED';
        break;
      case 'v_transform_deploy': state.transformation = 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED'; break;
      case 'v_transform_retract': state.transformation = 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED'; break;
      case 'v_toggle_all_doors':
        state.doorOpen = state.doorOpen === 'DOOR_OPEN_STATE_OPENED' ? 'DOOR_OPEN_STATE_CLOSED' : 'DOOR_OPEN_STATE_OPENED';
        break;
      case 'v_toggle_all_doorlocks':
        state.doorLock = state.doorLock === 'DOOR_LOCK_STATE_LOCKED' ? 'DOOR_LOCK_STATE_UNLOCKED' : 'DOOR_LOCK_STATE_LOCKED';
        break;
      case 'v_power_toggle': {
        const next = !state.powerAll;
        state.powerAll = next;
        state.shieldPower = next;
        state.thrusterPower = next;
        state.weaponPower = next;
        break;
      }
      case 'v_power_toggle_shields': toggle('shieldPower'); break;
      case 'v_power_toggle_thrusters': toggle('thrusterPower'); break;
      case 'v_power_toggle_weapons': toggle('weaponPower'); break;
      case 'v_ifcs_vector_decoupling_toggle': toggle('coupled'); break;
      case 'v_ifcs_vector_decoupling_on': state.coupled = true; break;
      case 'v_ifcs_vector_decoupling_off': state.coupled = false; break;
      case 'v_ifcs_toggle_gforce_safety': toggle('gSafe'); break;
      case 'v_ifcs_toggle_esp': toggle('esp'); break;
      case 'v_ifcs_core_toggle': toggle('core'); break;
      case 'v_ifcs_gravity_compensation_toggle': toggle('gravityComp'); break;
      case 'v_ifcs_wind_compensation_toggle': toggle('windComp'); break;
      case 'v_ifcs_speed_limiter_toggle': toggle('speedLimiter'); break;
      case 'v_ifcs_proximity_assist_toggle': toggle('proximity'); break;
      case 'v_ifcs_stability_toggle': toggle('stability'); break;
      case 'v_ifcs_command_toggle': toggle('command'); break;
      case 'v_light_amplification_toggle': toggle('lightAmp'); break;
      case 'v_master_mode_set_scm': state.masterMode = 'VEHICLE_MASTER_MODE_SCM'; break;
      case 'v_master_mode_set_nav':
      case 'v_nav':
        state.masterMode = 'VEHICLE_MASTER_MODE_NAVIGATION';
        break;
      case 'v_master_mode_set_stealth': state.masterMode = 'VEHICLE_MASTER_MODE_STEALTH'; break;
      case 'v_weapon_gimbals_state_toggle': toggle('gimbalLocked'); break;
      case 'v_invoke_ping':
        // The ping has no persistent telemetry; holding it is accepted by the mock.
        break;
      default:
        break;
    }
    void holdMs;
  }

  const server = new grpc.Server();

  const implementation = {
    telemetryStream(call) {
      const presented = bearerPassphrase(call.metadata);
      if (presented !== passphrase) {
        call.emit('error', statusError(grpc.status.UNAUTHENTICATED, '口令错误或缺失（mock）'));
        return;
      }
      stats.streams += 1;
      let firstFrame = true;
      let framesSentThisStream = 0;
      let frozenFrame = null;
      const timer = setInterval(() => {
        if (call.cancelled || call.destroyed) {
          clearInterval(timer);
          streamIntervals.delete(timer);
          return;
        }
        if (streamMode === 'freeze' && framesSentThisStream >= afterFrames) {
          if (!frozenFrame) frozenFrame = buildFrame(firstFrame);
          call.write(frozenFrame);
          return;
        }
        call.write(buildFrame(firstFrame));
        stats.framesSent += 1;
        framesSentThisStream += 1;
        firstFrame = false;
        if (streamMode === 'silent' && framesSentThisStream >= afterFrames) {
          clearInterval(timer);
          streamIntervals.delete(timer);
          return;
        }
        if (streamMode === 'end' && framesSentThisStream >= afterFrames) {
          clearInterval(timer);
          streamIntervals.delete(timer);
          call.end();
          return;
        }
        if (streamMode === 'error' && framesSentThisStream >= afterFrames) {
          clearInterval(timer);
          streamIntervals.delete(timer);
          call.emit('error', statusError(grpc.status.UNAVAILABLE, 'mock：模拟流错误'));
          return;
        }
      }, intervalMs);
      streamIntervals.add(timer);
      call.on('cancelled', () => {
        clearInterval(timer);
        streamIntervals.delete(timer);
      });
    },

    listTriggerableActions(call, callback) {
      stats.listCalls += 1;
      const presented = bearerPassphrase(call.metadata);
      if (presented !== passphrase) {
        callback(statusError(grpc.status.UNAUTHENTICATED, '口令错误或缺失（mock）'));
        return;
      }
      if (listUnauthorized) {
        callback(statusError(grpc.status.UNAUTHENTICATED, 'mock：白名单拒绝'));
        return;
      }
      if (listErrorCode) {
        callback(statusError(listErrorCode, 'mock：白名单错误'));
        return;
      }
      callback(null, { actions: KNOWN_ACTIONS });
    },

    triggerGameAction(call, callback) {
      stats.triggerCalls += 1;
      const presented = bearerPassphrase(call.metadata);
      if (presented !== passphrase) {
        callback(statusError(grpc.status.UNAUTHENTICATED, '口令错误或缺失（mock）'));
        return;
      }
      const request = call.request || {};
      const actionName = typeof request.action_name === 'string' ? request.action_name : '';
      const holdMs = Number(request.hold_ms || 0);
      const listed = KNOWN_ACTIONS.find((entry) => entry.action_name === actionName);
      if (!listed) {
        callback(null, {
          status: 'TRIGGER_GAME_ACTION_STATUS_UNKNOWN_ACTION',
          message: 'mock：白名单中没有该动作',
        });
        return;
      }
      if (holdMs > 0 && !listed.holdable) {
        callback(null, {
          status: 'TRIGGER_GAME_ACTION_STATUS_HOLD_NOT_ALLOWED',
          message: 'mock：该动作不支持长按',
        });
        return;
      }
      if (triggerErrorCode) {
        callback(statusError(triggerErrorCode, 'mock：动作执行错误'));
        return;
      }
      applyAction(actionName, holdMs);
      const status = triggerStatusName(triggerStatus);
      callback(null, {
        status,
        message: triggerStatusShort(status) === 'ok' ? 'mock：动作已执行' : `mock：动作结果 ${triggerStatusShort(status)}`,
      });
    },
  };

  server.addService(TelemetryService, implementation);
  const boundPort = await new Promise((resolve, reject) => {
    server.bindAsync(`${host}:${port}`, grpc.ServerCredentials.createInsecure(), (error, boundPort) => {
      if (error) reject(error);
      else resolve(boundPort);
    });
  });
  let stopped = false;

  async function stop() {
    if (stopped) return;
    stopped = true;
    for (const timer of streamIntervals) clearInterval(timer);
    streamIntervals.clear();
    server.forceShutdown();
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  return {
    address: `${host}:${boundPort}`,
    port: boundPort,
    passphrase,
    stop,
    stats: () => ({ ...stats }),
  };
}

function cliValue(name, fallback) {
  const argv = process.argv.slice(2);
  const at = argv.indexOf(name);
  return at >= 0 ? argv[at + 1] : fallback;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const host = cliValue('--host', '127.0.0.1');
  const port = Number(cliValue('--port', '2942'));
  const passphrase = cliValue('--passphrase', 'demo');
  const intervalMs = Number(cliValue('--interval-ms', '200'));

  startMockServer({ host, port, passphrase, intervalMs }).then((mock) => {
    console.log('');
    console.log('  Web of Star Controller 模拟游戏已启动（官方 gRPC 协议）');
    console.log(`  地址       ${mock.address}`);
    console.log(`  口令       ${mock.passphrase}`);
    console.log(`  帧间隔     ${intervalMs} ms`);
    console.log('  现在启动控制中心并连接即可体验。Ctrl+C 停止。');
    console.log('');

    const shutdown = async () => {
      await mock.stop();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }).catch((error) => {
    console.error(`模拟器启动失败：${error.message}`);
    process.exit(1);
  });
}
