# OldCam · 旧手机 AI 直播/会议外设

把闲置安卓手机变成 Windows 的常驻外设：**即插即用的摄像头 + 麦克风 + 7×24 录音转写 + 一键直播**。

> 状态：**规划阶段，暂无代码**。原 `../oldmobile` 是自用原型，作为历史与经验保留，不再改动；本仓库是产品化的新起点。

---

## 一、产品边界

**做**
- 摄像头：手机 → USB/ADB → 虚拟摄像头（微信、腾讯会议、钉钉、飞书、OBS、Chrome 可直接选择）
- 常驻：断线自动重连、充电区间管理、温控降级、开机自启
- 录音转写：手机麦克风 7×24 采集 → 本地 ASR → SQLite + 按天 Markdown + 全文检索
- 直播：L1 虚拟摄像头给官方直播伴侣；L2 内置 RTMP 推流（视频号/B站/抖音开放平台）
- 特效：人脸跟踪的金光/光环/美颜/背景虚化，实时叠加进输出

**不做**
- 不写内核驱动（Win10 内核驱动需 EV 签名 + 认证）
- 不做手机原生 UVC（本机内核 `CONFIG_USB_CONFIGFS_F_UVC` 未编译）
- 不做 7×24 视频（功耗与 USB 供电持平，会持续掉电）
- 不依赖 OBS、不依赖第三方输入法、不依赖微信自动化

---

## 二、四条核心决策

1. **免装 App 优先**：adb 推送 `scrcpy-server` 到 `/data/local/tmp`，`app_process` 启动、`cleanup=true` 自删；安卓 App 降级为 v1.2 的可选增强包（充电策略 / 温控 / 长录音）。
2. **虚拟摄像头用 softcam（MIT）分支**，不用 GPL 的 OBS VirtualCam / akvirtualcamera / Vision，也不用无 LICENSE 的 UnityCapture。
3. **中文 ASR 用 sherpa-onnx（流式）+ FunASR SenseVoice（校正）**，不用 Whisper 作主力（中文 CER 约为 FunASR 的 3 倍）。
4. **分发与更新用 `nsh/updater`**，不自研升级器：`nsh.json` 指向 GitHub Release（或自有源 + `publicKey` 签名清单），`checkForUpdate / downloadUpdate / installAndRestart`，只改 TSX 时先走 OTA 签名包，整包升级用 `--previous` zstd 差分包。前提是**每用户安装**（`%LOCALAPPDATA%`），否则 `canInstall` 为 false。细节见 `docs/调研与方案-v2.md` 6.1。

---

## 三、目标架构

```
OldCam UI (Tauri/nsh) ─┐
OldCam Supervisor(服务)┴─► OldCam Core (Rust)
                           ├─ DeviceLink  adb + scrcpy-server 编排 + 重连
                           ├─ VideoPipe   H.264 → Media Foundation 硬解 → NV12
                           ├─ Compose     wgpu 合成（特效/字幕/画中画）
                           ├─ Output      softcam 虚拟摄像头 / RTMP / 本地 mp4
                           ├─ AudioPipe   VAD → sherpa-onnx → 文本
                           └─ Storage     SQLite(FTS5) + Opus + Markdown
                                        ▲
                              USB / adb │（无 APK）
                              scrcpy-server（自删）
```

---

## 四、里程碑

| 阶段 | 内容 | 工期 |
| --- | --- | --- |
| M0 | 骨架 + 安装器 + Supervisor + 鉴权 | 2 周 |
| M1 | 摄像头链路 + 虚拟摄像头 | 3 周 |
| M2 | 常驻：重连 / 充电 / 温控 | 3 周 |
| M3 | 长录音 + 本地转写 | 3 周 |
| M4 | 直播：合成 + RTMP | 3 周 |
| M5 | 特效 | 3 周 |
| M6 | 分发：签名 / 更新 / 兼容 | 2 周 |

开工前先打掉 6 个验证（S1–S6），见 `docs/调研与方案-v2.md` 第 8 节。

---

## 五、文档

| 文件 | 内容 |
| --- | --- |
| [`docs/调研与方案-v2.md`](docs/调研与方案-v2.md) | **当前有效**：GitHub 调研、竞品、直播三层方案、长录音可行性、里程碑与风险 |
| [`docs/产品方案-v1-归档.md`](docs/产品方案-v1-归档.md) | 历史版本，技术选型已被 v2 取代 |

---

## 六、下一步

1. S1：softcam 编译 → 注册 → 微信/腾讯会议/Chrome/OBS 四处枚举验证
2. S2：Rust 最小 scrcpy-server 客户端，打通「握手 → H.264 → mp4」
3. S3：sherpa-onnx 中文基线，跑 1 小时录音记录 CER / CPU / 内存
4. S7：升级链路演练——`nsh package` → `update-manifest` → 老版本原地升到新版本（含一次差分包）

---

## 七、仓库约定

- `windows/` `android/` `installer/` `tools/` 按需创建，不预建空目录
- 大文件（安装包、APK、模型、录像）放 `archive/` 或 `tools/`，不进版本库
- 提交前跑 `cargo test` 与类型检查
