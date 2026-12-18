# Plugcam 引擎接入（手机视频 / 手机当摄像头）

本文件记录把 Plugcam 0.5.0 的采集核心接进 PC 总控台的落地方式。旧的 scrcpy 弹窗方案只保留给「手机屏幕录像」。

## 组成

| 角色 | 位置 | 作用 |
| --- | --- | --- |
| `plugcam-host.exe` | `vendor/plugcam/src-tauri/examples/plugcam-host.rs`（oldcam 自有的 example，不是上游文件） | 无界面宿主：adb + scrcpy-server 采集手机摄像头 → 解码 → 虚拟摄像头 / 原始码流 |
| 运行目录 | `tools/plugcam/host/`（exe + `resources/`：adb、scrcpy-server、plugcam_cam.dll、plugcam_mf_0.5.0.dll） | 宿主按 exe 同级的 `resources/` 找资源 |
| ffmpeg | `tools/ffmpeg/ffmpeg.exe`（ffmpeg 6.1.1 static） | 把宿主导出的裸 H.264 封装成 mp4 |
| pc-server | `F:\project\oldmobile\pc-server`（`src/recorder.rs`） | 拉起 / 停止宿主，录像结束后封装 mp4 并写 `video` 表 |
| 总控台 | `F:\project\oldmobile\pc-console` | 「手机视频」「手机当摄像头」两页改为驱动 Plugcam |

## 宿主命令行

```
plugcam-host.exe --serial <sn> --facing back|front --size 1280x720 --fps 30
                 --orientation 0|90|180|270      # 手机端旋转（录像用，码流里直接是竖的）
                 --rotate 0|90|180|270           # PC 端旋转（虚拟摄像头用，和 Plugcam GUI 一致）
                 --vcam-size 1280x720 --mirror
                 --dump <raw.h264> --run-seconds N --stop-on-eof --verbose
```

- 控制面：stdin 每行一条命令 `q` 退出、`t` 手电筒、`+` / `-` 变焦、`m` 镜像、`r` 旋转 90°。
- stdout 事件：`event: vcam WxH`、`event: dump <path>`、`event: running WxH @fps`、`event: stopped`。
- `--stop-on-eof`：父进程（pc-server）退出时自动收尾，避免手机端残留 scrcpy-server。

## 两条链路

**手机当摄像头（虚拟摄像头）**
`/camera/start` → `plugcam-host`（`--orientation 0 --rotate <自动: 后摄90/前摄270> --mirror(前摄)`）→ 注册 DirectShow 设备「Plugcam Camera」。
任何认摄像头的软件（微信 / 腾讯会议 / 钉钉 / OBS）直接选它，不再需要「预览窗口 + OBS 合成」。

**手机视频（摄像头录像）**
`/video/start`（kind=camera）→ `plugcam-host --orientation <自动> --dump raw.h264` → 停止时写 `q`，宿主退出 → ffmpeg：
1. `ffmpeg -i raw.h264 -f null -` 数帧；
2. 帧率 = 实测帧数 / 实际时长（上限为标称帧率，摄像头采集掉帧时不会把画面播快）；
3. `ffmpeg -r <帧率> -i raw.h264 -c copy -movflags +faststart out.mp4`。

屏幕录像（kind=screen）仍走 scrcpy 子进程，未改动。

## 已验证（2026-08-18 18，MI 8 / Android 15 / USB）

- 「Plugcam Camera」出现在系统摄像头列表里；用 `ffmpeg -f dshow -i "video=Plugcam Camera"` 抓到 720×1280 实时手机画面（`tools/plugcam/vcam-final.jpg`）。
- 前摄 `--rotate 270` 摆正、镜像自然；`--rotate 0/90` 分别是侧倒与上下颠倒，证明必须走 PC 端旋转。
- 录像 15.7 秒 → mp4 15.77 秒 / 390 帧 / 24.7fps，与真实时长一致（`rec-frame.jpg` 为抽帧）。

## 手机麦克风（虚拟麦克风，vmic）

和 Plugcam GUI 完全同一条链路：宿主建 `AudioBus` + `VirtualMic`，手机侧的 mic 流（`audio_source=mic-camcorder`）进总线，再由 WASAPI 渲染进虚拟声卡的**播放端** `CABLE Input (VB-Audio Virtual Cable)`；会议软件那边选它的**录音端** `CABLE Output (VB-Audio Virtual Cable)` 就是手机麦克风。

- 宿主参数：`--mic` 打开（`--mic-device <id>` 指定声卡，`--list-mics` 列出可用声卡）；起来后打印 `event: mic <名字> backend=Wasapi latency=..ms`。
- 控制台：`GET /mic/info` 返回可用性与录音端名字；`POST /camera/start` 默认 `mic:true`（`{"mic":false}` 只出画面）。
- 摄像头录像（`POST /video/start` `kind=camera`，`audio` 缺省 true）：宿主带 `--mic`，pc-server 另起 ffmpeg 从 `CABLE Output` 抓 s16le 裸 PCM，停止后与画面一起封装成带 AAC 音轨的 mp4（`-shortest` 收尾）。裸 PCM 无文件尾，进程被 kill 也不会损坏。
- 实测（2026-12-18，MI 8 前摄 640×480）：`/mic/info` available=true；摄像头会话期间从 CABLE Output 录 5s，mean −60.5 dB / max −47.6 dB（对照组不开 `--mic` 为 −91 dB 数字静音）；录像产物 `20261218-212615-camera.mp4` 480×640 / 16.99s / 22.66fps，含 `Audio: aac 48000 Hz stereo 127 kb/s`，音量 −61.4/−46.8 dB。
- 依赖：系统需装 VB-Audio Virtual Cable（本机已装；`vmic::install()` 的自动安装未接进宿主）。

## 已知缺口

- 摄像头录像暂不含手机麦克风（Plugcam 的 mic 走 `PipelineMic` → 虚拟麦克风，没有落盘接口）。要带声音目前用「手机屏幕」录像。
- 「视频特效」页仍按桌面窗口抓帧，等接虚拟摄像头时一起改。
- 掉帧：MI 8 在 1280×720 实测约 23～25fps（标称 30），1080p 更吃力。
