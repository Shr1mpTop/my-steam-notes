# STEAM·DECK × Codrops Creative Hub — 创意路标

> 目标（用户指令）：前端风格 90% 仿照 Codrops Hub 创意案例 + TAAG Isometric1 ASCII 字 + text-image 字符画。
> 本文件是选题池：131 个案例（hub-crawl 2026-12-05 抓取，全部 6 页）按"可落到零依赖数据看板"分批。
> 每轮实现一批，完成即勾。**红线**：不引第三方运行时依赖；动画只动 transform/opacity（例外需注明）；不破坏数据语义。

## Batch A — 已上线 ✅
- [x] ★ **TEXT MODE 全站磷光终端**（topbar TXT / T 键 / ?txt=1：token 整体翻转绿磷 CRT + 扫描线 + 矩阵密度字符 + 热力自动 ASCII）
- [x] ★ **Broadcast Band 版式**（七专题 Band + 竖排轨道 + 滚动揭示 + 位置信标，98969b0）
- [x] 极光永续漂移背景（自研，Codrops ambient 同族）
- [x] 面板/KPI 鼠标追光（合成器 .spot 层，参考 066"跟随"思想）
- [x] 数值变化绽放 val-bloom（参考 079 滚动绘制的数据反馈思想）
- [x] 矩阵 mx-breath 扫光带（参考 121 呼吸图案，单动画实现）
- [x] **Isometric1 ASCII 品牌块字**（TAAG 同源字体，scripts/ascii-brand.mjs 构建期生成）+ ghost/ink 光标显影 + 滚动视差
- [x] **Live ticker 跑马灯**（参考 057 Unwoven marquee）
- [x] **胶片噪点 grain**（SVG feTurbulence，Codrops 标配质感）
- [x] **text-image 式好友字符画肖像**（FriendSheet + FRONT PAGE SELF·AS TEXT）
- [x] **Boot 序列开场**（session-once terminal intro）
- [x] **重力鼠标尾迹**（081）+ **自定义光标 dot/ring**（052/124 家族）+ **纸屑雨**（046，开播事件驱动）

## Batch B — 排版/微交互（纯 CSS/JS）
- [x] ★ Boot sequence 开场（自研，session-once）
- [ ] 024 Text Character Animations → 面板标题逐字符 stagger 入场
- [ ] 030 PRO Threads → hero 数字的"光线线条"描边 hover 态
- [ ] 095 Inflated Text / 099 Infinite Spiral → WHO-PLAYS-WHEN hero 的字符呼吸/螺旋
- [ ] 102 Dual Wave Text → ticker 文字双波浪
- [ ] 098 Clair Obscur Gommage → 折叠面板"擦除显形"展开动画
- [ ] 088 Lenticular Lens → 好友行 hover 光栅变图（头像 ↔ ASCII）
- [ ] 100 Grid Layout Transitions → 折叠/展开面板时的 FLIP 重排动画（手写 FLIP，不引 GSAP）
- [ ] 119 Curved Corner Scrollbars → 曲角自定义滚动条
- [ ] 121 Breathing Patterns → 空闲时矩阵格群的呼吸生成图案（极低频）

## Batch C — Canvas 2D（无 WebGL）
- [ ] 005 Retro Loops + 116 Dithering → FriendHeat 图的抖动 ASCII 化视图切换
- [x] 103 Dither / ASCII Effect Pro → **FriendHeat ascii 密度字符视图**（grid⇄ascii 切换，3484740）
- [x] 091 Canvas Grid Mouse Effect → **masthead ghost/ink mask 显影**（降级版，cursor-reveal）
- [x] 081 Gravity Mouse Trail → **重力鼠标尾迹 canvas**（8e1fd5c）
- [x] 052/124 家族 → **自定义光标 dot+lagging ring**（fine-pointer only，交互物上放大）
- [ ] 046 Paper Drops → 达成纪录时的纸屑雨（全站彩蛋）
- [x] ★ Boot sequence 开场（自研，session-once）

## Batch D — 需要 WebGL（仅当值得且可手写 shader 时）
- [ ] 059 Datamosh → 日期切换时的故障转场
- [ ] 065 Hatch & Outline → 图表素描化切换
- [ ] 058 ASCII Logo 的 3D→ASCII 思路 → Library 封面 ASCII 化（canvas 已就绪，可直接做，挪 B）
- [ ] 114 Singularity → collector 卡的黑洞呼吸（装饰性，最后做）

## 全量案例池（131）
<!-- hub-crawl 输出，供后续轮次选题；格式：编号 标题 | 标签 | 技法 -->
001 Ink Shader | procedural,threejs,tsl,webgpu | 墨水扩散 shader
002 Erosion | procedural,simulation,threejs,tsl,webgpu | 地形侵蚀模拟
003 Echo | reflection,webgpu | 镜面反射回声
004 Erosion | raymarching,simulation,webgpu | raymarch 侵蚀
005 Retro Loops | canvas,dithering,retro | 复古抖动循环环
006 Glass Material | glass,refraction,threejs,tsl,webgpu | 玻璃折射材质球
007 Kelp | threejs,tsl,water,webgpu | 海藻水波摆动
008 Cocoon | animation,glsl,threejs,webgl | 茧状顶点动画
009 Spore | threejs,tsl,webgpu | 孢子粒子云
010 Koi Pond | threejs,water,webgl | 锦鲤池水面波纹
011 Mirage | infinite,landscape,reflection,webgpu | 无限蜃景倒影
012 Splat Paint | glsl,threejs,webgl | 喷溅涂鸦画布
013 Tension | cloth,simulation,threejs,tsl,webgpu | 布料张力模拟
014 Labyrinth | isometric,procedural,webgpu | 等距迷宫生成
015 Boo-mas | christmas,game,threejs,webgl | 圣诞主题小游戏
016 Spore | audio,glsl,particles,physics,threejs,webgl | 音频驱动孢子
017 Spore | particles,threejs,tsl,webgpu | 孢子粒子飘散
018 Papertrails | game,glsl,procedural,threejs,webgl | 纸屑轨迹小游戏
019 Feather | threejs,tsl,webgpu | 羽毛飘浮动画
020 Cave | glsl,procedural,threejs,water,webgl | 程序化洞穴水潭
021 DomGL Cloth | carousel,cloth,gsap,simulation,webgpu | 布料模拟轮播
022 Tension | physics,simulation,threejs,tsl,webgpu | 物理张力绳索
023 Gooey Sticky Menu | svg,filter,menu | gooey 粘滞导航
024 Text Character Animations | gsap,typography | 文字逐字符动画
025 Discography | 3d,audio,glsl,threejs,webgl | 唱片音频可视化
026 Yarn World | physics,procedural,threejs,webgl | 毛线物理世界
027 Jelly Zoo | physics,procedural,threejs,webgl | 果冻软体物理
028 Lookbook Hover Effects | glsl,gsap,hover,webgl | 画册悬停扭曲
029 Seam Transitions | gsap,scroll,webgl | 接缝式页面过渡
030 PRO Threads | glsl,light,lines,typography,webgl | 光线线条字体
031 Smash Your Pumpkin | game,halloween,physics | 砸南瓜物理游戏
032 The Hand | glass,threejs,tsl,webgpu | 玻璃质感手部
033 Ultra Water | 3d,glsl,threejs,water,webgl | 超写实水面
034 Haunted Pumpkin | 3d,halloween,threejs,tsl,webgpu | 闹鬼南瓜场景
035 Ocarina | audio,game,gsap,threejs | 陶笛演奏游戏
036 Museum of Motion | gsap,nextjs,pagetrans,typography | 运动博物馆转场
037 Asteroid Field | 3d,threejs,tsl,webgl,webgpu | 实例化小行星带
038 Glass | audio,glass,glsl,logo,refraction | 玻璃 logo 折射
039 LeafThrough | 3d,book,glsl,threejs,webgl | 3D 翻书效果
040 Icon Reveal | glass,gsap,refraction | 玻璃图标揭示
041 Random-eyes | glsl,procedural,raymarching | 程序化眼球 raymarch
042 Slop New York | simulation,threejs,tsl,webgpu | 城市粒子模拟
043 Earthlight | glsl,planet,space,webgl | 行星晨昏光照
044 Slice of Life Crisis | food,physics,threejs,webgl | 切蛋糕物理
045 Atelier UI | fluid,nextjs,pagetrans,r3f,webgl | WebGL 混合 DOM UI
046 Paper Drops | canvas,physics | 纸片雨滴下落
047 Clearwater | glsl,water,webgl | 清透水面 shader
048 Aquarium | glass,physics,threejs,tsl,water | 玻璃水族箱
049 Paper Crumple VAT | cannon-es,physics,threejs,webgl | 揉纸褶皱物理
050 Sandboard | simulation,webgpu | 沙地滑板模拟
051 Elemental Sandbox | glsl,threejs | 元素能量沙盒
052 Fluid Pixel Cursor | canvas,cursor,fluid | 流体像素光标
053 Reel Flux | gsap,threejs,tsl,webgl,webgpu | showreel 流光滚动
054 iPhone Duo Unfold | distortion,folding,glsl | 手机折叠展开
055 3D Face Mask | 3d,mediapipe,threejs,webcam | 摄像头人脸面具
056 Liquid Lens | cursor,glsl,metaballs,react | metaball 液态透镜
057 Unwoven | marquee,threejs,webgl | 跑马灯编织解构
058 ASCII Logo | 3d,ascii,glsl,threejs | 3D 转 ASCII logo
059 Datamosh Effect | 3d,glsl,postprocessing | datamosh 故障压缩
060 Dreamfold | 3d,map,threejs,webgl | 地图折叠梦境
061 Footballs in Motion | 3d,gsap,physics,threejs | 足球弹跳物理
062 Eiffel Tower Catapult | 3d,catapult,map,threejs | 埃菲尔铁塔投石
063 Volatile Nexus | 3d,particles,threejs,webgl | 粒子星云枢纽
064 ABYSSAL | glsl,procedural,threejs,water | 深渊海面灾变
065 Hatch & Outline Lab | threejs,tsl | 素描排线描边
066 Square Lens Distortion | cursor,distortion,threejs | 跟随方形透镜畸变
067 Beat Machine | audio,r3f,sequencer | WebGL 鼓机音序器
068 Plinkopinball | 3d,blender,threejs | 弹珠台物理游戏
069 Relighting Images | glsl,light,threejs | 图像交互重光照
070 Page Transitions WebGPU | carousel,pagetrans,webgpu | WebGPU 页面过渡
071 3D Image Rotations on Scroll | 3d,gsap,scroll | 滚动 3D 图片旋转
072 3D Carousel | carousel,glsl,postprocessing | 3D 轮播辉光后期
073 Thumbnail Flow MotionPath | gsap,motionpath | 缩略图路径流动
074 Three Particles | particles,threejs,webgl | 三套粒子系统
075 Infinite Parallax Scroll | gsap,infinite,parallax,scroll | 无限视差循环滚动
076 Glass Effect WebGPU | glass,refraction,webgpu | WebGPU 玻璃折射
077 Scroll-Driven Cube Gallery | 3d,cube,gsap,scroll | 立方体画廊滚动
078 Scroll Polaroid Animation | gsap,polaroid,scroll | 拍立得滚动堆叠
079 SVG Graph Animation | gsap,scroll,svg | SVG 图表滚动绘制
080 SVG Map Animation | gsap,map,scroll,svg | SVG 地图路径描绘
081 Gravity Mouse Trail | gsap,motiontrail,physics | 重力鼠标尾迹
082 Comfort Space | gsap,threejs,webgl | 情感舒适 3D 空间
083 Raindrop | glass,rain,refraction,webgpu | 玻璃雨滴折射
084 Palantir | cursor,glsl,sphere,threejs | 真视水晶球
085 HTML-in-Canvas | canvas,distortion,fluid,particles | HTML 入画布变形
086 Geometry Nodes Challenge | blender,geometry | Blender 几何节点
087 iMoss | glsl,sphere,svelte | 苔藓球体生长
088 Lenticular Lens | card,lenticular,webgpu | 光栅变图卡片
089 Cursor Tiles Distortion | chromatic,cursor,slideshow | 瓦片色差扭曲轮播
090 Burning Skull | fire,skull,threejs,tsl | 燃烧骷髅火焰
091 Canvas Grid Mouse Effect | canvas,cursor,grid | 网格化鼠标拖尾
092 crashcat | physics,simulation | 猫咪刚体游乐场
093 R3F Portal | lenis,r3f,scroll | 传送门滚动场景
094 Ball of Glass Attraction | physics,rapier,r3f | 玻璃球引力物理
095 Inflated Text | threejs,typography | 充气膨胀文字
096 Pixel Image Effect | astro,barbajs,gsap,scroll | 像素化图片转场
097 Three.js Sphere | r3f,sphere | 球体材质挑战
098 Clair Obscur Gommage | threejs,tsl,typography | 擦除显形 gommage
099 Infinite Spiral | spiral,threejs,tsl,typography | 无限螺旋文字
100 Grid Layout Transitions | grid,gsap | GSAP Flip 网格重排
101 WebGPU Water | fluid,water,webgpu | WebGPU 水面波动
102 Dual Wave Text Animation | gsap,scroll,typography | 双波浪滚动文字
103 Dither / ASCII Effect Pro | ascii,canvas,dithering | 抖动 ASCII 后处理
104 Old Cloth with Wind | cloth,threejs,webgl | 风吹布料摆动
105 Data Tunnel | threejs,tunnel | 数据隧道穿梭
106 Book Gallery | 3d,flip | 3D 翻页画廊
107 Infinite Canvas | draggable,infinite,r3f | 无限拖拽画布
108 Pixel Voxel Drop | 3d,physics,rapier,video | 视频转体素掉落
109 Scroll Infinite Carousel | carousel,gsap,infinite,scroll | 滚动无限轮播
110 Papercraft Portfolio | threejs,webgl | 手绘纸艺作品集
111 Mascot 3D | 3d,glass,refraction | 玻璃折射吉祥物
112 Lego pixellation | glsl,lego,threejs | 乐高积木像素化
113 GLSL Fractal Loop | fractal,glsl | 分形无限循环
114 Singularity | threejs,webgl,webgpu | 黑洞奇点吸积
115 Telescope Zoom | gsap,scroll,zoom | 望远镜滚动变焦
116 Dithering Part 1 | animejs,dithering,threejs | 抖动算法对比
117 Paths & Control Points | gsap,scroll,svg | SVG 路径控制点
118 Draggable Image Gallery | draggable,grid,gsap | 拖拽图片网格
119 Curved Corner Scrollbars | scroll,scrollbar,svg | 曲角自定义滚动条
120 Infinite Parallax Carousel | carousel,draggable,parallax | 无限视差拖拽轮播
121 Breathing Patterns | generativeart,p5js | 呼吸感生成图案
122 SSR+SSG Painter | drawing,threejs,tsl | TSL 绘画工具
123 Liquid Morphology Slideshow | glass,gsap,slideshow | 液态玻璃轮播
124 Animated WebGL Shaders | gsap,hover,xray | X 光 hover shader
125 Liquid Effect | cursor,fluid,glsl | 流体涟漪跟随
126 RYBitten SVG Color Sphere | 3d,color,svg | RYB 色彩球体
127 Interactive Liquid Glass | canvas,glass,glsl,video | 液态玻璃扭曲视频
128 Emotional Experiences | 3d,threejs,webgl | 情绪化 3D 表情
129 Flight Tracker | 3d,globe,planet | 3D 航班地球
130 Fluid Glass | clock,fluid,glass,glsl | 流体玻璃时钟
131 Apple Season Pick & Throw | game,physics | 摘苹果投掷游戏

---

## ✅ 已建成（2026-12-06 · STEAM·SKETCH 从零版收官）

路线图的灵感已落进 `steam.zhili-he.top/`（根路径直出）：

| 落地件 | 对应灵感 |
|---|---|
| three.js 纸桌：网格纸平面 / 亚麻绳管 / PCF 阴影 / 铅笔尘埃 / 滚动视差 / 指针视差 | 纸张隐喻 + 3D 舞台 |
| rough.js 双描边手绘便签 × 30+、回形针、横线纸 | 草稿/线稿风格 |
| 密度字符矩阵（今日⇄7天切换 + Σ7d 参考行 + 悬浮逐小时明细） | 字符画/文本画 |
| FIGlet Isometric1 墨水 ASCII 品牌字 | patorjk ASCII 块字 |
| TEXT MODE 磷光 CRT（令牌翻转 + three.js 暗舞台 + 扫描线） | 终端美学 |
| 好友档案卡（ASCII 肖像 + 今/周节奏 + Top 游戏） | text-image 转换 |
| 10 Band：TODAY / WIRE / LADDER / MY TIME / VAULT / WORLD / EBB&FLOW / SHELF / COMMON GROUND / FRONT | Codrops Hub 的"每案一世界"节奏 |
| PWA 独立安装 + SW 离线壳 + localStorage 快照回放 + 数据年龄墨章 | 性能/韧性 |
| 墨水纸屑 / 逐字手写标题 / 悬浮铅笔光线 | 微交互彩蛋 |
