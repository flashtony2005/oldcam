//! Head-less host used by oldcam (not an upstream file).
//!
//! Two jobs, one process:
//!   * 「手机当摄像头」: create the "Plugcam Camera" DirectShow device and keep it fed
//!     (`--vcam-size WxH`, without `--no-vcam`) so WeChat / 腾讯会议 / OBS can pick it directly.
//!   * 「手机视频」: the same pipeline, but the virtual camera is skipped (`--no-vcam`)
//!     and the raw H.264/H.265 stream is written to `--dump FILE` so the caller can
//!     wrap it into an mp4 with ffmpeg.
//!
//! Control plane: one command per line on stdin — `q` quit, `t` torch, `+`/`-` zoom,
//! `m` mirror, `r` rotate 90°. `--run-seconds N` stops by itself (smoke tests).
//! stdin closing (parent process gone / pipe closed) also stops it.
//!
//! Events on stdout are single lines `event: ...`, so a parent can watch them.

use std::io::BufRead;
use std::process::ExitCode;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::Arc;
use std::time::{Duration, Instant};

use plugcam::adb::Adb;
use plugcam::audio::{AudioBus, MeterSlot};
use plugcam::pipeline::{Pipeline, PipelineConfig, PipelineMic};
use plugcam::scrcpy::protocol::ControlMessage;
use plugcam::scrcpy::server::{self, CameraParams, Facing, MicSource};
use plugcam::preview::{PreviewEncoder, PreviewSlot};
use plugcam::vcam::VirtualCamera;
use plugcam::vmic::{self, VirtualMic};

const USAGE: &str = "\
usage: plugcam-host [options]
  --serial SERIAL        phone to use (default: first ready one)
  --camera-id ID         explicit camera id (overrides --facing)
  --facing back|front|external   (default: back)
  --size WxH             capture size (default: 1280x720)
  --fps N                capture fps (default: 30)
  --bitrate MBPS         video bit rate in Mbit/s
  --codec h264|h265      video codec (default: h264)
  --orientation DEG      0/90/180/270, rotated on the phone (used for the dumped stream)
  --rotate DEG           0/90/180/270, rotated on the PC (virtual camera path, like the GUI)
  --zoom X               initial zoom
  --mirror               mirror the picture
  --vcam-size WxH        virtual camera size (default: same as --size)
  --no-vcam              do not create the virtual camera (pure recording)
  --dump FILE            write the raw video stream (feed to ffmpeg -i)
  --preview-file FILE    keep writing the latest frame as JPEG here (live preview)
  --mic                  send the phone microphone into the virtual audio cable
  --mic-device ID        which cable to render into (default: preferred one)
  --list-mics            list the virtual audio cables and exit
  --run-seconds N        stop automatically after N seconds
  --stop-on-eof          stop when stdin closes (parent process died)
  --verbose              debug logging
  --list                 list the phone's cameras/sizes and exit";

struct Args {
    list: bool,
    serial: Option<String>,
    camera: CameraParams,
    mirror: bool,
    vcam_size: Option<(u32, u32)>,
    rotate: u16,
    no_vcam: bool,
    dump: Option<String>,
    /// 每次写最新一帧 JPEG 到这个路径（实时预览）
    preview_file: Option<String>,
    run_seconds: Option<u64>,
    stop_on_eof: bool,
    verbose: bool,
    /// 把手机麦克风灌进虚拟声卡（VB-Cable），会议软件就能选它当麦克风
    mic: bool,
    mic_device: Option<String>,
    list_mics: bool,
}

fn parse_size(s: &str) -> Result<(u32, u32), String> {
    let (w, h) = s.split_once('x').ok_or_else(|| format!("size must be WxH, got {s}"))?;
    Ok((
        w.trim().parse().map_err(|_| format!("bad width in {s}"))?,
        h.trim().parse().map_err(|_| format!("bad height in {s}"))?,
    ))
}

fn parse_args() -> Result<Args, String> {
    let mut a = Args {
        list: false,
        serial: None,
        camera: CameraParams { size: Some((1280, 720)), ..Default::default() },
        mirror: false,
        vcam_size: None,
        rotate: 0,
        no_vcam: false,
        dump: None,
        preview_file: None,
        run_seconds: None,
        stop_on_eof: false,
        verbose: false,
        mic: false,
        mic_device: None,
        list_mics: false,
    };
    let mut it = std::env::args().skip(1);
    while let Some(flag) = it.next() {
        let mut value = || it.next().ok_or_else(|| format!("{flag} needs a value"));
        match flag.as_str() {
            "--list" => a.list = true,
            "--list-mics" => a.list_mics = true,
            "--mic" => a.mic = true,
            "--mic-device" => a.mic_device = Some(value()?),
            "--serial" => a.serial = Some(value()?),
            "--camera-id" => a.camera.camera_id = Some(value()?),
            "--facing" => {
                a.camera.facing = Some(match value()?.as_str() {
                    "back" => Facing::Back,
                    "front" => Facing::Front,
                    "external" => Facing::External,
                    other => return Err(format!("unknown facing {other}")),
                })
            }
            "--size" => a.camera.size = Some(parse_size(&value()?)?),
            "--fps" => a.camera.fps = value()?.parse().map_err(|_| "bad --fps")?,
            "--bitrate" => {
                let mbps: f32 = value()?.parse().map_err(|_| "bad --bitrate")?;
                a.camera.bit_rate = Some((mbps * 1_000_000.0) as u32);
            }
            "--codec" => {
                a.camera.codec = match value()?.as_str() {
                    "h264" => plugcam::scrcpy::protocol::Codec::H264,
                    "h265" => plugcam::scrcpy::protocol::Codec::H265,
                    _ => return Err("--codec must be h264 or h265".into()),
                }
            }
            "--orientation" => {
                a.camera.orientation = match value()?.as_str() {
                    "0" => 0,
                    "90" => 90,
                    "180" => 180,
                    "270" => 270,
                    _ => return Err("--orientation must be 0/90/180/270".into()),
                }
            }
            "--zoom" => a.camera.zoom = Some(value()?.parse().map_err(|_| "bad --zoom")?),
            "--mirror" => a.mirror = true,
            "--rotate" => {
                a.rotate = match value()?.as_str() {
                    "0" => 0,
                    "90" => 90,
                    "180" => 180,
                    "270" => 270,
                    other => return Err(format!("unknown --rotate {other}")),
                }
            }
            "--vcam-size" => a.vcam_size = Some(parse_size(&value()?)?),
            "--no-vcam" => a.no_vcam = true,
            "--dump" => a.dump = Some(value()?),
            "--preview-file" => a.preview_file = Some(value()?),
            "--run-seconds" => a.run_seconds = Some(value()?.parse().map_err(|_| "bad --run-seconds")?),
            "--stop-on-eof" => a.stop_on_eof = true,
            "--verbose" => a.verbose = true,
            "-h" | "--help" => return Err(USAGE.into()),
            other => return Err(format!("unknown option {other}\n{USAGE}")),
        }
    }
    Ok(a)
}

fn main() -> ExitCode {
    let args = match parse_args() {
        Ok(a) => a,
        Err(e) => {
            eprintln!("{e}");
            return ExitCode::from(2);
        }
    };
    env_logger::Builder::new()
        .filter_level(if args.verbose { log::LevelFilter::Debug } else { log::LevelFilter::Warn })
        .format_timestamp_millis()
        .init();
    match run(args) {
        Ok(code) => ExitCode::from(code),
        Err(e) => {
            println!("event: error {e}");
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}

fn run(args: Args) -> Result<u8, String> {
    if args.list_mics {
        if !vmic::supported() {
            println!("event: 本平台不支持虚拟麦克风");
            return Ok(0);
        }
        for d in vmic::devices() {
            println!("mic\t{}\t{}\t{:?}", d.id, d.name, d.kind);
        }
        return Ok(0);
    }

    let adb = Adb::locate().map_err(|e| e.to_string())?;
    let server_file = server::server_file().map_err(|e| e.to_string())?;

    if args.list {
        let devices = adb.devices().map_err(|e| e.to_string())?;
        let device = devices
            .iter()
            .find(|d| d.is_ready() && args.serial.as_ref().is_none_or(|s| s == &d.serial))
            .ok_or("no phone connected")?;
        println!("{}", server::list_cameras(&adb, &device.serial, &server_file).map_err(|e| e.to_string())?);
        return Ok(0);
    }

    let size = args.camera.size.unwrap_or((1280, 720));
    let vcam = if args.no_vcam {
        None
    } else {
        let target = plugcam::vcam::locate().map_err(|e| e.to_string())?;
        // 竖向采集（旋转 90/270）时输出是 720x1280，虚拟摄像头也要竖向，否则会留黑边。
        let mut vs = args.vcam_size.unwrap_or(size);
        if (args.camera.orientation as i32 + args.rotate as i32) % 180 == 90 {
            vs = (vs.1, vs.0);
        }
        let v = VirtualCamera::create(&target, vs.0, vs.1).map_err(|e| format!("虚拟摄像头创建失败: {e}"))?;
        println!("event: vcam {}x{}", v.width(), v.height());
        Some(v)
    };
    if let Some(d) = &args.dump {
        println!("event: dump {d}");
    }

    // 「预览」：和 Plugcam GUI 用同一套 PreviewSlot —— pipeline 每帧把画面丢进来，
    // 这里再缩放到 960 宽、编码成 JPEG 写到 --preview-file，交给 pc-server 的 /camera/frame 分发。
    let preview = args.preview_file.as_ref().map(|_| {
        let slot = Arc::new(PreviewSlot::default());
        slot.set_enabled(true);
        slot
    });
    if let Some(p) = &args.preview_file {
        println!("event: preview {p}");
    }
    let preview_done = Arc::new(AtomicBool::new(false));

    // 「手机麦克风 → 虚拟麦克风」：和 Plugcam GUI 同一条链路 —— 手机侧的 mic 流进 AudioBus，
    // VirtualMic 再把 AudioBus 渲染进虚拟声卡（VB-Cable 的 CABLE Input）。会议/录音软件那边
    // 选「CABLE Output」就能听到手机麦克风。
    let mut _mic_guard: Option<VirtualMic> = None;
    let mic = if args.mic {
        if !vmic::supported() {
            println!("event: warn 本平台不支持虚拟麦克风，忽略 --mic");
            None
        } else {
            let devs = vmic::devices();
            let chosen = match &args.mic_device {
                Some(id) => devs.iter().find(|d| &d.id == id).cloned(),
                None => vmic::preferred(&devs).cloned(),
            };
            if chosen.is_none() {
                println!("event: warn 没找到虚拟声卡（装一次 VB-Cable 即可），手机麦克风不可用");
                None
            } else {
                let id = chosen.as_ref().map(|d| d.id.clone());
                let bus = AudioBus::new(MeterSlot::new());
                match VirtualMic::open(id.as_deref(), bus.clone()) {
                    Ok(mic) => {
                        println!(
                            "event: mic {} backend={:?} latency={:.0}ms",
                            mic.device().name,
                            mic.backend(),
                            mic.latency_ms()
                        );
                        _mic_guard = Some(mic);
                        Some(PipelineMic {
                            source: MicSource::Auto,
                            bus,
                            on_audio: Arc::new(|_: plugcam::pipeline::AudioStatus| {}),
                        })
                    }
                    Err(err) => {
                        println!("event: warn 虚拟麦克风打开失败: {err}");
                        None
                    }
                }
            }
        }
    } else {
        None
    };

    let pipeline = Pipeline::start(
        PipelineConfig {
            adb,
            server_file,
            serial: args.serial.clone(),
            expected_hw: Default::default(),
            params: Some(args.camera.clone()),
            manual_bitrate: args.camera.bit_rate,
            mic,
            keep_last_frame: false,
            video_paused: false,
            mirror: args.mirror,
            rotation: args.rotate,
            color: Default::default(),
            crop: Default::default(),
            dump: args.dump.as_ref().map(std::path::PathBuf::from),
            preview: preview.clone(),
            on_zoom: None,
            on_serial: None,
            wanted: None,
        },
        vcam,
        |_| {},
    );
    println!("event: running {}x{} @{}fps", size.0, size.1, args.camera.fps);

    // 预览写盘线程：take 拿最新一帧（落不到 40fps 的重复帧会被 slot 丢掉），编码后原子替换文件。
    if let (Some(slot), Some(path)) = (preview.clone(), args.preview_file.clone()) {
        let done = preview_done.clone();
        std::thread::spawn(move || {
            // 预览只给控制台看个大概，480 宽足够（更小 = 编码快、网络轻，控制台不卡）
            let mut encoder = PreviewEncoder::new(480);
            let mut buf: Vec<u8> = Vec::new();
            let target = std::path::PathBuf::from(&path);
            while !done.load(Ordering::Relaxed) {
                let frame = slot.take(&mut buf, || encoder.release());
                let Some((w, h, _gen)) = frame else { break };
                let Ok(jpeg) = encoder.encode(&buf, w, h) else { continue };
                let tmp = target.with_extension("jpg.tmp");
                if std::fs::write(&tmp, &jpeg).is_ok() {
                    let _ = std::fs::rename(&tmp, &target);
                }
            }
        });
    }

    // stdin reader thread: turns lines into commands, closing stdin into a stop.
    let stop = Arc::new(AtomicBool::new(false));
    let (tx, rx) = mpsc::channel::<String>();
    let stop_rx = stop.clone();
    let stop_on_eof = args.stop_on_eof;
    // Keeps the channel alive when stdin closes: an EOF must not look like "stop",
    // otherwise a detached run (no console) would quit before the first frame.
    let _keepalive = tx.clone();
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines() {
            match line {
                Ok(l) => {
                    let l = l.trim().to_string();
                    if l == "q" {
                        break;
                    }
                    if !l.is_empty() && tx.send(l).is_err() {
                        break;
                    }
                }
                Err(_) => break,
            }
        }
        if stop_on_eof {
            stop_rx.store(true, Ordering::Relaxed);
        }
    });

    let deadline = args.run_seconds.map(|s| Instant::now() + Duration::from_secs(s));
    let mut torch = args.camera.torch;
    let mut mirror = args.mirror;
    let mut rotation = 0u16;

    while !stop.load(Ordering::Relaxed) {
        if let Some(d) = deadline {
            if Instant::now() >= d {
                break;
            }
        }
        match rx.recv_timeout(Duration::from_millis(150)) {
            Ok(cmd) => {
                let r = match cmd.as_str() {
                    "t" => {
                        torch = !torch;
                        pipeline.send_control(ControlMessage::SetTorch(torch))
                    }
                    "+" => pipeline.send_control(ControlMessage::ZoomIn),
                    "-" => pipeline.send_control(ControlMessage::ZoomOut),
                    "m" => {
                        mirror = !mirror;
                        pipeline.set_mirror(mirror);
                        Ok(())
                    }
                    "r" => {
                        rotation = (rotation + 90) % 360;
                        pipeline.set_rotation(rotation);
                        Ok(())
                    }
                    other => {
                        println!("event: unknown-command {other}");
                        Ok(())
                    }
                };
                if let Err(e) = r {
                    println!("event: warn {e}");
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
    pipeline.stop();
    preview_done.store(true, Ordering::Relaxed);
    if let Some(p) = &preview {
        p.release();
    }
    if let Some(f) = &args.preview_file {
        let _ = std::fs::remove_file(f);
    }
    println!("event: stopped");
    Ok(0)
}








