/* Web of Star Controller — lightweight runtime bilingual layer. */
const LANG_KEY = 'webofstar.language';
let current = 'zh';
try { if (localStorage.getItem(LANG_KEY) === 'en') current = 'en'; } catch { /* private mode */ }

const EN = {
  // Shell and navigation
  'Web of Star Controller': 'Web of Star Controller',
  '遥测控制中心 · 正在连接后台服务': 'Telemetry Control Center · Connecting to background service',
  '暂时无法连接电脑上的控制中心，请确认后台服务正在运行。': 'Cannot reach the control center on your PC. Make sure the background service is running.',
  '连接恢复后刷新此页面即可直接进入 · 非官方社区项目': 'Refresh this page when the connection returns · Unofficial community project',
  '连接游戏遥测': 'Connect Game Telemetry',
  '把本机游戏遥测服务接入 Web of Star Controller。口令只用于本次连接，不会保存在浏览器或电脑磁盘。': 'Connect the local game telemetry service to Web of Star Controller. The passphrase is used for this connection only and is not saved in the browser or on disk.',
  '游戏服务地址': 'Game service address',
  'Game Telemetry 口令': 'Game Telemetry passphrase',
  '显示或隐藏口令': 'Show or hide passphrase',
  '游戏内 Options → Comms, FOIP, VR & Head Tracking：开启 Game Telemetry（使用控制页再开 Game Telemetry Actions），复制 Game Telemetry Passphrase 粘贴到上方。口令不会保存。': 'In game: Options → Comms, FOIP, VR & Head Tracking. Enable Game Telemetry (and Game Telemetry Actions for controls), then copy Game Telemetry Passphrase here. The passphrase is not saved.',
  '连接': 'Connect',
  '先进入控制台': 'Open dashboard first',
  '非官方社区项目 · SDK 5.0.4': 'Unofficial community project · SDK 5.0.4',
  '未连接': 'Disconnected', '连接中': 'Connecting', '等待遥测': 'Waiting for telemetry', '实时同步': 'Live', '口令被拒': 'Passphrase rejected', '请求限流': 'Rate limited', '等待游戏': 'Waiting for game', '连接错误': 'Connection error', '数据冻结': 'Frozen data', '等待新帧': 'Waiting for new frames',
  '游戏内时间': 'Game time', '处理': 'Resolve',
  '角色死亡 · 等待重生': 'Character down · Waiting to respawn', '检测到死亡事件或生命值归零；当前遥测读数可能来自失能后的状态，请以游戏画面为准。': 'A death event or zero health was detected. Readings may reflect the incapacitated state; trust the game view.',
  '主导航': 'Main navigation', '总览': 'Overview', '飞船': 'Ship', '控制': 'Controls', '船员': 'Crew', '设置': 'Settings',
  // Status banners
  '尚未连接游戏遥测': 'Game telemetry is not connected', '连接本机游戏服务后，这里会实时显示飞船与船员状态。': 'Connect to the local game service to see live ship and crew status.',
  '正在连接游戏遥测': 'Connecting to game telemetry', '正在验证口令并读取动作白名单，请稍候。': 'Verifying the passphrase and loading the action allowlist…',
  '已连接，等待遥测帧': 'Connected · Waiting for telemetry frames', '如果游戏仍在主菜单，请进入宇宙；进入后数据会自动出现。': 'If the game is still at the main menu, enter the universe. Data will appear automatically.',
  '游戏口令被拒绝': 'Game passphrase rejected', '请在游戏内重新复制 Game Telemetry Passphrase，然后更新连接口令。': 'Copy a fresh Game Telemetry Passphrase from the game, then update the connection.',
  '游戏暂时限制了遥测请求': 'The game temporarily limited telemetry requests', '游戏可能因连续尝试而短暂限流，控制中心会在退避后自动重试。': 'Repeated attempts can trigger throttling. The control center will retry automatically.',
  '无法连接游戏遥测服务': 'Cannot reach the game telemetry service', '请确认游戏正在运行并开启 Game Telemetry；控制中心会自动重试。': 'Make sure the game is running and Game Telemetry is enabled. The control center will retry automatically.',
  '遥测连接发生错误': 'Telemetry connection error', '请检查游戏版本与遥测设置。': 'Check the game version and telemetry settings.',
  '遥测数据已冻结': 'Telemetry data is frozen', '超过设定时限仍没有新的游戏帧内容；屏幕保留最后一次读数，请勿把它们当作实时状态。': 'No new frame content arrived before the timeout. The last readings are retained and should not be treated as live.',
  '连接游戏': 'Connect game', '更新口令': 'Update passphrase', '检查口令': 'Check passphrase', '连接设置': 'Connection settings',
  // Shared labels
  '暂无数据': 'No data', '未开放': 'Unavailable', '点按发送': 'Tap to send', '点按 / 长按': 'Tap / hold', '点按切换开 / 关': 'Tap to toggle on / off', '点按循环切换': 'Tap to cycle', '未有数据': 'No data',
  '当前不可用': 'Unavailable', '状态未知': 'Unknown', '已启用': 'Enabled', '已停用': 'Disabled', '已开启': 'On', '已关闭': 'Off', '已供电': 'Powered', '已断电': 'Unpowered', '已展开': 'Deployed', '已收起': 'Retracted', '已打开': 'Open', '已关闭': 'Closed', '已上锁': 'Locked', '未上锁': 'Unlocked', '已锁定': 'Locked', '已解锁': 'Unlocked', '已耦合': 'Coupled', '已解耦': 'Decoupled', '解耦中': 'Decoupled', '耦合中': 'Coupled', '已着陆': 'Landed', '航行中': 'In flight', '飞行 / 离地': 'Flight / Airborne', '已连接': 'Connected', '已断开': 'Disconnected', '已执行': 'Executed', '操作过快': 'Too fast', '未被接受': 'Not accepted', '执行失败': 'Failed', '不支持长按': 'Hold unsupported', '被游戏拦截': 'Blocked by game', '结果未知': 'Unknown result',
  '未知': 'Unknown', '正在启动…': 'Starting…', '正在停止…': 'Stopping…', '正在重启…': 'Restarting…', '启动服务': 'Start service', '停止服务': 'Stop service', '重新启动': 'Restart', '日志目录': 'Log folder', '在浏览器中打开': 'Open in browser', '后台运行中': 'Service running', '服务已停止': 'Service stopped', '本次访问码': 'Access code', '访问方式': 'Access mode', '局域网直连': 'Direct LAN', '等待服务启动': 'Waiting for service', '电脑本机打开': 'Open on this PC',
  '启动': 'Start', '停止': 'Stop', '重启': 'Restart', '服务面板': 'Service panel', '复制网址': 'Copy URL', '复制访问密码': 'Copy code', '复制访问码': 'Copy code',
  // Overview / hero
  '姿态与航向': 'Attitude & heading', '实时飞行仪表': 'Live flight instruments', '推进剂与加力': 'Propellant & boost', '氢燃料': 'Hydrogen fuel', '跃迁燃料': 'Quantum fuel', '加力储备': 'Boost reserve', '船体': 'Hull', '护盾': 'Shields', '舰体与护盾': 'Hull & shields', '该载具未报告护盾数据': 'No shield data reported', '船员生命概览': 'Crew vitals overview', '生命': 'Health', '血氧': 'Oxygen', '饥饿': 'Hunger', '饮水': 'Hydration', '系统告警面板': 'System alerts', '所有监控系统正常': 'All monitored systems nominal', '此载具未报告告警面板数据': 'No annunciator data reported', '位置与任务': 'Location & contracts', '位置尚未同步': 'Location not synchronized', '司法辖区': 'Jurisdiction', '停火区': 'Armistice zone', '正在追踪的合同': 'Tracked contract', '当前未追踪合同': 'No tracked contract', '目标进度': 'Objective progress', '剩余时限': 'Time remaining', '新版本合同详情同步中…': 'Synchronizing new contract details…', '合同详情尚未到达': 'Contract details have not arrived', '最近操作回执': 'Recent action results', '尚未在此设备上触发动作': 'No actions triggered on this device', '在「控制」页轻点或长按游戏允许的动作。': 'Tap or hold a game-approved action on the Controls page.', '飞行速度': 'Flight speed', '千米 / 时 · KM/H': 'KILOMETERS / HOUR · KM/H', '主模式': 'Master mode', '量子': 'Quantum', '航行': 'Ready', '实时速度': 'Live speed', '速度遥测暂不可用': 'Speed telemetry unavailable', '无线电高度': 'Radio altitude', '雷达高度': 'Radar altitude', '海拔高度': 'Barometric altitude', '垂直速度': 'Vertical speed', '升降速度': 'Vertical speed', '当前过载': 'Current G-force', '峰值过载': 'Peak G-force', '大气密度': 'Atmospheric density', '温度': 'Temperature',
  // Ship
  '载具识别与状态': 'Vehicle identity & status', '宇宙飞船': 'Spaceship', '名称': 'Name', '内部型号': 'Internal model', '制造商': 'Manufacturer', '飞行模式': 'Flight state', '主模式': 'Master mode', '起落架': 'Landing gear', 'VTOL 推进器': 'VTOL thrusters', '变形机构': 'Transformation', '外部灯光': 'Exterior lights', '舱门': 'Doors', '炮塔夜视增强': 'Turret night vision', '不适用': 'Not applicable', '不支持': 'Unsupported', '切换中': 'Changing', '量子跃迁': 'Quantum travel', '驱动状态': 'Drive state', '跃迁目标': 'Destination', '未锁定': 'No lock', '预计抵达': 'ETA', '剩余航程': 'Distance remaining', '引擎充能': 'Spooling', '目标校准': 'Calibration', '飞行仪表详值': 'Detailed flight instruments', '速度': 'Speed', '海拔高度': 'Altitude', '雷达 / 对地高度': 'Radar / AGL altitude', '过载 G': 'G-force', '峰值': 'Peak', '航向': 'Heading', '真空': 'Vacuum', '大气': 'Atmosphere', '氢燃料': 'Hydrogen fuel', '量子燃料': 'Quantum fuel', '加力状态': 'Boost state', '工作中': 'Active', '输出': 'Output', '未启用': 'Inactive', '加力储备': 'Boost reserve', '临界': 'Critical', '舰体与护盾分布': 'Hull & shield distribution', '船体完整度': 'Hull integrity', '总护盾': 'Total shields', '整体护盾': 'Overall shield', '前护盾': 'Front shield', '后护盾': 'Rear shield', '左护盾': 'Left shield', '右护盾': 'Right shield', '能源分组': 'Power groups', '反应堆': 'Power plants', '主引擎': 'Engines', '武器': 'Weapons', '冷却器': 'Coolers', '生命维持': 'Life support', '重力发生器': 'Gravity generators', '传感器': 'Sensors', '护盾发生器': 'Shield generators', '护盾发射器': 'Shield emitters', '在线 ON': 'ONLINE', '离线 OFF': 'OFFLINE', 'IFCS 与飞控设置': 'IFCS & flight settings', '游戏遥测只读': 'Read-only telemetry', '飞行耦合': 'Flight coupling', '精确瞄准增强 ESP': 'Enhanced Stick Precision (ESP)', '重力补偿': 'Gravity compensation', 'G-Safe 过载保护': 'G-Safe protection', '巡航油门模式': 'Cruise throttle mode', '速度限制器': 'Speed limiter', '近距防撞辅助': 'Proximity assist', '着陆近距辅助': 'Landing proximity assist', '稳定性辅助': 'Stability assist', 'IFCS 核心': 'IFCS core', '风力补偿': 'Wind compensation', '操控面行为': 'Command surfaces', '操控面稳定': 'Command stability', '未安装 / 不可用': 'Not installed / unavailable', '开启 · ACTIVE': 'ON · ACTIVE', '待机 / 关闭': 'Standby / OFF', '辅助显示与加成': 'Assist displays & boosters', '刹车联动加力': 'Spacebrake engages boost', '高级 HUD（SCM）': 'Advanced HUD (SCM)', '高级 HUD（NAV）': 'Advanced HUD (NAV)', '高级 HUD 标签': 'Advanced HUD labels', '航迹预测': 'Course prediction', '加力时解除 G-Safe': 'Boost disables G-Safe', '座舱夜视增强': 'Cockpit night vision', '武器系统': 'Weapon systems', '反制措施余量': 'Countermeasure stock', '武器控制选项': 'Weapon options', '云台锁定': 'Gimbal lock', '已锁定（固定前向）': 'Locked forward', '自由云台': 'Free gimbal', '错序射击': 'Staggered fire', '合并准星': 'Combined pips', '提前量准星': 'Lead pips', '渐隐准星': 'Fading pips', '精确瞄准线': 'Precision lines', '未报告武器挂点': 'No weapon hardpoints reported', '未命名武器': 'Unnamed weapon', '就绪': 'Ready', '待命': 'Standby', '未编组': 'Not in preset', '热诱饵': 'Decoy flares', '箔条干扰': 'Chaff noise', '游戏诊断 · Debug Info': 'Game diagnostics · Debug Info', '客户端帧率': 'Client FPS', '帧时': 'Frame time', '主线程 / 渲染线程': 'Main / render thread', 'GPU 帧时': 'GPU frame time', '显存': 'VRAM', '网络往返 / 丢包': 'Ping / packet loss', '服务器帧率': 'Server FPS', '卡顿': 'Hitches', '分片 / 模式': 'Shard / mode', '游戏世界时间': 'Universe time', '当前过载': 'Current G-force',
  // Crew
  '船员与角色': 'Crew & character', '尚未收到船员遥测': 'No crew telemetry received', '进入宇宙并生成角色后，这里会显示生命体征、位置、司法区与追踪合同。': 'Enter the universe and spawn a character to see vitals, location, jurisdiction and tracked contracts.', '生命体征 · 船员': 'Vitals · Crew', '生命值': 'Health', '血氧饱和度': 'Blood oxygen', '饱食度': 'Hunger', '水分': 'Hydration', '核心体温': 'Core temperature', '暂无数据': 'No data', '实时心率': 'Live heart rate', '局部重力': 'Local gravity', '气压': 'Pressure', '角色档案': 'Character profile', '行动状态': 'Locomotion', '当前座位': 'Current seat', '船员角色': 'Crew role', '操作员模式': 'Operator mode', '账户余额': 'Balance', '犯罪等级': 'Crime stat', '无犯罪记录': 'Clean record', '执法辖区': 'Jurisdiction', '停火区域': 'Armistice zone', '当前位置': 'Current location', '所在环境': 'Environment', '外界温度': 'External temperature', '环境辐射': 'Ambient radiation', '大气可呼吸': 'Breathable atmosphere', '大气不可呼吸 · 请佩戴头盔': 'Unbreathable · Wear a helmet', '呼吸环境未知': 'Breathability unknown', '追踪合同': 'Tracked contract', '发布方': 'Issuer', '发布方未知': 'Issuer unknown', '当前目标': 'Current objective', '到期时间': 'Expires at', '待命': 'Standby', '目标进度': 'Objective progress', '正在等待合同详情…': 'Waiting for contract details…', '游戏仅在新 revision 到达时发送详情。': 'The game sends details only when a new revision arrives.', '新版本的详情正在同步，当前显示上一版本内容。': 'New revision details are syncing; showing the previous revision.', '游戏事件时间线': 'Game event timeline', '尚未收到游戏事件': 'No game events received', '进入座位、重生或状态变化时，事件会出现在这里。': 'Seat changes, respawns and state changes will appear here.', '角色进入世界': 'Character entered world', '角色死亡': 'Character died', '进入座位 / 驾驶位': 'Entered seat / pilot seat', '离开座位': 'Left seat', '角色重生': 'Character respawned', '角色倒地失能': 'Character incapacitated', '未知事件': 'Unknown event', '徒步': 'On foot', '舱外活动 EVA': 'EVA', '就座': 'Seated', '飞行员 / 驾驶员': 'Pilot / Driver', '炮手': 'Gunner', '其他船员': 'Crew', '未选择模式': 'No mode', '飞行': 'Flight', '战斗': 'Combat', '炮塔': 'Turret', '导弹操作': 'Missile operations', '扫描': 'Scanning', '采矿': 'Mining', '量子导航': 'Quantum navigation', '加油': 'Refueling', '回收': 'Salvage',
  // Deck
  '分键控制台 · 控制面板': 'KEY DECK · CONTROL SURFACE', '自动跟随已开': 'Auto-follow ON', '自动跟随已关': 'Auto-follow OFF', '自动跟随已开启': 'Auto-follow ON', '自动跟随已关闭，可手动选择或绑定页面': 'Auto-follow OFF. Choose pages manually or bind them.', '编辑按键': 'Edit keys', '完成编辑': 'Finish editing', '恢复自动': 'Resume auto', '最近自动切换：': 'Last auto-switch: ', '正在跟随游戏遥测；玩家状态改变时自动打开对应控制布局。': 'Following game telemetry. The matching control layout opens automatically when player state changes.', '当前是手动选页的临时覆盖；玩家状态变化后会自动恢复跟随。': 'Manual page selection is a temporary override. Auto-follow resumes when player state changes.', '当前状态对应「': 'Current state maps to “', '」，可点「恢复自动」回到该页。': '”. Choose Resume auto to return.', '当前玩家状态没有绑定专用布局；保持现有页面并继续监听状态变化。': 'No layout is bound to this player state. Keeping the current page while watching for changes.', '自动跟随已关闭；点击页面标签可手动切换，或重新开启自动跟随。': 'Auto-follow is off. Select a tab manually or turn auto-follow back on.', '飞行驾驶': 'Pilot Flight', '量子航行': 'Quantum Navigation', '着陆与地面': 'Landing & Ground', '炮手作战': 'Gunner Combat', '采矿作业': 'Mining Operations', '回收作业': 'Salvage Operations', '扫描探测': 'Scanning & Detection', '徒步与舱外': 'On Foot & EVA', '交流与表情': 'Social & Emotes', '飞行驾驶 · SCM 飞行中': 'Pilot Flight · SCM', '导航与量子': 'NAV & Quantum', 'NAV 主模式或量子跃迁中': 'NAV master mode or quantum travel', '着陆与地面': 'Landing & Ground', '已着陆或起落架已展开': 'Landed or gear deployed', '炮手作战': 'Gunner Combat', '炮手、炮塔、导弹或战斗操作位': 'Gunner, turret, missile or combat station', '采矿作业': 'Mining Operations', '采矿操作员模式': 'Mining operator mode', '回收作业': 'Salvage Operations', '回收操作员模式': 'Salvage operator mode', '扫描探测': 'Scanning & Detection', '扫描操作员模式': 'Scanning operator mode', '徒步行动': 'On Foot', '角色在飞船外地面行动': 'Character on foot outside a ship', '舱外活动': 'EVA', '零重力 EVA': 'Zero-gravity EVA', '失能 / 等待重生': 'Incapacitated / Respawn', '生命归零或已死亡': 'Zero health or dead', '等待遥测': 'Waiting for telemetry', '尚未收到可判定的玩家或载具状态': 'No identifiable player or vehicle state yet',
  '自动跟随': 'Auto-follow', '自动条件': 'Auto conditions', '仅手动选择': 'Manual only', '键位已分配': 'keys assigned', '控制链路就绪': 'Control link ready', '遥测冻结 · 已锁定': 'Telemetry frozen · locked', '等待游戏遥测': 'Waiting for game telemetry', '编辑模式 · 点按键更换': 'Edit mode · Tap a key to change', '空键位': 'Empty key', '分配动作': 'Assign action', '键位': 'Key', '面板控制': 'Panel controls', '切换布局': 'Switch layout', '恢复自动跟随': 'Resume auto-follow', '自动跟随': 'Auto-follow', '上一页': 'Previous', '下一页': 'Next', '上一组按键': 'Previous page', '下一组按键': 'Next page', '游戏当前白名单未开放此功能': 'Not available in the game allowlist', '等待游戏动作白名单': 'Waiting for action allowlist', '游戏当前白名单未开放此动作': 'Action not available in the game allowlist', '遥测数据已冻结': 'Telemetry is frozen', '等待进入游戏世界': 'Waiting to enter the game world', '尚未连接游戏遥测': 'Game telemetry is disconnected', '当前状态不允许切换': 'Current state does not allow toggling', '单键开关': 'Single-key switch', '单键循环': 'Single-key cycle', '瞬时按键': 'Momentary key', '可触发': 'Available', '白名单外': 'Not in allowlist', '清空此键': 'Clear key', '关闭编辑器': 'Close editor', '正在编辑 · 键位': 'Editing · Key', '第': 'Row', '行 · 第': ' · Column', '列': 'Col', '当前：': 'Current: ', '选择新动作后立即保存到此键位。': 'Choose a new function to save it to this key.', '开/关/切换变体已合并为一个功能键，选择后立即保存。': 'On/off/toggle variants are merged into one function key. Selection saves immediately.', '搜索中文功能名或动作 ID…': 'Search functions or action IDs…', '单键功能 · 123': 'Single-key functions · 123', '单键功能 · 122': 'Single-key functions · 122', '单键功能 · 121': 'Single-key functions · 121', '没有匹配的面板控制键': 'No matching panel controls', '动作库中没有匹配': 'No functions match', '清空此键': 'Clear key', '关闭编辑器': 'Close editor', '正在编辑 · 键位 1': 'Editing · Key 1', '页面名称与自动切入条件': 'Page name & auto-open conditions', '内置布局设置': 'Built-in layout settings', '自定义布局设置': 'Custom layout settings', '页面名称': 'Page name', '自动跟随玩家状态': 'Auto-follow player state', '每个状态同时只能绑定一个页面；勾选会自动转移到本页': 'Each state can bind to one page. Checking moves it to this page.', '页面顺序': 'Page order', '前移': 'Move earlier', '后移': 'Move later', '完成设置': 'Done', '内置页面': 'Built-in page', '自定义页面': 'Custom page', '自定义': 'Custom', '新建页面': 'New page', '本页设置': 'Page settings', '修改按键': 'Change key', '恢复全部默认布局': 'Reset all layouts', '再次点击确认恢复全部默认': 'Click again to reset everything', '编辑模式：点按键打开动作库；页面标签可直接重命名、设置自动切入条件和顺序。更改会立即保存到本设备。': 'Edit mode: tap a key to open the function library. Select a page tab to edit its settings. Changes save on this device immediately.', '控制面板布局可离线编辑；连接游戏并进入宇宙后，按键会按实时状态、白名单和镜像状态点亮。': 'Layouts can be edited offline. After connecting in-game, keys light up from live state, allowlist and mirrored status.', '游戏未开放可触发动作；可在编辑模式先准备自定义布局，并在游戏设置中开启 Game Telemetry Actions。': 'The game exposes no triggerable actions. Prepare layouts in edit mode and enable Game Telemetry Actions in game.', '每个功能只占一个单键：可开/关的功能整键拨动并显示实时状态；瞬时功能保持单次点按；危险动作需持续按住 1.5 秒。青绿亮键为已开启，虚线键为当前不可发送。': 'One function per key: switchable functions toggle and show live state; momentary functions fire once; hold dangerous actions for 1.5s. Teal means ON; dashed keys cannot fire right now.',
  // Settings
  '游戏遥测连接': 'Game telemetry connection', '当前状态': 'Current status', '上游地址': 'Upstream address', '上游范围': 'Upstream scope', '仅电脑本机回环（127.0.0.1）': 'Local loopback only (127.0.0.1)', '遥测数据质量': 'Telemetry quality', '持续收到新内容': 'Fresh content arriving', '已冻结': 'Frozen', '遥测回调率': 'Telemetry callback rate', '最近收帧': 'Last frame received', '游戏会话': 'Game session', '重新连接 / 更换口令': 'Reconnect / change passphrase', '断开游戏遥测': 'Disconnect game telemetry', 'iPad 访问地址': 'iPad address', '同一 Wi-Fi': 'Same Wi-Fi', '电脑本机地址': 'Local PC address', '未发现私有局域网 IPv4 地址。请确认电脑已连接 Wi-Fi 或以太网，然后重启控制中心；仍可先在电脑上使用本机地址。': 'No private LAN IPv4 address was found. Connect this PC to Wi-Fi or Ethernet and restart the control center; the local address still works on this PC.', '在 iPad Safari 直接打开上方局域网地址即可，无需访问码。首次启动若 Windows 防火墙询问，请只允许「专用网络」。': 'Open the LAN address above directly in iPad Safari. No access code is required. If Windows Firewall asks on first launch, allow Private networks only.', '版本与安全': 'Version & security', '控制中心': 'Control center', '遥测 SDK': 'Telemetry SDK', '界面语言': 'Interface language', '后台运行': 'Background mode', '游戏口令只随连接请求发送到这台电脑上的控制中心进程并保存在内存中；不会写入磁盘、日志或遥测快照，也不会被回传给浏览器。浏览器不会把口令存入 localStorage 或 sessionStorage。': 'The game passphrase is sent only to the local control-center process and kept in memory. It is not written to disk, logs or telemetry snapshots and is never returned to the browser or stored in localStorage/sessionStorage.', '已启用局域网直连：同一网络内能访问此端口的设备都可查看遥测并操作允许的动作，请只在可信的家庭或专用局域网使用。网页使用未加密的 HTTP，游戏口令在 Wi-Fi 上并非加密传输，不要将端口暴露到互联网。': 'Direct LAN access is enabled: any device that can reach this port may view telemetry and trigger allowed actions. Use only a trusted home or private network. HTTP is unencrypted and the game passphrase is not encrypted on Wi-Fi; never expose this port to the internet.', '刷新设置': 'Refresh settings', '设置已刷新': 'Settings refreshed',
  // API / toasts
  '后台已自动启动': 'Service started automatically', '后台服务已启动': 'Background service started', '已复制访问网址': 'URL copied', '已停止': 'Stopped', '请只在可信的局域网使用': 'Use only on a trusted LAN',
  // Dynamic statuses
  '开关：': 'Switch: ', '点按循环切换': 'Tap to cycle', '按住 1.5 秒确认': 'Hold 1.5s to confirm', '已确认 · 松开手指执行': 'Confirmed · Release to execute', '按住确认': 'Hold to confirm', '秒': 's', '上游地址': 'Upstream address', '后台运行中': 'Service running', '后端进程': 'Backend process', 'SDK 版本': 'SDK version', '网页接口': 'Web API'
};

Object.assign(EN, {
  '控制中心已在电脑上运行，接下来把它接入本机游戏的遥测服务。': 'The control center is running on this PC. Connect it to the local game telemetry service.',
  '等待接入舰载遥测': 'Waiting for ship telemetry',
  '在电脑上启动游戏并开启 Game Telemetry，然后在连接页输入口令。': 'Start the game on this PC, enable Game Telemetry, then enter the passphrase on the connection page.',
  '无政府': 'Anarchy', '游戏遥测口令': 'Game telemetry passphrase', '切换为中文': 'Switch to Chinese', '切换界面语言': 'Switch interface language',
  '飞船系统': 'Ship systems', '当前没有可控制的载具': 'No controllable vehicle', '进入飞船驾驶位后，飞控、能源、护盾、武器与量子状态会显示在这里。': 'Take a pilot seat to see flight controls, power, shields, weapons and quantum status here.',
  '徒步行动 · 角色在飞船外地面行动': 'On Foot · Character is outside a ship', '载具遥测': 'Vehicle telemetry', '未知飞船': 'Unknown ship',
  '简体中文': 'English', 'npm run bg · 关闭终端不影响服务': 'npm run bg · The service keeps running after the terminal closes',
  '在游戏内接受并追踪合同后，这里会显示目标与时限。': 'Accept and track a contract in game to see objectives and expiry here.',
  '根据玩家状态自动切换控制页面': 'Automatically switch control pages from player state', '控制布局页面': 'Control layout pages', '手动布局': 'Manual layout',
  '自动切入：飞行驾驶': 'Auto-opens: Pilot Flight', '自动切入：导航与量子': 'Auto-opens: NAV & Quantum', '自动切入：NAV与量子': 'Auto-opens: NAV & Quantum', '自动切入：着陆与地面': 'Auto-opens: Landing & Ground', '自动切入：炮手作战': 'Auto-opens: Gunner Combat', '自动切入：采矿作业': 'Auto-opens: Mining Operations', '自动切入：回收作业': 'Auto-opens: Salvage Operations', '自动切入：扫描探测': 'Auto-opens: Scanning & Detection', '自动切入：徒步行动、舱外活动': 'Auto-opens: On Foot, EVA', '自动切入：失能 / 等待重生': 'Auto-opens: Incapacitated / Respawn',
  '健康': 'Health', '失能 / 等待重生': 'Incapacitated / Respawn', '零重力 EVA': 'Zero-gravity EVA', '角色在飞船外地面行动': 'Character outside a ship on foot', '已着陆或起落架已展开': 'Landed or landing gear deployed', 'NAV 主模式或量子跃迁中': 'NAV master mode or quantum travel', '炮手、炮塔、导弹或战斗操作位': 'Gunner, turret, missile or combat station', '采矿操作员模式': 'Mining operator mode', '回收操作员模式': 'Salvage operator mode', '扫描操作员模式': 'Scanning operator mode',
  '主模式 SCM': 'Master mode SCM', '原始速度': 'Raw speed', '飞行驾驶': 'Pilot Flight', '量子航行': 'Quantum Navigation', '着陆与地面': 'Landing & Ground', '炮手作战': 'Gunner Combat', '采矿作业': 'Mining Operations', '回收作业': 'Salvage Operations', '扫描探测': 'Scanning & Detection', '徒步与舱外': 'On Foot & EVA', '交流与表情': 'Social & Emotes',
  '导航与量子': 'NAV & Quantum', '炮手、炮塔、导弹或战斗操作位': 'Gunner, turret, missile or combat station', '失能 / 等待重生': 'Incapacitated / Respawn',
  '徒步行动': 'On Foot', '舱外活动': 'EVA', '徒步': 'On foot', '司法辖区：': 'Jurisdiction: '
});

// Longest phrases are applied first for untranslated compound sentences.
const PHRASES = [
  ['正在启动后台服务并获取访问网址…','Starting the background service and discovering URLs…'],['正在停止后台服务…','Stopping the background service…'],['后台服务已重新启动，访问网址已刷新。','Background service restarted and URLs refreshed.'],['后台服务已启动，现在可以在 iPad 上打开上方网址。','Background service started. Open the URL above on your iPad.'],['后台服务已自动启动，现在可以在 iPad 上打开上方网址。','Background service started automatically. Open the URL above on your iPad.'],['后台服务已停止。可随时再次点击「启动服务」。','Background service stopped. You can start it again at any time.'],['未找到 node.exe','node.exe not found'],['请确认游戏正在运行并开启 Game Telemetry','Make sure the game is running with Game Telemetry enabled'],['已复制访问网址','URL copied'],['已复制访问码','Access code copied'],['自动跟随已开启','Auto-follow ON'],['自动跟随已关闭','Auto-follow OFF'],['动作白名单已刷新','Action allowlist refreshed'],['键位已清空','Key cleared'],['已保存新动作','New action saved'],['已恢复默认','Restored to defaults'],['已删除自定义页面','Custom page deleted'],['已创建','Created '],['已恢复自动跟随','Auto-follow resumed'],['已自动切换到','Automatically switched to'],['后台操作失败','Background operation failed'],['控制中心内部出现错误','Internal control-center error'],['无法联系控制中心','Cannot reach the control center'],['请检查电脑上的后台服务与局域网连接。','Check the background service and LAN connection on your PC.'],['请输入游戏内的遥测口令','Enter the game telemetry passphrase'],['地址格式无效','Invalid address format'],['请求失败','Request failed'],['未知错误','Unknown error'],['后台服务当前未运行','Background service is not running'],['后台服务在独立隐藏进程中运行，关闭本面板不会停止它。','The service runs in a separate hidden process. Closing this panel does not stop it.'],['正在后台启动星桥控制中心…','Starting Web of Star Controller in the background…'],['访问码','Access code'],['本次运行有效','valid for this session'],['未发现可用局域网','No usable LAN address found'],['请检查电脑网络','Check the PC network'],['运行时间','Uptime'],['日志','Logs'],['游戏上游','Game upstream'],['仅本机回环','local loopback only'],['口令只在主机内存中','passphrase stays in host memory only'],['非官方社区项目','Unofficial community project'],['电脑打开','Open on PC'],['iPad 打开','Open on iPad'],['后台服务状态','Background service status'],['每 2 秒自动检查','Auto-check every 2 seconds'],['运行状态','State'],['已停止','Stopped'],['运行中','Running'],['后台进程 PID','Service PID'],['本次运行时间','Uptime'],['服务端口','Port'],['刚刚启动','Just started'],['天','d'],['小时','h'],['分钟','min'],['小时','h'],['秒','s'],['原始速度','Raw speed'],['当前','Current'],['峰值','Peak'],['已接收','Received'],['帧','frames'],['最近收帧','Last frame'],['持续收到新内容','Fresh content arriving'],['已冻结','Frozen'],['游戏世界','In game'],['主菜单','Main menu'],['载入中','Loading'],['导航','NAV'],['隐身','Stealth'],['宇宙飞船','Spaceship'],['地面载具','Ground vehicle'],['悬浮载具','Gravlev'],['船只','Boat'],['未知','Unknown'],['已开启','ON'],['已关闭','OFF'],['开启','ON'],['关闭','OFF'],['已启用','Enabled'],['已停用','Disabled'],['点按发送','Tap to send'],['点按 / 长按','Tap / hold'],['点按切换开 / 关','Tap to toggle'],['开关：','Switch: '],['当前：','Current: '],['开关','Switch'],['状态','State'],['动作','Action'],['功能','Function'],['键位','Key'],['页面','Page'],['按钮','Button'],['左','Left'],['右','Right'],['前','Front'],['后','Rear'],['上','Up'],['下','Down'],['关闭','OFF'],['开启','ON'],['个',''],['项','items'],['匹配','Match'],['已展开','Deployed'],['已收起','Retracted'],['已供电','Powered'],['已断电','Unpowered'],['已上锁','Locked'],['未上锁','Unlocked'],['已打开','Open'],['已关闭','Closed'],['已耦合','Coupled'],['已解耦','Decoupled'],['过渡','Transitioning'],['不可用','Unavailable'],['未安装','Not installed'],['不适用','N/A'],['已锁定','Locked'],['自由','Free'],['已超时','Timed out'],['等待','Waiting'],['同步中','Syncing'],['更新中','Updating'],['未报告','Not reported'],['无数据','No data'],['默认','Default'],['本机','Local'],['手动','Manual'],['自动','Auto'],['请稍候','Please wait'],['请稍后重试','Try again later'],['无法','Cannot'],['失败','Failed'],['成功','Success'],['已复制','Copied'],['请输入','Enter '],['未找到','Not found'],['缺少','Missing'],['不支持','Unsupported'],['危险','Danger'],['按住确认','Hold to confirm'],['触摸','Touch'],['保存','Save'],['已保存','Saved'],['未保存','Unsaved'],['复位','Reset'],['重置','Reset']
].sort((a,b)=>b[0].length-a[0].length);

// Keep only phrases that are safe inside larger sentences. Single-character word replacements corrupt Chinese grammar.
PHRASES.splice(0, PHRASES.length, ...[
  ['请确认游戏正在运行并开启 Game Telemetry；控制中心会自动重试。','Make sure the game is running and Game Telemetry is enabled; the control center will retry automatically.'],
  ['无法联系控制中心，请检查电脑上的后台服务与局域网连接。','Cannot reach the control center. Check the background service and LAN connection.'],
  ['后台服务已启动，现在可以在 iPad 上打开上方网址。','Background service started. Open the URL above on your iPad.'],
  ['后台服务已停止。可随时再次点击「启动服务」。','Background service stopped. You can start it again at any time.'],
  ['正在启动后台服务并获取访问网址…','Starting the background service and discovering URLs…'],
  ['后台服务在独立隐藏进程中运行，关闭本面板不会停止它。','The service runs in a separate hidden process. Closing this panel does not stop it.'],
  ['开/关/切换变体已合并为一个功能键，选择后立即保存。','On/off/toggle variants are merged into one function key. Selection saves immediately.'],
  ['每个功能只占一个键：有镜像状态的按键直接显示开/关；瞬时动作保留单次点按；危险动作仍需按住确认。发送始终受实时白名单限制。','One function per key: mirrored actions show ON/OFF, momentary actions fire once, and dangerous actions still require a hold. Sending is always restricted by the live allowlist.'],
  ['单键循环切换','single-key cycle'],['单键循环','single-key cycle'],['单键开关','single-key switch'],['瞬时按键','momentary key'],
  ['点击更换键位','tap to change'],['需要持续按住确认','hold to confirm'],
  ['原始速度','Raw speed'],['持续收到新内容','Fresh content arriving'],['已冻结','Frozen'],
  ['游戏世界','In game'],['主菜单','Main menu'],['载入中','Loading'],
  ['当前：','Current: '],['开关：','Switch: '],['自动切入：','Auto-opens: '],
  ['小时','h'],['分钟','min'],['已复制','Copied'],['已停止','Stopped'],['运行中','Running'],['刚刚启动','Just started'],
  ['非官方社区项目','Unofficial community project'],
  ['表情动作','Emotes'],['玩家行动','Player actions'],['飞行操控','Flight controls'],['能源与防御','Power & defense'],['舰体机构','Ship systems'],['乘员座位','Seats'],['行动模式','Operator modes'],['其他动作','Other actions'],
  ['长按 ','held '],['气压 ','Pressure ']
].sort((a,b)=>b[0].length-a[0].length));

const textOriginal = new WeakMap();
const attrOriginal = new WeakMap();
let applying = false;
let observer = null;

function translateCore(core) {
  if (!core) return core;
  if (EN[core] !== undefined) return EN[core];
  let out = core;
  for (const [zh, en] of PHRASES) if (out.includes(zh)) out = out.split(zh).join(en);
  // Common numeric/template patterns.
  out = out.replace(/^开关：(.*)$/,'Switch: $1')
    .replace(/当前：/g,'Current: ').replace(/正在编辑 · 键位 /g,'Editing · Key ')
    .replace(/第 (\d+) 行 · 第 (\d+) 列/g,'Row $1 · Column $2')
    .replace(/(\d+) \/ (\d+) 个动作/g,'$1 / $2 functions')
    .replace(/匹配 (\d+) \/ (\d+)/g,'$1 / $2 matches')
    .replace(/(\d+) 个允许动作/g,'$1 available actions')
    .replace(/已接收 ([\d,]+) 帧/g,'Received $1 frames')
    .replace(/共 (\d+) 条/g,'$1 total')
    .replace(/最近 (\d+) 条/g,'Latest $1')
    .replace(/当前 (\d+)% · (\d+) 个采样/g,'Current $1% · $2 samples')
    .replace(/(\d+) 面护盾/g,'$1 shield faces')
    .replace(/^(\d+) 项$/,'$1 items')
    .replace(/^最近自动切换：(.+) → (.+)$/,(_,a,b)=>`Last auto-switch: ${translateCore(a)} → ${translateCore(b)}`)
    .replace(/^(\d+) \/ (\d+) 键位已分配 · 自动条件 (.+)$/,(_,a,b,c)=>`${a} / ${b} keys assigned · Auto: ${c.split(' / ').map((x)=>EN[x]||translateCore(x)).join(' / ')}`)
    .replace(/^生命体征 · (.+)$/,'Vitals · $1')
    .replace(/^气压 ([\d.]+) atm$/,'Pressure $1 atm')
    .replace(/司法辖区：无政府/g,'Jurisdiction: Anarchy').replace(/司法辖区：/g,'Jurisdiction: ');
  return out;
}

export function translateText(raw) {
  if (typeof raw !== 'string' || current !== 'en') return raw;
  const m = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!m || !m[2] || !/[\u3400-\u9fff]/.test(m[2])) return raw;
  return m[1] + translateCore(m[2]) + m[3];
}

export function getLanguage() { return current; }
export function isEnglish() { return current === 'en'; }

function translateTextNode(node) {
  if (!node || !node.parentNode) return;
  const parent = node.parentNode;
  if (parent.nodeType === 1 && /^(SCRIPT|STYLE|NOSCRIPT)$/i.test(parent.tagName)) return;
  const value = node.nodeValue;
  if (!/[\u3400-\u9fff]/.test(value)) return;
  if (!textOriginal.has(node)) textOriginal.set(node, value);
  const next = translateText(textOriginal.get(node));
  if (next !== value) node.nodeValue = next;
}

const ATTRS = ['placeholder','title','aria-label'];
function translateAttributes(el) {
  if (!el || el.nodeType !== 1) return;
  let map = attrOriginal.get(el);
  for (const name of ATTRS) {
    const value = el.getAttribute(name);
    if (value === null || !/[\u3400-\u9fff]/.test(value)) continue;
    if (!map) { map = {}; attrOriginal.set(el, map); }
    if (!(name in map)) map[name] = value;
    const next = translateText(map[name]);
    if (next !== value) el.setAttribute(name, next);
  }
}

export function localizeDom(root = document.body) {
  if (current !== 'en' || !root) return;
  applying = true;
  try {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) translateTextNode(node);
    if (root.nodeType === 1) translateAttributes(root);
    if (root.querySelectorAll) root.querySelectorAll('[placeholder],[title],[aria-label]').forEach(translateAttributes);
  } finally { applying = false; }
}

function restoreDom(root = document.body) {
  if (!root) return;
  applying = true;
  try {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) if (textOriginal.has(node)) node.nodeValue = textOriginal.get(node);
    if (root.nodeType === 1) restoreAttrs(root);
    if (root.querySelectorAll) root.querySelectorAll('*').forEach(restoreAttrs);
  } finally { applying = false; }
}
function restoreAttrs(el) { const map = attrOriginal.get(el); if (!map) return; for (const [name, value] of Object.entries(map)) el.setAttribute(name, value); }

function startObserver() {
  if (observer || !document.body) return;
  observer = new MutationObserver((records) => {
    if (applying || current !== 'en') return;
    applying = true;
    try {
      for (const record of records) {
        if (record.type === 'characterData') translateTextNode(record.target);
        else if (record.type === 'childList') for (const node of record.addedNodes) {
          if (node.nodeType === 3) translateTextNode(node);
          else if (node.nodeType === 1) localizeDom(node);
        }
      }
    } finally { applying = false; }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
}

export function initI18n() {
  document.documentElement.lang = current === 'en' ? 'en' : 'zh-CN';
  startObserver();
  if (current === 'en') {
    localizeDom(document.body);
    window.setTimeout(() => localizeDom(document.body), 0);
  }
  return current;
}

export function setLanguage(lang) {
  const next = lang === 'en' ? 'en' : 'zh';
  if (next === current) return current;
  current = next;
  try { localStorage.setItem(LANG_KEY, current); } catch { /* ignore */ }
  document.documentElement.lang = current === 'en' ? 'en' : 'zh-CN';
  if (current === 'en') localizeDom(document.body); else restoreDom(document.body);
  window.dispatchEvent(new CustomEvent('languagechange', { detail: { language: current } }));
  return current;
}

export function translateError(code) { return translateText(code); }
