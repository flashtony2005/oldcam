# 上游基线（只读参考）

- 仓库：https://github.com/Qwinty/plugcam
- 提交：`05318a298351d975e912c042c7423d5b033b6986`
- 版本：0.5.0
- 许可：Apache-2.0（见 `LICENSE`、`THIRD_PARTY_NOTICES.md`；虚拟摄像头为 softcam 分支，MIT）
- 拉取方式：`git clone --depth 1`，去掉 `.git` 后原样放入本目录

## 约定

1. **本目录按上游原样保留**，不改代码。我们的重构在仓库根目录的 `desktop/` 里做，需要复用哪个模块就搬过去（保留文件头版权与 NOTICE）。
2. 升级上游：重新 clone 一次，替换本目录，并把新提交哈希写回上面。
3. 分发时必须随包附带 `LICENSE` 与 `THIRD_PARTY_NOTICES.md`，Apache-2.0 的 NOTICE 不能删。

## 上游对本案有用的部分

| 路径 | 内容 |
| --- | --- |
| `src-tauri/src/scrcpy/` | adb 发现、scrcpy-server 推送/启动/清理、协议解析 |
| `src-tauri/src/pipeline.rs` | 视频/音频管线、状态机、重连 |
| `src-tauri/src/decode.rs` | Media Foundation 硬解（GPU）与回退 |
| `src-tauri/src/vcam.rs`、`vcam/` | DirectShow 虚拟摄像头（softcam 分支）与 MF 源 |
| `src-tauri/src/audio*.rs` | 手机麦克风采集、重采样、增益、虚拟声卡 |
| `src-tauri/src/wifi.rs` | Wi-Fi 配对与重连 |
| `src-tauri/src/settings.rs` | 设置模型（可直接照搬字段语义） |
