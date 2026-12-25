# Third-Party Licenses

本仓库在 `web/vendor/` 目录下自托管了以下开源运行时依赖（版本记录见 [`web/vendor/manifest.json`](web/vendor/manifest.json)），以保证移动端浏览器运行时零外网 CDN 依赖。各依赖版权与许可归原作者所有：

## Three.js (`0.172.0`)

- 路径：`web/vendor/three/`（`three.core.js`、`three.module.js`）
- 许可证：MIT License
- 来源：https://github.com/mrdoob/three.js

## MediaPipe Tasks Vision (`1.5.0`) & Hand Landmarker Model

- 路径：`web/vendor/mediapipe/`（JS/WASM 运行时）及 `web/vendor/models/hand_landmarker.task`（float16 推理模型）
- 许可证：Apache License 2.0
- 来源：https://github.com/google-ai-edge/mediapipe
