// 动作目录：动作快照与英文短标签来自上游动作资源 1.0.1，来源和许可见 THIRD_PARTY_NOTICES.md。
// 依据 Star Citizen Developer Terms and Licence 做非商业 Star Citizen 项目适配，非官方。
// 中文名称由 Web of Star Controller 本地化；运行时仍以游戏 ListTriggerableActions 白名单为准，本目录只用于标签与分组。
import { ACTION_ICONS } from './game-icons/manifest.js';

const GROUPS = {"Flight":"飞行操控","Weapons":"武器系统","Power":"能源与防御","Ship":"舰体机构","Seat":"乘员座位","Modes":"行动模式","Player":"玩家行动","Emotes":"表情动作","Salvage":"回收作业","Mining":"采矿作业","Scanning":"扫描探测"};
const EMOTES = {"emote_agree":"同意","emote_angry":"生气","emote_atease":"稍息","emote_attention":"立正","emote_blah":"啰嗦","emote_bored":"无聊","emote_bow":"鞠躬","emote_burp":"打嗝","emote_cheer":"欢呼","emote_chicken":"胆小","emote_clap":"鼓掌","emote_come":"过来","emote_cry":"哭泣","emote_dance":"跳舞","emote_disagree":"不同意","emote_failure":"失败","emote_flex":"秀肌肉","emote_flirt":"调情","emote_gasp":"倒吸一口气","emote_gloat":"得意","emote_greet":"问候","emote_laugh":"大笑","emote_launch":"起跳","emote_point":"指","emote_rude":"粗鲁","emote_salute":"敬礼","emote_sit":"坐下","emote_sleep":"睡觉","emote_smell":"闻","emote_taunt":"挑衅","emote_threaten":"威胁","emote_wait":"等待","emote_wave":"挥手","emote_whistle":"吹口哨"};
const EXACT = {"mobiglas":"mobiGlas 手环界面","toggle_flashlight":"手电筒","v_starmap":"星图","visor_wipe":"面罩清洁","toggleEquipHelmet":"切换头盔","pc_pit_inventory":"个人库存","foip_cyclechannel":"循环通讯频道","foip_pushtotalk":"按键通话","foip_pushtotalk_proximity":"近距离按键通话","foip_viewownplayer":"自拍视角","headtrack_enabled":"头部追踪","headtrack_recenter_device":"头部追踪重新居中","hmd_recenter":"VR 重新居中","hmd_theater_mode_toggle":"VR 影院模式","hmd_toggle":"开启 VR"};
const ROWS = [["v_lights","LIGHTS","Ship"],["v_lights_off","LGT OFF","Ship"],["v_lights_on","LGT ON","Ship"],["mobiglas","MOBIGLAS","Player"],["toggle_flashlight","FLASHLT","Player"],["v_starmap","STARMAP","Player"],["visor_wipe","WIPE","Player"],["emote_agree","AGREE","Emotes"],["emote_angry","ANGRY","Emotes"],["emote_atease","AT EASE","Emotes"],["emote_attention","ATTENTN","Emotes"],["emote_blah","BLAH","Emotes"],["emote_bored","BORED","Emotes"],["emote_bow","BOW","Emotes"],["emote_burp","BURP","Emotes"],["emote_cheer","CHEER","Emotes"],["emote_chicken","CHICKEN","Emotes"],["emote_clap","CLAP","Emotes"],["emote_come","COME","Emotes"],["emote_cry","CRY","Emotes"],["emote_dance","DANCE","Emotes"],["emote_disagree","DISAGREE","Emotes"],["emote_failure","FAILURE","Emotes"],["emote_flex","FLEX","Emotes"],["emote_flirt","FLIRT","Emotes"],["emote_gasp","GASP","Emotes"],["emote_gloat","GLOAT","Emotes"],["emote_greet","GREET","Emotes"],["emote_laugh","LAUGH","Emotes"],["emote_launch","LAUNCH","Emotes"],["emote_point","POINT","Emotes"],["emote_rude","RUDE","Emotes"],["emote_salute","SALUTE","Emotes"],["emote_sit","SIT","Emotes"],["emote_sleep","SLEEP","Emotes"],["emote_smell","SMELL","Emotes"],["emote_taunt","TAUNT","Emotes"],["emote_threaten","THREATEN","Emotes"],["emote_wait","WAIT","Emotes"],["emote_wave","WAVE","Emotes"],["emote_whistle","WHISTLE","Emotes"],["v_eject","EJECT","Seat"],["v_emergency_exit","EXT SEAT","Seat"],["v_enter_remote_turret_1","TURRET 1","Seat"],["v_enter_remote_turret_2","TURRET 2","Seat"],["v_enter_remote_turret_3","TURRET 3","Seat"],["v_light_amplification_off","LAMP OFF","Seat"],["v_light_amplification_on","LAMP ON","Seat"],["v_light_amplification_toggle","LAMP","Seat"],["v_operator_mode_cycle_back","OPS PREV","Modes"],["v_operator_mode_cycle_forward","OPS NEXT","Modes"],["v_set_flight_mode","FLIGHT","Modes"],["v_set_guns_mode","GUNS","Modes"],["v_set_mining_mode","MINING","Modes"],["v_set_quantum_mode","QUANTUM","Modes"],["v_set_refuel_mode","REFUEL","Modes"],["v_set_salvage_mode","SALVAGE","Modes"],["v_set_scan_mode","SCANNING","Modes"],["v_toggle_docking_request","DOCKING","Ship"],["v_toggle_qdrive_engagement","QT DRIVE","Ship"],["v_close_all_doors","SHUT DRS","Ship"],["v_flightready","FLT RDY","Ship"],["v_lock_all_doors","LOCK DRS","Ship"],["v_lock_all_ports","LOCK PRT","Ship"],["v_open_all_doors","OPEN DRS","Ship"],["v_self_destruct","DESTRUCT","Ship"],["v_toggle_all_doorlocks","DR LOCKS","Ship"],["v_toggle_all_doors","DOORS","Ship"],["v_toggle_all_portlocks","PRT LOCK","Ship"],["v_unlock_all_doors","UNLK DRS","Ship"],["v_unlock_all_ports","UNLK PRT","Ship"],["v_atc_request","ATC","Flight"],["v_atc_loading_area_request","ATC CRGO","Flight"],["v_toggle_landing_system","GEAR","Flight"],["v_deploy_landing_system","GEAR DN","Flight"],["v_retract_landing_system","GEAR UP","Flight"],["v_flight_advanced_hud_off","HUD OFF","Flight"],["v_flight_advanced_hud_on","HUD ON","Flight"],["v_flight_advanced_hud_toggle","ADV HUD","Flight"],["v_ifcs_toggle_gforce_safety","G-SAFE","Flight"],["v_ifcs_gsafe_on","G-SF ON","Flight"],["v_ifcs_gsafe_off","G-SF OFF","Flight"],["v_ifcs_proximity_assist_off","PROX OFF","Flight"],["v_ifcs_proximity_assist_on","PROX ON","Flight"],["v_ifcs_proximity_assist_toggle","PROX","Flight"],["v_ifcs_reset_gmeter_max","G RESET","Flight"],["v_ifcs_toggle_esp","ESP","Flight"],["v_ifcs_vector_decoupling_off","COUPLED","Flight"],["v_ifcs_vector_decoupling_on","DECPL ON","Flight"],["v_ifcs_vector_decoupling_toggle","DECOUPLE","Flight"],["v_master_mode_cycle","MODE","Flight"],["v_master_mode_set_nav","NAV","Flight"],["v_master_mode_set_scm","SCM","Flight"],["v_transform_cycle","XFORM","Flight"],["v_transform_deploy","XFRM OUT","Flight"],["v_transform_retract","XFRM IN","Flight"],["v_vtol_off","VTOL OFF","Flight"],["v_vtol_on","VTOL ON","Flight"],["v_vtol_toggle","VTOL","Flight"],["v_power_set_off","PWR OFF","Power"],["v_power_set_on","PWR ON","Power"],["v_power_set_shields_off","SHLD OFF","Power"],["v_power_set_shields_on","SHLD ON","Power"],["v_power_set_thrusters_off","THRSTOFF","Power"],["v_power_set_thrusters_on","THRST ON","Power"],["v_power_set_weapons_off","WPN OFF","Power"],["v_power_set_weapons_on","WPN ON","Power"],["v_power_toggle","POWER","Power"],["v_power_toggle_shields","SHIELDS","Power"],["v_power_toggle_thrusters","THRUST","Power"],["v_power_toggle_weapons","WEAPONS","Power"],["v_invoke_ping","PING","Ship"],["v_target_hail","HAIL","Ship"],["v_ifcs_command_toggle","CMD","Flight"],["v_ifcs_command_on","CMD ON","Flight"],["v_ifcs_command_off","CMD OFF","Flight"],["v_ifcs_core_toggle","IFCS","Flight"],["v_ifcs_core_on","IFCS ON","Flight"],["v_ifcs_core_off","IFCS OFF","Flight"],["v_ifcs_gravity_compensation_toggle","GRAVCOMP","Flight"],["v_ifcs_gravity_compensation_on","GRV ON","Flight"],["v_ifcs_gravity_compensation_off","GRV OFF","Flight"],["v_ifcs_speed_limiter_toggle","SPD LIM","Flight"],["v_ifcs_speed_limiter_on","LIM ON","Flight"],["v_ifcs_speed_limiter_off","LIM OFF","Flight"],["v_ifcs_speed_limiter_up","LIM UP","Flight"],["v_ifcs_speed_limiter_down","LIM DN","Flight"],["v_ifcs_stability_toggle","STAB","Flight"],["v_ifcs_stability_on","STAB ON","Flight"],["v_ifcs_stability_off","STAB OFF","Flight"],["v_ifcs_wind_compensation_toggle","WINDCOMP","Flight"],["v_ifcs_wind_compensation_on","WIND ON","Flight"],["v_ifcs_wind_compensation_off","WIND OFF","Flight"],["v_weapon_gimbals_state_toggle","GIMBAL","Weapons"],["v_weapon_gimbals_state_set_locked","GMB LOCK","Weapons"],["v_weapon_gimbals_state_set_unlocked","GMB FREE","Weapons"],["v_weapon_pip_combination_type_toggle","PIP MODE","Weapons"],["v_weapon_pip_combination_type_set_combined_weapon_group","PIP GRP","Weapons"],["v_weapon_pip_combination_type_set_single","PIP ONE","Weapons"],["v_weapon_pip_fade_toggle","PIP FADE","Weapons"],["v_weapon_pip_fade_on","FADE ON","Weapons"],["v_weapon_pip_fade_off","FADE OFF","Weapons"],["v_weapon_pip_prec_line_toggle","PREC LN","Weapons"],["v_weapon_pip_prec_line_on","PREC ON","Weapons"],["v_weapon_pip_prec_line_off","PREC OFF","Weapons"],["v_weapon_pip_toggle_lead_lag","LEAD/LAG","Weapons"],["v_weapon_pip_set_lead","PIP LEAD","Weapons"],["v_weapon_pip_set_lag","PIP LAG","Weapons"],["v_weapon_staggered_fire_toggle","STAGGER","Weapons"],["v_weapon_staggered_fire_on","STGR ON","Weapons"],["v_weapon_staggered_fire_off","STGR OFF","Weapons"],["v_weapon_ui_scale_toggle","MAGNIFY","Weapons"],["v_weapon_ui_scale_on","MAG ON","Weapons"],["v_weapon_ui_scale_off","MAG OFF","Weapons"],["v_toggle_mining_laser_type","FRAC/EXT","Mining"],["v_mining_use_consumable1","MODULE 1","Mining"],["v_mining_use_consumable2","MODULE 2","Mining"],["v_mining_use_consumable3","MODULE 3","Mining"],["v_mining_use_permanent_modifier","PERM MOD","Mining"],["v_jettison_volatile_cargo","JETTISON","Mining"],["v_salvage_toggle_gimbal_mode","SLV GMBL","Salvage"],["v_salvage_reset_gimbal","GMB RST","Salvage"],["v_salvage_increase_beam_spacing","SPACE +","Salvage"],["v_salvage_decrease_beam_spacing","SPACE -","Salvage"],["v_salvage_toggle_beam_spacing_axis","AXIS","Salvage"],["v_salvage_focus_all_heads","FOC ALL","Salvage"],["v_salvage_focus_left","FOC L","Salvage"],["v_salvage_focus_right","FOC R","Salvage"],["v_salvage_focus_fracture","SLV FRAC","Salvage"],["v_salvage_focus_disintegrate","SLV DIS","Salvage"],["v_salvage_cycle_modifiers_focused","MOD FOC","Salvage"],["v_salvage_cycle_modifiers_left","MOD L","Salvage"],["v_salvage_cycle_modifiers_right","MOD R","Salvage"],["v_salvage_cycle_modifiers_structural","MOD STR","Salvage"],["tractor_beam_vehicle_increase_distance","TRCT OUT","Salvage"],["tractor_beam_vehicle_decrease_distance","TRCT IN","Salvage"],["v_scanning_trigger_scan","SCAN","Scanning"],["v_inc_scan_focus_level","FOCUS +","Scanning"],["v_dec_scan_focus_level","FOCUS -","Scanning"],["v_ifcs_throttle_swap_mode","SWAP THR","Flight"],["v_ifcs_throttle_set_sticky","STICKY","Flight"],["v_ifcs_throttle_set_normal","NORMAL","Flight"],["toggleEquipHelmet","HELMET","Player"],["pc_pit_inventory","INVENTRY","Player"],["foip_cyclechannel","CHANNEL","Player"],["foip_pushtotalk","PTT","Player"],["foip_pushtotalk_proximity","PTT PROX","Player"],["foip_viewownplayer","SELF CAM","Player"],["headtrack_enabled","HEADTRK","Player"],["headtrack_recenter_device","HT RECTR","Player"],["hmd_recenter","VR RECTR","Player"],["hmd_theater_mode_toggle","THEATER","Player"],["hmd_toggle","VR ON","Player"]];

const zhName = function zhName(action, label, category) {
  if (EMOTES[action]) return EMOTES[action];
  if (EXACT[action]) return EXACT[action];
  const group = GROUPS[category] || '其他动作';

  if (category === 'Seat') {
    if (action === 'v_eject') return '弹射';
    if (action === 'v_emergency_exit') return '紧急离座';
    if (/enter_remote_turret_(\d)/.test(action)) return `进入远程炮塔 ${action.match(/enter_remote_turret_(\d)/)[1]}`;
    if (/light_amplification_off/.test(action)) return '座舱夜视增强关闭';
    if (/light_amplification_on/.test(action)) return '座舱夜视增强开启';
    if (/light_amplification_toggle/.test(action)) return '座舱夜视增强';
  }
  if (category === 'Modes') {
    if (action === 'v_operator_mode_cycle_back') return '上一个操作员模式';
    if (action === 'v_operator_mode_cycle_forward') return '下一个操作员模式';
    const modeMap = { flight: '飞行', guns: '炮手', mining: '采矿', quantum: '量子', refuel: '加油', salvage: '回收', scan: '扫描' };
    const m = action.match(/^v_set_(\w+)_mode$/);
    if (m && modeMap[m[1]]) return `切换到${modeMap[m[1]]}模式`;
  }
  if (category === 'Ship') {
    if (action === 'v_toggle_docking_request') return '停靠请求';
    if (action === 'v_toggle_qdrive_engagement') return '量子驱动';
    if (action === 'v_close_all_doors') return '关闭全部舱门';
    if (action === 'v_open_all_doors') return '打开全部舱门';
    if (action === 'v_lock_all_doors') return '锁定全部舱门';
    if (action === 'v_unlock_all_doors') return '解锁全部舱门';
    if (action === 'v_lock_all_ports') return '锁定全部舱口';
    if (action === 'v_unlock_all_ports') return '解锁全部舱口';
    if (action === 'v_toggle_all_doors') return '全体舱门';
    if (action === 'v_toggle_all_doorlocks') return '全体门锁';
    if (action === 'v_toggle_all_portlocks') return '全体舱口锁';
    if (action === 'v_flightready') return '飞行就绪';
    if (action === 'v_self_destruct') return '自毁';
    if (action === 'v_invoke_ping') return '扫描脉冲';
    if (action === 'v_target_hail') return '呼叫目标';
    if (action === 'v_lights') return '外部灯光';
    if (action === 'v_lights_off') return '外部灯光关闭';
    if (action === 'v_lights_on') return '外部灯光开启';
  }
  if (category === 'Power') {
    if (action === 'v_power_set_off') return '全舰电源关闭';
    if (action === 'v_power_set_on') return '全舰电源开启';
    if (action === 'v_power_set_shields_off') return '护盾电源关闭';
    if (action === 'v_power_set_shields_on') return '护盾电源开启';
    if (action === 'v_power_set_thrusters_off') return '推进器电源关闭';
    if (action === 'v_power_set_thrusters_on') return '推进器电源开启';
    if (action === 'v_power_set_weapons_off') return '武器电源关闭';
    if (action === 'v_power_set_weapons_on') return '武器电源开启';
    if (action === 'v_power_toggle') return '全舰电源';
    if (action === 'v_power_toggle_shields') return '护盾电源';
    if (action === 'v_power_toggle_thrusters') return '推进器电源';
    if (action === 'v_power_toggle_weapons') return '武器电源';
  }
  if (category === 'Weapons') {
    if (action === 'v_weapon_gimbals_state_toggle') return '武器云台锁定';
    if (action === 'v_weapon_gimbals_state_set_locked') return '锁定武器云台';
    if (action === 'v_weapon_gimbals_state_set_unlocked') return '解锁武器云台';
    if (action === 'v_weapon_pip_combination_type_toggle') return '合并准星';
    if (action === 'v_weapon_pip_combination_type_set_combined_weapon_group') return '编组合并准星';
    if (action === 'v_weapon_pip_combination_type_set_single') return '单准星模式';
    if (action === 'v_weapon_pip_fade_toggle') return '准星淡出';
    if (action === 'v_weapon_pip_fade_on') return '准星淡出开启';
    if (action === 'v_weapon_pip_fade_off') return '准星淡出关闭';
    if (action === 'v_weapon_pip_prec_line_toggle') return '精确瞄准线';
    if (action === 'v_weapon_pip_prec_line_on') return '精确瞄准线开启';
    if (action === 'v_weapon_pip_prec_line_off') return '精确瞄准线关闭';
    if (action === 'v_weapon_pip_toggle_lead_lag') return '射击提前量';
    if (action === 'v_weapon_pip_set_lead') return '提前量准星';
    if (action === 'v_weapon_pip_set_lag') return '滞后准星';
    if (action === 'v_weapon_staggered_fire_toggle') return '武器错序射击';
    if (action === 'v_weapon_staggered_fire_on') return '武器错序射击开启';
    if (action === 'v_weapon_staggered_fire_off') return '武器错序射击关闭';
    if (action === 'v_weapon_ui_scale_toggle') return '武器界面缩放';
    if (action === 'v_weapon_ui_scale_on') return '武器界面放大';
    if (action === 'v_weapon_ui_scale_off') return '武器界面缩放关闭';
  }
  if (category === 'Mining') {
    if (action === 'v_toggle_mining_laser_type') return '切换采矿激光类型';
    if (/v_mining_use_consumable(\d)/.test(action)) return `使用采矿耗材 ${action.match(/v_mining_use_consumable(\d)/)[1]}`;
    if (action === 'v_mining_use_permanent_modifier') return '使用永久增幅器';
    if (action === 'v_jettison_volatile_cargo') return '抛弃易爆货物';
  }
  if (category === 'Salvage') {
    if (action === 'v_salvage_toggle_gimbal_mode') return '回收云台模式';
    if (action === 'v_salvage_reset_gimbal') return '重置回收云台';
    if (action === 'v_salvage_increase_beam_spacing') return '增大回收光束间距';
    if (action === 'v_salvage_decrease_beam_spacing') return '减小回收光束间距';
    if (action === 'v_salvage_toggle_beam_spacing_axis') return '切换回收光束间距轴';
    if (action === 'v_salvage_focus_all_heads') return '聚焦全部回收头';
    if (action === 'v_salvage_focus_left') return '聚焦左回收头';
    if (action === 'v_salvage_focus_right') return '聚焦右回收头';
    if (action === 'v_salvage_focus_fracture') return '聚焦破碎模式';
    if (action === 'v_salvage_focus_disintegrate') return '聚焦分解模式';
    if (action === 'v_salvage_cycle_modifiers_focused') return '循环当前回收增幅';
    if (action === 'v_salvage_cycle_modifiers_left') return '循环左回收增幅';
    if (action === 'v_salvage_cycle_modifiers_right') return '循环右回收增幅';
    if (action === 'v_salvage_cycle_modifiers_structural') return '循环结构回收增幅';
    if (action === 'tractor_beam_vehicle_increase_distance') return '牵引光束伸长';
    if (action === 'tractor_beam_vehicle_decrease_distance') return '牵引光束缩短';
  }
  if (category === 'Scanning') {
    if (action === 'v_scanning_trigger_scan') return '启动扫描';
    if (action === 'v_inc_scan_focus_level') return '提高扫描聚焦';
    if (action === 'v_dec_scan_focus_level') return '降低扫描聚焦';
  }
  if (category === 'Flight') {
    if (action === 'v_atc_request') return '空管呼叫';
    if (action === 'v_atc_loading_area_request') return '空管装卸区呼叫';
    if (action === 'v_toggle_landing_system') return '起落架系统';
    if (action === 'v_deploy_landing_system') return '放下起落架';
    if (action === 'v_retract_landing_system') return '收起起落架';
    if (action === 'v_flight_advanced_hud_toggle') return '高级 HUD';
    if (action === 'v_flight_advanced_hud_on') return '高级 HUD 开启';
    if (action === 'v_flight_advanced_hud_off') return '高级 HUD 关闭';
    if (action === 'v_ifcs_toggle_gforce_safety') return 'G-Safe 过载保护';
    if (action === 'v_ifcs_gsafe_on') return '开启 G-Safe';
    if (action === 'v_ifcs_gsafe_off') return '关闭 G-Safe';
    if (action === 'v_ifcs_proximity_assist_toggle') return '近距防撞辅助';
    if (action === 'v_ifcs_proximity_assist_on') return '近距防撞辅助开启';
    if (action === 'v_ifcs_proximity_assist_off') return '近距防撞辅助关闭';
    if (action === 'v_ifcs_reset_gmeter_max') return '重置峰值过载';
    if (action === 'v_ifcs_toggle_esp') return '精确瞄准增强 ESP';
    if (action === 'v_ifcs_vector_decoupling_toggle') return '飞行耦合 / 解耦';
    if (action === 'v_ifcs_vector_decoupling_on') return '飞行解耦';
    if (action === 'v_ifcs_vector_decoupling_off') return '飞行耦合';
    if (action === 'v_master_mode_cycle') return '循环主模式';
    if (action === 'v_master_mode_set_nav') return '主模式：导航 NAV';
    if (action === 'v_master_mode_set_scm') return '主模式：SCM';
    if (action === 'v_transform_cycle') return '循环变形机构';
    if (action === 'v_transform_deploy') return '展开变形机构';
    if (action === 'v_transform_retract') return '收起变形机构';
    if (action === 'v_vtol_toggle') return 'VTOL 垂直起降';
    if (action === 'v_vtol_on') return '开启 VTOL';
    if (action === 'v_vtol_off') return '关闭 VTOL';
    if (action === 'v_ifcs_command_toggle') return '操控面稳定';
    if (action === 'v_ifcs_command_on') return '操控面稳定开启';
    if (action === 'v_ifcs_command_off') return '操控面稳定关闭';
    if (action === 'v_ifcs_core_toggle') return 'IFCS 核心';
    if (action === 'v_ifcs_core_on') return 'IFCS 核心开启';
    if (action === 'v_ifcs_core_off') return 'IFCS 核心关闭';
    if (action === 'v_ifcs_gravity_compensation_toggle') return '重力补偿';
    if (action === 'v_ifcs_gravity_compensation_on') return '重力补偿开启';
    if (action === 'v_ifcs_gravity_compensation_off') return '重力补偿关闭';
    if (action === 'v_ifcs_speed_limiter_toggle') return '速度限制器';
    if (action === 'v_ifcs_speed_limiter_on') return '速度限制器开启';
    if (action === 'v_ifcs_speed_limiter_off') return '速度限制器关闭';
    if (action === 'v_ifcs_speed_limiter_up') return '提高速度限制';
    if (action === 'v_ifcs_speed_limiter_down') return '降低速度限制';
    if (action === 'v_ifcs_stability_toggle') return '稳定性辅助';
    if (action === 'v_ifcs_stability_on') return '稳定性辅助开启';
    if (action === 'v_ifcs_stability_off') return '稳定性辅助关闭';
    if (action === 'v_ifcs_wind_compensation_toggle') return '风力补偿';
    if (action === 'v_ifcs_wind_compensation_on') return '风力补偿开启';
    if (action === 'v_ifcs_wind_compensation_off') return '风力补偿关闭';
    if (action === 'v_ifcs_throttle_swap_mode') return '巡航油门模式';
    if (action === 'v_ifcs_throttle_set_sticky') return '黏性油门';
    if (action === 'v_ifcs_throttle_set_normal') return '普通油门';
  }
  return `${group}·${label}`;
};

export const ACTION_CATALOG = Object.freeze(
  ROWS.reduce((map, [action, label, category]) => {
    map[action] = Object.freeze({
      name: zhName(action, label, category),
      group: GROUPS[category] || '其他动作',
      shortLabel: label,
      sourceCategory: category,
      icon: `/game-icons/${ACTION_ICONS[action]}`,
    });
    return map;
  }, {}),
);

export const CATALOG_GROUPS = Object.freeze([
  '飞行操控', '能源与防御', '武器系统', '舰体机构', '乘员座位', '行动模式',
  '玩家行动', '表情动作', '回收作业', '采矿作业', '扫描探测', '其他动作',
]);
