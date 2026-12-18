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


## 画面与音质档位（1:1 上游 Settings）+ 运行时命令（2026-12-18）

宿主新增参数（全部对应上游 `Settings`）：`--torch`（开局亮手电）、`--high-speed`（Camera2 高速会话）、
`--color B,C,S,W`（亮度/对比度/饱和度/暖度 −100…100）、`--crop L,R,T,B`（四边百分比 0…45，内部换算成 10000 基点）、
`--pause`（定格最后一帧）、`--keep-last-frame`（掉线保留最后帧）、`--mic-gain PERCENT`、`--mic-source auto|mic|voice|unprocessed`。

运行时命令（写进宿主 stdin，`POST /camera/cmd {"cmd":"…"}` 转发；每条执行完宿主回吐一行状态）：

| 命令 | 作用 |
| --- | --- |
| `t` / `torch 0\|1` | 手电筒切换 / 置位 |
| `+` / `-` | 变焦 +1 档 / −1 档（上游协议只有相对步进，没有绝对倍率） |
| `m` / `mirror 0\|1` | 水平镜像 |
| `r` / `rotate 0\|90\|180\|270` | PC 侧旋转 |
| `p` / `pause 0\|1` | 定格画面 |
| `color B,C,S,W` | 画质四参数 |
| `crop L,R,T,B` | 四边裁切（百分比） |

状态回吐：`event: state torch=… mirror=… rotate=… pause=… color=…, …, … crop=… zoom=…`，
`GET /camera/status` 读宿主日志最后一条 state 并解析成 JSON（`state.zoom` 是真实倍率，来自 `PipelineConfig.on_zoom`）。

`POST /camera/start` 的 body 现在就是一份完整的 Plugcam 设置（老字段名不变，向后兼容）：

```json
{"facing":"front","size":"1280x720","fps":30,"mic":true,"torch":false,"high_speed":false,
 "mirror":true,"rotate":270,"color":[10,-5,0,20],"crop":[5,5,0,0],"pause":false,
 "keep_last_frame":true,"bitrate_mbps":4,"codec":"h264","vcam_size":"1280x720",
 "mic_gain":120,"mic_source":"auto"}
```

摄像头录像（`POST /video/start` `kind=camera`）可以带同结构的 `cam` 对象，画质/裁切/手电/码率/编码/增益一并生效。

实测（2026-12-18 21:39，MI 8 前摄 1280×720）：`/camera/start` 494ms 返回，宿主命令行确认带
`--mirror --color 10,-5,0,15 --crop 5,5,0,0 --keep-last-frame --mic`；两次 `+` 后 `zoom` 从 1.13 → 1.20，
`t` 后 `torch=1`，`color 0,10,0,-20` 后状态行同步；`GET /camera/frame` 41 KB JPEG 正常。

## Wi-Fi 连接（无线调试）

`wifi.rs`（对齐上游 `wifi.rs` 的 `switch_from_cable` / `pair` / `disconnect`）：

- `GET /wifi/status` → `{mode: usb|wifi, serial, wlanIp, target: "<ip>:5555>"}`；`wlanIp` 依次试 `ip` / `ifconfig wlan0` / `getprop dhcp.wlan0.ipaddress`（LineageOS 没有 `ip` 命令）。
- `POST /wifi/pair {"address":"192.168.1.20:37123","code":"123456"}` → `adb pair`（手机「无线调试 → 使用配对码配对设备」里的那两行）。
- `POST /wifi/enable` → `adb tcpip 5555` + 轮询 `adb connect ip:5555`，返回可用的 Wi-Fi 序列号。
- `POST /wifi/disconnect` → `adb disconnect` + `adb usb`。
- `GET /wifi/devices` → 已连着的 `ip:port` 设备。

**和上游的差异（要写清）**：Plugcam 的二维码配对依赖它在 PC 侧注册 mDNS 配对服务（手机扫码后反连 PC），
我们没实现那套 mdns server，所以配对改成「人读码填到控制台」；效果等价，少一步扫码。
另外切到 Wi-Fi 后 `--serial` 要换成 `ip:5555` 再重启 pc-server（pc-server 所有 adb 调用都绑 `-s`）。
