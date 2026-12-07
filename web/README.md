# STEAM·SKETCH — 手绘线稿 Steam 数据桌

完全从零重构的前端（2026-12 起，取代旧 deck 框架）。单入口、零框架依赖
（React 19 + three.js + rough.js），一个心智模型：**一张巨大的手绘书桌，
所有数据以"钉在麻绳上的便签"呈现**。

## 入口与结构

```
web/index.html          唯一入口（STEAM·SKETCH；旧 deck 入口已删）
web/src/sketch-main.tsx React 挂载 + PWA SW 注册（仅生产）
web/src/sketch/
  App.tsx               11 个 band（01 TODAY … 09 COMMON GROUND）+
                        Masthead/DeskChars/TxtToggle/BandRail/TipLayer/
                        FriendDossier（点击任意名字弹出友谊档案）
  api.ts                usePoll 轮询引擎（localStorage 快照离线回放 +
                        双主机回退）
  theme.css             全部视觉：纸质/手写主题 + html.txt-mode 磷光翻转
  stage.ts              three.js 前景 3D 舞台（见下）
  pen.tsx               圆珠笔原语（Poly/Hatch/Curve，手抖 + 排线）
  portraits.tsx         手绘矢量人物肖像（Valkyrie/Octane/Geralt）
  confetti.ts           墨水纸屑（fixed 画布，勿改回 absolute——会把
                        scrollHeight 撑出一屏空白）
  txt.ts / tip.ts       磷光模式开关（含开关机转场）/ 墨水悬浮提示
  sketchy.ts            纯函数：四分位、hoursFmt、dispName（身份降级链）
  chars/                页缘居民（bp/*.svg 手绘描线 + 铅笔 PNG）
  chars/bp/             全 roster 的手绘 SVG（唯一线上使用的版本）
```

## 3D 前景舞台（stage.ts）

- **一根绳**：Z 字蛇形从桌顶贯穿到底——横行走便签上方 16px 空隙带
  （垂坠 ≤10px），竖降走便签外侧边缘（绝不入卡片）。
- **3D 回形针**：管线几何（双 U 金属丝），钩住绳、腿穿纸；每便签一只，
  `data-rot` 跟随便签旋转。
- **钉子**：Z 拐点处一颗（圆柱+头盘），绳绕钉转向。
- **投影**：平行光沿镜头轴入射（key ≈ (-60,-80,520)）→ ShadowMaterial
  捕影板呈现贴身阴影。**灯光位置改动需实测投影落点**（曾因灯光过陡
  出现 800px 外的"影子鬼绳"）。
- **滚动 = 镜头**：绳组 `position.y = scrollY`（世界单位 = CSS px，
  正交相机 1:1 映射视口）；路径只按内容高度（`#root.offsetHeight`，
  **不是** scrollHeight——超高窗口下它是"内容+视口"）。
- **加载**：stage chunk 懒加载（requestIdleCallback 时 import）——
  初始 JS 810KB→270KB。App 经 `sketch-txt` CustomEvent 与 stage 解耦。
- 渲染循环 try/catch 保活（同步异常不再冻结最后一帧）。

## 主题

- 亮色：纸（CSS 网格纸）+ 墨（#33322e 系）+ 亚麻绳。
- CRT：`html.txt-mode` token 全翻转为磷光（封面灰度→单色磷光、辉光
  bloom、开关机转场动画、扫描线）。居民层与 confetti 在 CRT 隐藏。
- 断点：1100（居民隐藏）/ 900 / 700 / 480。移动端行网格用 `:has()`
  按行内元素形状选列模板（4 列自动填充会把非 4 元素行挤歪——坑）。

## 构建与部署

```
npx tsc -b && npx eslint src/sketch          # 全量筛查
npx vite build --base=/ --outDir dist-phone --emptyOutDir
npx vite build --base=/app/ --outDir dist-app --emptyOutDir
tar -czf … dist-phone && python C:\Users\Gigg1ty\mi-ai\mssh.py --put …
mssh "proot-distro login debian --shared-tmp -- bash /tmp/install-round2.sh"
```

- `cssMinify: false`（vite.config）：lightningcss 会把
  `@media (max-width:X)` 重写成范围语法，旧移动浏览器静默忽略——关闭。
- preview 验证需 `--base=/`（vite.config 的 base 是 /my-steam-notes/）。

## 已知坑（血泪）

- **Edge headless CLI 最小视口 ~492px**：`--window-size=390` 实际按 492
  渲染再裁切——移动端验收必须 CDP 仿真（web/cdp-probe.mjs /
  cdp-deep.mjs 可复用）。
- **虚拟时间 + SW/动画**：截图必须带 `--force-prefers-reduced-motion`，
  否则入场动画/渐显竞态会产生假截断。
- **nginx 静态缓存**：assets 指纹长缓存 + html/sw no-store（版本化 conf
  在 web/scripts/nginx-steam-app.conf）。
- **proot 服务栈**：夜崩后从 Termux 层 setsid 锚定 supervisord（见
  m11p-server skill）。

## 数据面

后端 = 手机 `phone/steam-collector/api_server.py`（纯 stdlib 只读
SQLite :8083，全端点见文件头注释）。前端 usePoll 全部走它；身份降级
链、名字解析（owned_games→game_details→game_news_updates→App NNN）
都在后端完成，前端只做 dispName 兜底。
