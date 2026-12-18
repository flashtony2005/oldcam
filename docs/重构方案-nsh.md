# 重构方案：Plugcam 内核 + NSH 0.10 外壳

> 状态：已确认方向（2026-12-18），按「先基线、再换壳、后接转写」推进。
> 基线：`vendor/plugcam`（Apache-2.0，0.5.0，commit `05318a2`）
> 旧原型：`../oldmobile`（vfx / pc-server / pc-console / wechat-ai-rec-bridge / nsh-live-text）

---

## 1. 一句话

把 Plugcam 的**采集与输出内核**（adb + scrcpy-server、MF 硬解、softcam 虚拟摄像头、手机麦、Wi-Fi 配对）搬进我们自己的 Rust Core，UI 与外壳换成 **NSH 0.10.0（TSX）**，在 Core 上挂**三条可切换的语音转文字链路**，并保留旧版特效、再给摄像头加一个新特效。

---

## 2. 为什么不把 UI 直接塞进 Plugcam

Plugcam 是 Tauri 应用：命令、事件、窗口生命周期都绑在 Tauri 上。把 Tauri 换成 NSH 意味着把每个 `#[tauri::command]` 改成 nsh 模块，改动量大于收益，而且 nsh 的 TSX 跑在 UI 进程里——窗口一关，采集就断，正好违反"7×24 常驻"。

**所以分层**：

```
┌─────────────── Windows 用户态 ───────────────┐
│ OldCam UI（nsh 0.10 / TSX）                  │
│   只做：预览、设置、时间线、检索、托盘        │
│        │ 本机 IPC（命名管道 + JSON-RPC，token）│
│ OldCam Core（Rust 常驻进程，无窗口）          │
│   DeviceLink  adb 发现 / scrcpy-server 编排   │
│   VideoPipe   H.264 → MF 硬解 → NV12          │
│   Compose     特效 / 字幕 / 画中画（wgpu）     │
│   Output      softcam 虚拟摄像头 / mp4 / RTMP  │
│   AudioPipe   手机麦 → VAD → 三路 ASR          │
│   Storage     SQLite FTS5 + Opus + 按天 MD     │
│ OldCam Supervisor（服务）  拉起/守护/开机自启   │
└──────────────────────────────────────────────┘
                    │ USB / adb（无 APK）
        ┌───────────▼───────────┐
        │ scrcpy-server（自删）  │
        └───────────────────────┘
```

- Core 是**唯一**碰 adb、解码器、DirectShow 的进程；UI 崩了不影响录音。
- UI 用 nsh 的 Rust 扩展（`ext/` + `nshm`）只做轻量封装（读 Core 状态、发命令），不承载采集。
- 升级按上一节 `docs/调研与方案-v2.md` 6.1：`nsh/updater` + 每用户安装。

---

## 3. 从 Plugcam 搬什么（按文件）

| Plugcam | 搬到 Core 的形态 | 改动 |
| --- | --- | --- |
| `src-tauri/src/scrcpy/{adb,server,protocol}.rs` | `core/src/link/` | 去掉 Tauri 事件，改成 channel 回调 |
| `src-tauri/src/pipeline.rs` | `core/src/pipeline.rs` | 状态机保留，事件改为 IPC 广播 |
| `src-tauri/src/decode.rs` | `core/src/video/decode.rs` | 保留 MF 硬解与回退路径 |
| `vcam/`（softcam 分支）+ `vcam.rs` | `core/vcam/` | DLL 随 Core 打包，注册逻辑沿用 `--camera register` |
| `src-tauri/src/audio*.rs` | `core/src/audio/` | 增加"只取 PCM 给 ASR"的分支 |
| `src-tauri/src/wifi.rs` | `core/src/link/wifi.rs` | 原样 |
| `src-tauri/src/settings.rs` | `core/src/settings.rs` | 增加 ASR / 特效字段 |

从旧原型搬：

| oldmobile | 用途 |
| --- | --- |
| `pc-server/`（Rust） | Core 的 HTTP/存储/会话/检索骨架，直接演进 |
| `pc-console/`（nsh TSX） | 新 UI 的起点，替换 Svelte 前端 |
| `nsh-live-text/`（nsh TSX） | 实时字幕视图 |
| `vfx/index.html` | 旧版特效（金光/光环/美颜/虚化）移植进 Compose |
| `wechat-ai-rec-bridge/` | 微信输入法链路的既有实现与踩坑记录 |

---

## 4. 三条转写链路

统一接口（Core 内 trait，UI 只选"模式"，可热切换）：

```rust
trait AsrEngine {
    fn push(&mut self, pcm: &[i16]) -> Vec<Partial>; // 16k mono
    fn finalize(&mut self) -> Vec<Segment>;
}
```

| 模式 | 数据路径 | 优点 | 代价 / 风险 |
| --- | --- | --- | --- |
| **A. 微信输入法（PC 版）** | 手机麦 → Core → 虚拟录音设备（VB-CABLE 类）→ 模拟热键唤起微信输入法语音 → UIA / 剪贴板取文本 → Core | 中文识别质量好、零模型、零显卡占用 | 闭源无接口，靠模拟键鼠 + UIA；焦点被抢、版本更新即失效。**只能个人自用，不作为产品可分发功能** |
| **B. 本地流式 ASR** | 手机麦 → VAD 切句 → sherpa-onnx 中文流式 → 增量文本 → 落 Opus + SQLite | 离线、实时（<1s）、可分发、CPU 占用可控 | 需带模型（约 200–400MB）；方言/口音弱于大模型 |
| **C. 本地大模型 ASR** | 整句或整段 → SenseVoice-Small / Whisper-turbo / Qwen3-ASR（本地推理）→ 文本 → 本地 LLM（标点、术语、摘要、按人分段） | 准确率与鲁棒性最好，可做摘要与问答 | 吃显存/内存与首字延迟；需要模型管理与量化档位 |

落地策略：**B 做默认常开（省电、实时）**；**C 做"精修/归档"批处理**（可对已录片段重跑）；**A 做对照与兜底**，在设置里标注"实验性、仅自用"。

---

## 5. 特效

- 旧版：`vfx/index.html` 里的金光、光环、美颜、背景虚化，按 shader 逐个移植到 Compose（wgpu），参数与旧版对齐。
- 新增：给摄像头加**一个**新特效（待你指定形态，默认候选：胶片颗粒/暗角、动态描边、柔光光斑三选一）。
- 特效必须"旁路可关"：关掉时零拷贝直通，延迟回到基线水平。

---

## 6. 里程碑与验收

| 阶段 | 内容 | 验收 |
| --- | --- | --- |
| **P1 基线** | `vendor/plugcam` 编译（vcam→stage→tauri build），连 MI 8 出图、注册虚拟摄像头、抓帧 | 源码构建产物能跑，ffmpeg 从 `Plugcam Camera` 抓到真实帧 |
| **P2 Core 抽离** | 搬 scrcpy/decode/vcam/audio/wifi 到 `core/`，去掉 Tauri 依赖；命名管道 IPC + token | Core 单独跑，`oldcam-core.exe` 无窗口，外部客户端能拿到状态与帧统计 |
| **P3 换壳 NSH** | `pc-console` 改造为 nsh 0.10 应用，接 IPC；`nsh check` / `nsh run` / `nsh package` 通过 | UI 能开关摄像头、看到预览、改设置；关 UI 不停采集 |
| **P4 摄像头回归 + 特效** | 虚拟摄像头、Wi-Fi 配对、mp4 录制；旧特效移植、新特效接入 | 微信/Chrome/OBS 选到设备；特效开关延迟差 ≤30ms |
| **P5 三路转写** | A/B/C 接入，模式切换、重跑、检索 | 1h 会议：B 准点出字；C 重跑准确率高于 B；A 可用且标注实验性 |
| **P6 常驻与分发** | Supervisor、开机自启、nsh/updater、每用户安装 | 72h 不掉线；旧版本原地升级成功 |

---

## 7. 已知缺口

1. 微信输入法在 PC 上的"取文本"没有官方接口，先按 UIA 取编辑框 + 剪贴板兜底，失败要能降级到 B。
2. nsh 0.10 的 Rust 扩展（`nshm`）与 Core 的 IPC 需要一次最小验证（P2 内做，不单列）。
3. 手机灭屏下持续采集、非 root 充电控制仍是 S4/S5 的老问题，P6 前必须给结论。
