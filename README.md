# 掌心圣诞树（WebAR Palm Christmas Tree）

打开手机网页后自动调用摄像头，在实时画面上叠加圣诞老人驯鹿雪橇开场与掌心追踪 3D 圣诞树。支持握拳聚核、张手由下至上生长、单手五指开度连续调大小、甩腕星瀑脉冲、三套配色主题秒切、纯 Web Audio 魔法音效与视频混音录制。

所有运行时依赖（Three.js `0.172.0`、MediaPipe Tasks Vision `1.5.0` WASM 与 `hand_landmarker.task` float16 模型）均自托管于 `web/vendor/`，**运行时零外网 CDN 请求**。

- 在线体验：https://palm-christmas-tree-3q9.pages.dev
- 桌面或无摄像头预览：在地址末尾追加 `?demo=1`（或点击页面右上角「演示」）

## 效果预览（内置演示模式截图）

| 实景 AR 圣诞老人开场 | 握拳聚核 | 暖金冷杉 | 冰雪极光 + 甩腕星瀑 | 玫瑰粉晶 + 彩蛋飞掠 |
| :---: | :---: | :---: | :---: | :---: |
| <img src="docs/preview-intro.jpg" width="160" alt="圣诞老人雪橇开场" /> | <img src="docs/preview-fist-core.jpg" width="160" alt="握拳聚核" /> | <img src="docs/preview-warm-gold.jpg" width="160" alt="暖金冷杉" /> | <img src="docs/preview-frost-aurora.jpg" width="160" alt="冰雪极光与甩腕星瀑" /> | <img src="docs/preview-rose-cameo.jpg" width="160" alt="玫瑰粉晶与圣诞老人彩蛋飞掠" /> |

## 功能特性

- **实景 AR 圣诞老人雪橇开场与彩蛋飞掠**（`web/src/santaIntro.js`）：首屏仅打开实时摄像头（无圣诞树），圣诞老人乘雪橇与两只奔跑驯鹿飞入悬停；轻点圣诞老人解锁音频并进入主界面，游玩或录制途中可随时从顶部按钮重放飞掠彩蛋。
- **手势状态机**（`web/src/palmPhysics.js`）：
  - `EMPTY_AR`：无手入镜时保持纯净实景，不显示圣诞树。
  - `FIST_CORE`：握拳后在掌心凝聚旋转双环星核（滞回阈值 `< 0.21` 进握拳，`> 0.28` 退出防抖）。
  - `TREE_ACTIVE`：张开手掌后圣诞树由下至上渐进生长并展开光环冲击波；再次握拳会旋回星核。
  - `LOST_GRACE` / `DISSOLVING`：短暂跟丢阻尼滑行（0.70s），超时后化作星尘消散（0.55s）。
- **单手五指开度连续缩放与甩腕特效**：按掌宽归一化五指伸展度与拇指张角，抗镜头远近漂移，单手即可连续控制树体大小（`0.46×`–`1.76×`）；快速甩腕触发星雨/暴雪扫尾脉冲（速度阈值 `> 2.25`，冷却 `1.15s`）。
- **精细树体造型与三套主题**（`web/src/treeBuilder.js`、`web/src/themes.js`）：11 层霜雪冷杉针叶、双金边 3D 丝绸缎带、220 颗微 LED 灯珠、48 颗宝石挂球、28 根垂坠切面水晶冰凌、反向抵消父节点自转以始终正对镜头的 3D 倒角八角星冠；支持「暖金冷杉」「冰雪极光」「玫瑰粉晶」即时切换。
- **程序化音效与混音录制**（`web/src/soundEngine.js`、`web/src/recorder.js`）：纯 Web Audio 合成铃铛、聚核嗡鸣、绽放钢片琴、收回风铃与甩腕闪耀音效，可开关静音并与现场麦克风混音录成视频（优先 MP4，兼容 WebM），支持预览与系统分享/保存。
- **移动端适配**（`web/src/cameraManager.js`、`web/src/handTracker.js`）：
  - 默认调用后置主摄（安卓多摄优选 `camera2 0` 避开长焦裁切，并支持变焦复位、`#lens-bar` 镜头/倍率切换与双指捏合缩放）；一键切换前置镜像。
  - 兼容 iOS Safari 竖屏约束与中英文镜头标签。
  - 移动端默认启用 MediaPipe `CPU` WASM SIMD 推理路径与 320px 检测画布（含空白画布回退），提升微信内置浏览器与 iOS Safari 兼容性；轻点顶部状态胶囊可展开诊断栏 `#diag-bar`。

## 本地运行

需要 Python 3。克隆仓库后启动本地 HTTPS 服务（手机浏览器调用摄像头要求 HTTPS）：

```bash
git clone https://github.com/mikeljiaming-dot/palm-christmas-tree.git
cd palm-christmas-tree
python3 serve.py
```

脚本会自动检测局域网 IP、用 `openssl` 生成自签名 SAN 证书（写入 `certs/`，已忽略不入库），并在终端输出二维码与 `https://<局域网IP>:8443`。首次在手机打开自签名页面时选择继续访问并授予摄像头权限即可。

无摄像头环境下可用 `--no-https` 在本机打开 `?demo=1` 调试：

```bash
python3 serve.py --no-https --http-port 8765
# 浏览器访问 http://127.0.0.1:8765/?demo=1
```

如需重新拉取或升级 `web/vendor/` 下的 Three.js 与 MediaPipe 文件，可运行：

```bash
python3 scripts/fetch_vendors.py
```

## 静态部署

无需构建步骤。直接将仓库发布目录指向 `web/` 即可部署到：

- Cloudflare Pages（已内置 `web/_headers` 响应头配置）
- GitHub Pages
- Netlify / Vercel

## 目录结构

```text
.
├── web/
│   ├── index.html               # 移动端全屏界面与控制栏
│   ├── styles.css               # 安全区适配与磨砂浮层样式
│   ├── manifest.webmanifest     # PWA 清单与图标
│   ├── _headers                 # Cloudflare Pages 响应头
│   ├── src/
│   │   ├── main.js              # 主循环、状态联动与调试接口
│   │   ├── santaIntro.js        # AR 圣诞老人雪橇开场与彩蛋飞掠
│   │   ├── palmPhysics.js       # 掌心锚点、握拳/生长状态机、五指缩放、甩腕检测
│   │   ├── treeBuilder.js       # 11 层冷杉、缎带、冰凌、3D 八角星冠与生长着色器
│   │   ├── trailSystem.js       # 流光拖尾丝带、星芒粒子与雪花池
│   │   ├── themes.js            # 暖金冷杉 / 冰雪极光 / 玫瑰粉晶三套主题色板
│   │   ├── soundEngine.js       # 纯 Web Audio 魔法音效与录屏混音
│   │   ├── cameraManager.js     # 安卓/iOS 多摄优选、变焦复位与麦克风管理
│   │   ├── handTracker.js       # MediaPipe Hand Landmarker 封装与诊断统计
│   │   ├── recorder.js          # 画布与音轨合成录制
│   │   ├── bgVideoPass.js       # 背景画面渲染与掌心漫反射补光
│   │   ├── coords.js            # cover 裁剪与屏幕/世界坐标换算
│   │   ├── oneEuroFilter.js     # One-Euro 低抖动低延迟滤波器
│   │   ├── demoSimulator.js     # 内置演示手掌与编排动画
│   │   └── ui.js                # 状态胶囊、诊断栏、镜头栏与预览弹层
│   └── vendor/                  # 自托管 Three.js、MediaPipe WASM 与手部模型
├── docs/                        # README 演示预览图（纯内置演示模式渲染）
├── scripts/
│   ├── fetch_vendors.py         # 下载/校验自托管依赖
│   ├── verify_demo.py           # V1 自动化截图与 CDP 辅助
│   ├── verify_v2.py             # V2 全场景截图与录制校验
│   └── verify_mobile_compat.py  # 安卓/iOS 多摄、变焦与 UA 回归测试
├── serve.py                     # 零依赖本地 HTTPS/HTTP 服务与终端二维码
├── LICENSE                      # MIT License
└── THIRD_PARTY_LICENSES.md      # 自托管第三方依赖许可说明
```

## 开源协议

本项目代码采用 [MIT License](LICENSE)。`web/vendor/` 内自托管第三方依赖（Three.js、MediaPipe Tasks Vision 与模型）的许可归属见 [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)。
