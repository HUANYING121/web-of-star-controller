# 游戏动作图标

本目录的 SVG 来自 StarDeck 1.0.1 随附的 `tools/sc-icons/`，版权归 Cloud Imperium Games 所有，适用本目录原样保留的 [LICENSE.md](LICENSE.md)，不属于 Web of Star Controller 代码或 SDK 的开发者许可。图标仅用于 Web of Star Controller 这个 Star Citizen 互操作软件的动作显示与配置，不单独作为素材包分发，也不表示 CIG 认可或支持本项目。

映射见 [manifest.js](manifest.js)。StarDeck 的 `assets.toml` 直接声明了 153 个动作的官方图标（133 个唯一 SVG），全部原样复制并保留原分类路径。其余 40 个在源表中只有生成回退图的变体复用同系列图标：

- 高级 HUD、IFCS 操控面／核心／重力补偿／速度限制／稳定性／风力补偿、武器错位、准星与夜视等 on/off/set 变体继承对应 `*_toggle`。
- 主模式循环复用 SCM 图标；变形收回复用变形展开图标；黏性／普通油门复用巡航油门图标。
- 回收聚焦全部／破碎／分解复用回收模式图标；聚焦左／右复用对应的回收增幅图标；当前增幅复用左增幅图标。

唯一样式适配：`2-player/v_starmap__MobiGlas-App-Icon-Starmap.svg` 删除了指向缺失外部 `901EDD5A.png` 的 `<image>` 节点，保留原始官方向量路径，使其可独立作为单色 CSS mask。

请保留本说明与 `LICENSE.md`；不要将这些文件单独抽出作为素材包、用于非 Star Citizen 产品、暗示官方背书或放入付费功能。
