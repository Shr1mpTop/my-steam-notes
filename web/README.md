# STEAM·SKETCH — 唯一前端

> 🖐️ 本手册归属：《手册总目录》（`E:\github\手册总目录.md`，相对路径 `../../../手册总目录.md`）∨ 总手册：《运维手册》（`E:\github\运维手册.md`）。*改动本手册后必须同步更新《手册总目录》对应条目。*

`web/` 只有一个前端：**STEAM·SKETCH**——线稿风格 Steam 数据浏览页（2026-12-05 起从零构建，`steam.zhili-he.top` 直出根路径）。

## 结构

```
web/
├── index.html            # 唯一入口（STEAM·SKETCH）
├── vite.config.ts        # 单入口 input.sketch = index.html；/api 代理到手机
├── src/
│   ├── sketch-main.tsx   # 挂载 SketchApp
│   ├── types.ts          # DashboardData 等共享类型
│   └── sketch/
│       ├── App.tsx       # 9 个 Band + 档案钻取 + TXT 开关
│       ├── api.ts        # usePoll 轮询引擎（自旧 app/api.ts 迁入）
│       ├── stage.ts      # three.js：网格纸平面 + 绳管 + 阴影 + 尘埃 + 滚动视差
│       ├── frames.tsx    # rough.js 手绘线框 + 回形针
│       ├── confetti.ts   # 墨水纸屑（wire 新事件触发）
│       ├── txt.ts        # TEXT MODE 磷光 CRT 开关（T 键 / ?txt=1）
│       ├── sketchy.ts    # 纯函数：四分位密度字符 / 块状迷你图 / 墨条
│       ├── theme.css     # 线稿主题 + CRT 覆盖
│       └── ascii-brand.txt  # FIGlet Isometric1 "STEAM DECK"
├── public/fonts/         # Patrick Hand / Caveat 自托管 woff2
└── scripts/
    ├── ascii-brand.mjs   # FIGlet 渲染器（Isometric1.flf）
    └── install-round2.sh # 手机端部署脚本（见下）
```

## 构建与部署

```powershell
# 双面构建（单入口两份 base）
npx vite build --base=/ --outDir dist-phone --emptyOutDir
npx vite build --base=/app/ --outDir dist-app --emptyOutDir
# 打包 → 推手机 → proot 内安装
tar -czf $env:TEMP\steam-app-dist.tgz -C web dist-phone
tar -czf $env:TEMP\steam-showcase.tgz -C web dist-app
python C:\Users\Gigg1ty\mi-ai\mssh.py --put $env:TEMP\steam-app-dist.tgz /data/data/com.termux/files/usr/tmp/steam-app-dist.tgz
python C:\Users\Gigg1ty\mi-ai\mssh.py --put $env:TEMP\steam-showcase.tgz /data/data/com.termux/files/usr/tmp/steam-showcase.tgz
python C:\Users\Gigg1ty\mi-ai\mssh.py "proot-distro login debian --shared-tmp -- bash /tmp/install-round2.sh"
```

`scripts/install-round2.sh`（**入库版本化**，手机 /tmp 会被清理，丢了就从仓库重推）：
- `/`（www-app 根）← `dist-phone/`（保留 `data/`——dashboard.json 静态副本）
- `/app/`（www-app/app）← `dist-app/`
- 重启 steam-api / steam-collector

## 数据供给 / 后端

采集链见 `phone/steam-collector/README.md`；API 一览见《运维手册》§13.121/§13.122。
