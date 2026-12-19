// Types and browser-hosted simulation mirroring src-tauri/src/app (Snapshot and commands).

import { decodePreviewPacket, type DirectPreviewFrame, type PreviewPacket } from "./previewGate";
import { buildCssFilterString, createSnapshotMemo, sizeForAspectTier } from "./perfCache";

export { decodePreviewPacket, type DirectPreviewFrame, type PreviewPacket };

export type UnlistenFn = () => void;

export interface Settings {
  onboardingDone: boolean;
  facing: "back" | "front";
  cameraId: string | null;
  /** 30 or 60; a lens without 60 runs at 30. */
  fps: 30 | 60;
  /** Let 60 fps come from the phone's slow-motion (high-speed) mode. */
  allowHighSpeed: boolean;
  mirror: boolean;
  rotation: 0 | 90 | 180 | 270;
  color: ColorAdjust;
  /** Percent cut off each side of the picture as shown; 0 everywhere = the whole picture. */
  crop: Crop;
  /** What the crop frame keeps: the camera frame's shape, or any shape. */
  cropAspect: CropAspect;
  bitrateMbps: number | null;
  /** The codec the phone encodes with. */
  codec: "h264" | "h265";
  /** The chosen resolution: the virtual camera's size, and the capture size when the lens has it. */
  vcamWidth: number;
  vcamHeight: number;
  launchAtLogin: boolean;
  closeToTray: boolean;
  autoStartCamera: boolean;
  micEnabled: boolean;
  micDevice: string | null;
  micGain: number;
  micSource: MicSource;
  /** `null` = same as Windows. */
  language: string | null;
  checkUpdates: boolean;
  /** The version whose "What's new" was last shown; `null` on a fresh install. */
  lastSeenVersion: string | null;
  /** The picked phone's serial or Wi-Fi id; `null` = the first ready one, USB first. */
  phone: string | null;
  /** Human name of the picked phone, shown while it is away. */
  phoneName?: string | null;
  /** Write a detailed log to a file for bug reports. */
  detailedLog: boolean;
}

/** Picture adjustments made on the PC, each from -100 to 100. */
export interface ColorAdjust {
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
}

/** The shape of the crop: `frame` fills the camera frame without bars, `free` is any shape. */
export type CropAspect = "frame" | "free";

/** The shape of the camera frame. */
export type OutputAspect = "16:9" | "4:3" | "1:1" | "9:16";

/** A resolution step, at the chosen shape. */
export interface TierOption {
  tier: 720 | 1080 | 1440 | 2160;
  /** The camera frame's size for this step. */
  size: [number, number];
  /** The lens captures this size as it is. */
  available: boolean;
}

/** A shape, at the chosen resolution. */
export interface AspectOption {
  aspect: OutputAspect;
  size: [number, number];
}

/** Percent of the shown picture cut off each side; opposite sides add up to at most 90. */
export interface Crop {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export type Status =
  | { kind: "waitingForDevice" }
  | { kind: "connecting"; serial: string }
  | { kind: "streaming"; serial: string; device: string; width: number; height: number }
  | { kind: "listening"; serial: string; device: string }
  | { kind: "reconnecting"; serial: string; attempt: number; tries: number }
  | { kind: "noPicture"; serial: string }
  | { kind: "error"; message: string }
  | { kind: "stopped" };

export type MicSource = "auto" | "mic" | "voice-recognition" | "unprocessed";
export type CableKind = "vbCable" | "voicemeeter" | "steamStreaming" | "other" | "plugcam";
export type Backend = "wasapi" | "pipeWire" | "pulseModule";
export type InstallOutcome = "installed" | "rebootRequired" | "cancelled" | "notNeeded";

export type AudioStatus =
  | { kind: "off" }
  | { kind: "starting" }
  | { kind: "live" }
  | { kind: "silent" }
  | { kind: "unsupported" }
  | { kind: "failed"; message: string }
  | { kind: "reconnecting" }
  | { kind: "deviceLost"; name: string }
  | { kind: "cableBusy"; app: string };

export type MicInstall =
  | { kind: "idle" }
  | { kind: "installing" }
  | { kind: "rebootRequired" }
  | { kind: "failed"; message: string };

export interface MicDevice {
  id: string;
  name: string;
  appName: string;
  kind: CableKind;
}

export interface MicView {
  supported: boolean;
  status: AudioStatus;
  device: MicDevice | null;
  devices: MicDevice[];
  backend: Backend | null;
  install: MicInstall;
}

export interface MicLevel {
  rms: number;
  peak: number;
  hot: boolean;
}

export interface DeviceView {
  serial: string;
  model: string;
  name: string | null;
  wifi: boolean;
  /** adb's own word: `device` when ready; also `unauthorized`, `offline`, `no permissions` (Linux, missing udev rules). */
  state: string;
  /** The phone's Android version when it is too old for camera capture (before 12). */
  oldAndroid: string | null;
}

/** A phone remembered for Wi-Fi. */
export interface WifiPhoneView {
  id: string;
  name: string | null;
  /** The serial it is connected under, when it is connected. */
  serial: string | null;
  /** Switched over from the cable: not encrypted, gone after the phone restarts. */
  plain: boolean;
  /** Whether the user's explicit phone pick (`settings.phone`) resolves to this Wi-Fi phone. */
  picked: boolean;
}

export interface CameraView {
  id: string;
  facing: string;
  megapixels: number;
  zoomMin: number | null;
  zoomMax: number | null;
}

export interface CaptureMode {
  size: [number, number];
  fps: number;
  highSpeed: boolean;
}

export interface FpsOption {
  /** The setting: 30 or 60. */
  value: number;
  /** What the phone is asked for (120 in high-speed). */
  fps: number;
  highSpeed: boolean;
}

export type Notice =
  | { kind: "lensHidden"; id: string }
  | { kind: "startFailed"; message: string }
  | { kind: "sizeChanged"; width: number; height: number };

/** The maker of a phone seen on the USB bus; a hint for the setup wizard. */
export type UsbPhoneBrand = "samsung" | "xiaomi" | "google" | "onePlus" | "motorola" | "huawei" | "sony";

/** The system Plugcam runs on; a few texts and setup steps differ. */
export type Os = "windows" | "linux";

/** Why the Windows 11 camera cannot be switched on from this copy of Plugcam. */
export type Win11CameraBlocked = "portable" | "userInstall";

/** What went wrong with the Windows 11 camera, until the next attempt. */
export type Win11CameraError =
  /** Windows refused the camera: its camera privacy setting is off. */
  | { kind: "privacyDenied" }
  | { kind: "activationFailed"; detail: string }
  | { kind: "switchFailed"; detail: string };

/** The Windows 11 camera setting. */
export interface Win11CameraState {
  /** The machine-wide camera mode is the Windows 11 (Media Foundation) camera. */
  on: boolean;
  /** The administrator prompt or the registration is in progress. */
  switching: boolean;
  blocked: Win11CameraBlocked | null;
  error: Win11CameraError | null;
}

export interface Snapshot {
  settings: Settings;
  cameraOn: boolean;
  /** The camera stays on but apps see a neutral slate instead of the picture; the microphone is untouched. */
  videoPaused: boolean;
  /** Monotonic preview generation; bumps on every preview clear so delayed pre-pause JPEGs are dropped. */
  previewGeneration: number;
  micOn: boolean;
  mic: MicView;
  status: Status | null;
  device: DeviceView | null;
  cameras: CameraView[];
  /** Ids of the active phone's lenses hidden after they gave no picture. */
  hiddenCameras: string[];
  selectedCamera: string | null;
  /** The chosen shape of the camera frame. */
  outputAspect: OutputAspect;
  /** The resolution steps at that shape. */
  tiers: TierOption[];
  /** The shapes at the chosen resolution. */
  aspects: AspectOption[];
  /** The lens captures less than the camera frame's size, so the picture is scaled up. */
  upscaled: boolean;
  /** Frame rates offered at the chosen resolution. */
  fpsOptions: FpsOption[];
  /** What the phone is asked for, once its lens list is known. */
  capture: CaptureMode | null;
  /** At the chosen resolution, 60 fps on this lens comes only from high-speed, behind a setting. */
  highSpeedOffered: boolean;
  /** This PC can decode H.265, so the settings show the codec picker. */
  hevc: boolean;
  torch: boolean;
  fps: number;
  /** Bits per second the phone streams at; 0 when not streaming. */
  bitrate: number;
  /** Peak relative Wi-Fi frame delay over 5 s, rounded to 10 ms. The best-frame baseline allows
   * 1 ms/s of clock drift, so this is not absolute glass-to-glass latency. Null over USB or
   * before the first period completes. */
  lagMs: number | null;
  /** Every phone adb lists. */
  devices: DeviceView[];
  wifiPhones: WifiPhoneView[];
  /** Whether `settings.phone` refers to a Wi-Fi phone (`false` when automatic or USB). */
  pickedWifi: boolean;
  /** As the phone last reported it. */
  zoom: number;
  zoomRange: [number, number] | null;
  problem: string | null;
  notice: Notice | null;
  /** Running from a portable folder rather than installed. */
  portable: boolean;
  /** Portable only: "Plugcam Camera" still has to be added to Windows. */
  cameraMissing: boolean;
  /** The Windows 11 camera setting; absent on Windows 10 and Linux. */
  win11Camera?: Win11CameraState | null;
  mica: boolean;
  os: Os;
  /** A phone's maker seen over USB while no phone works yet; only looked up with the window open. */
  usbVendor: UsbPhoneBrand | null;
  /** The language in use. */
  language: string;
  /** What "same as the system" resolves to. */
  systemLanguage: string;
}

export type UpdatePhase = "idle" | "checking" | "upToDate" | "available" | "downloading" | "installing" | "error";

export interface UpdateView {
  phase: UpdatePhase;
  /** The newer version, once one was found. */
  version: string | null;
  /** Its release notes (Markdown). */
  notes: string | null;
  /** 0..1 while downloading, when the size is known. */
  progress: number | null;
  error: string | null;
  portable: boolean;
  /** Notify-only (Linux): "Download" opens the releases page instead of installing. */
  manual: boolean;
}

export const REPO_URL = "https://github.com/Qwinty/plugcam";

// ---------------------------------------------------------------------------
// In-memory browser backend simulating Plugcam host + virtual camera/mic
// ---------------------------------------------------------------------------

const DEFAULT_DEVICES: DeviceView[] = [
  {
    serial: "usb-oneplus-11r",
    model: "OnePlus 11R",
    name: "OnePlus 11R",
    wifi: false,
    state: "device",
    oldAndroid: null,
  },
];

const DEFAULT_CAMERAS: CameraView[] = [
  { id: "0", facing: "back", megapixels: 50, zoomMin: 1, zoomMax: 8 },
  { id: "2", facing: "back", megapixels: 8, zoomMin: 0.6, zoomMax: 4 },
  { id: "1", facing: "front", megapixels: 16, zoomMin: 1, zoomMax: 2 },
];

const DEFAULT_MIC_DEVICE: MicDevice = {
  id: "vbcable-1",
  name: "CABLE Input (VB-Audio Virtual Cable)",
  appName: "CABLE Output",
  kind: "vbCable",
};

const ASPECT_RATIOS: Record<OutputAspect, [number, number]> = {
  "16:9": [16, 9],
  "4:3": [4, 3],
  "1:1": [1, 1],
  "9:16": [9, 16],
};

function sizeForTier(aspect: OutputAspect, tier: 720 | 1080 | 1440 | 2160): [number, number] {
  return sizeForAspectTier(ASPECT_RATIOS, aspect, tier);
}

function detectAspect(w: number, h: number): OutputAspect {
  const r = w / Math.max(1, h);
  if (Math.abs(r - 16 / 9) < 0.05) return "16:9";
  if (Math.abs(r - 4 / 3) < 0.05) return "4:3";
  if (Math.abs(r - 1) < 0.05) return "1:1";
  return "9:16";
}

function detectTier(w: number, h: number): 720 | 1080 | 1440 | 2160 {
  const m = Math.min(w, h);
  if (m >= 2000) return 2160;
  if (m >= 1400) return 1440;
  if (m >= 1000) return 1080;
  return 720;
}

const stateListeners = new Set<(s: Snapshot) => void>();
const updateListeners = new Set<(u: UpdateView) => void>();
const previewClearListeners = new Set<(gen: number) => void>();
const previewFrameListeners = new Set<(pkt: PreviewPacket) => void>();
const directPreviewListeners = new Set<(frame: DirectPreviewFrame) => void>();
const micLevelListeners = new Set<(lvl: MicLevel) => void>();
const snapMemo = createSnapshotMemo();

let cropPreviewActive = false;
let previewActive = true;
let previewTargetWidth = 960;
let previewRaf = 0;
let previewFallbackTimer: ReturnType<typeof setInterval> | null = null;
let micTimer: ReturnType<typeof setInterval> | null = null;
let qrTimer: ReturnType<typeof setTimeout> | null = null;
let qrReject: ((reason?: unknown) => void) | null = null;
let cachedQrSvg: string | null = null;

const browserLang = typeof navigator !== "undefined" ? (navigator.language.startsWith("zh") ? "zh-CN" : navigator.language.split("-")[0]) : "en";
const systemLang = ["en", "de", "es", "fr", "it", "pl", "pt-BR", "tr", "uk", "ru", "ja", "ko", "zh-CN"].includes(browserLang)
  ? browserLang
  : "en";

let currentSettings: Settings = {
  onboardingDone: true,
  facing: "back",
  cameraId: null,
  fps: 30,
  allowHighSpeed: false,
  mirror: false,
  rotation: 0,
  color: { brightness: 0, contrast: 0, saturation: 0, warmth: 0 },
  crop: { left: 0, right: 0, top: 0, bottom: 0 },
  cropAspect: "frame",
  bitrateMbps: null,
  codec: "h264",
  vcamWidth: 1920,
  vcamHeight: 1080,
  launchAtLogin: false,
  closeToTray: true,
  autoStartCamera: false,
  micEnabled: false,
  micDevice: DEFAULT_MIC_DEVICE.id,
  micGain: 100,
  micSource: "auto",
  language: null,
  checkUpdates: true,
  lastSeenVersion: "0.5.0",
  phone: null,
  phoneName: null,
  detailedLog: false,
};

let currentUpdate: UpdateView = {
  phase: "idle",
  version: null,
  notes: null,
  progress: null,
  error: null,
  portable: false,
  manual: false,
};

let currentState: {
  cameraOn: boolean;
  videoPaused: boolean;
  previewGeneration: number;
  micOn: boolean;
  devices: DeviceView[];
  wifiPhones: WifiPhoneView[];
  hiddenCameras: string[];
  torch: boolean;
  zoom: number;
  notice: Notice | null;
  cameraMissing: boolean;
  win11On: boolean;
} = {
  cameraOn: true,
  videoPaused: false,
  previewGeneration: 1,
  micOn: false,
  devices: [...DEFAULT_DEVICES],
  wifiPhones: [
    { id: "wifi-pixel-8", name: "Pixel 8 Pro", serial: null, plain: false, picked: false },
  ],
  hiddenCameras: [],
  torch: false,
  zoom: 1,
  notice: null,
  cameraMissing: false,
  win11On: false,
};

function resolveDevice(): DeviceView | null {
  if (currentSettings.phone) {
    const picked = currentState.devices.find((d) => d.serial === currentSettings.phone);
    if (picked) return picked;
    return null;
  }
  return currentState.devices.find((d) => d.state === "device") ?? currentState.devices[0] ?? null;
}

function resolveSelectedCamera(): CameraView | null {
  const facingCams = DEFAULT_CAMERAS.filter(
    (c) => c.facing === currentSettings.facing && !currentState.hiddenCameras.includes(c.id),
  );
  if (currentSettings.cameraId) {
    const hit = facingCams.find((c) => c.id === currentSettings.cameraId);
    if (hit) return hit;
  }
  return facingCams[0] ?? null;
}

function buildSnapshot(): Snapshot {
  const device = resolveDevice();
  const cam = resolveSelectedCamera();
  const aspect = detectAspect(currentSettings.vcamWidth, currentSettings.vcamHeight);
  const tier = detectTier(currentSettings.vcamWidth, currentSettings.vcamHeight);
  const tiers = snapMemo.getTiers(`${aspect}|${currentSettings.facing}`, () =>
    ([720, 1080, 1440, 2160] as const).map((t) => ({
      tier: t,
      size: sizeForTier(aspect, t),
      available: t <= 1440 || currentSettings.facing === "back",
    })),
  );
  const aspects = snapMemo.getAspects(String(tier), () =>
    (["16:9", "4:3", "1:1", "9:16"] as const).map((a) => ({
      aspect: a,
      size: sizeForTier(a, tier),
    })),
  );

  const can60 = currentSettings.allowHighSpeed || tier <= 1080;
  const fpsOptions = snapMemo.getFpsOptions(
    `${can60 ? 1 : 0}|${currentSettings.allowHighSpeed && tier > 1080 ? 1 : 0}`,
    () => {
      const opts: FpsOption[] = [{ value: 30, fps: 30, highSpeed: false }];
      if (can60) {
        opts.push({
          value: 60,
          fps: currentSettings.allowHighSpeed && tier > 1080 ? 120 : 60,
          highSpeed: currentSettings.allowHighSpeed && tier > 1080,
        });
      }
      return opts;
    },
  );
  const activeFps = currentSettings.fps === 60 && can60 ? 60 : 30;
  const streaming = currentState.cameraOn && device?.state === "device";
  let status: Status | null = null;
  if (streaming) {
    status = {
      kind: "streaming",
      serial: device.serial,
      device: device.name ?? device.model,
      width: currentSettings.vcamWidth,
      height: currentSettings.vcamHeight,
    };
  } else if (currentState.micOn && device?.state === "device") {
    status = {
      kind: "listening",
      serial: device.serial,
      device: device.name ?? device.model,
    };
  } else {
    status = { kind: "stopped" };
  }

  const zoomMin = cam?.zoomMin ?? 1;
  const zoomMax = cam?.zoomMax ?? 5;
  const pickedWifi = currentState.wifiPhones.some((p) => p.picked);
  const hiddenKey = currentState.hiddenCameras.join(",");
  const cameras = snapMemo.getCameras(hiddenKey, () =>
    DEFAULT_CAMERAS.filter((c) => !currentState.hiddenCameras.includes(c.id)),
  );
  const hiddenCameras = snapMemo.getHiddenCopy(hiddenKey, () => [...currentState.hiddenCameras]);

  return {
    settings: { ...currentSettings, color: { ...currentSettings.color }, crop: { ...currentSettings.crop } },
    cameraOn: currentState.cameraOn,
    videoPaused: currentState.videoPaused,
    previewGeneration: currentState.previewGeneration,
    micOn: currentState.micOn,
    mic: {
      supported: true,
      status: currentState.micOn ? { kind: "live" } : { kind: "off" },
      device: DEFAULT_MIC_DEVICE,
      devices: [DEFAULT_MIC_DEVICE],
      backend: "wasapi",
      install: { kind: "idle" },
    },
    status,
    device,
    cameras,
    hiddenCameras,
    selectedCamera: cam?.id ?? null,
    outputAspect: aspect,
    tiers,
    aspects,
    upscaled: false,
    fpsOptions,
    capture: cam ? { size: [currentSettings.vcamWidth, currentSettings.vcamHeight], fps: activeFps, highSpeed: false } : null,
    highSpeedOffered: true,
    hevc: true,
    torch: currentState.torch,
    fps: streaming && !currentState.videoPaused ? activeFps : 0,
    bitrate: streaming && !currentState.videoPaused ? (currentSettings.bitrateMbps ?? 12) * 1_000_000 : 0,
    lagMs: streaming && device?.wifi ? 18 : null,
    devices: currentState.devices,
    wifiPhones: currentState.wifiPhones,
    pickedWifi,
    zoom: Math.min(zoomMax, Math.max(zoomMin, currentState.zoom)),
    zoomRange: [zoomMin, zoomMax],
    problem: null,
    notice: currentState.notice,
    portable: false,
    cameraMissing: currentState.cameraMissing,
    win11Camera: {
      on: currentState.win11On,
      switching: false,
      blocked: null,
      error: null,
    },
    mica: false,
    os: "windows",
    usbVendor: null,
    language: currentSettings.language ?? systemLang,
    systemLanguage: systemLang,
  };
}

function emitSnapshot() {
  const snap = buildSnapshot();
  for (const cb of stateListeners) cb(snap);
}

function emitUpdate() {
  const u = { ...currentUpdate };
  for (const cb of updateListeners) cb(u);
}

function emitPreviewClear() {
  currentState.previewGeneration += 1;
  for (const cb of previewClearListeners) cb(currentState.previewGeneration);
}

// Pre-rendered layer caches + direct zero-copy frame synthesis (eliminates per-frame gradients, text & JPEG roundtrips)
let simCanvas: HTMLCanvasElement | null = null;
let simCtx: CanvasRenderingContext2D | null = null;
let bgLayer: HTMLCanvasElement | null = null;
let bgKey = "";
let orb1Layer: HTMLCanvasElement | null = null;
let orb2Layer: HTMLCanvasElement | null = null;
let orbKey = "";
let torchLayer: HTMLCanvasElement | null = null;
let torchKey = "";
let gridLayer: HTMLCanvasElement | null = null;
let gridKey = "";
let hudLayer: HTMLCanvasElement | null = null;
let hudKey = "";
let lastColorRef: ColorAdjust | null = null;
let cachedCssFilter = "none";

let frameSeq = 0;
let encodingFrame = false;
let lastFrameAt = 0;

function makeLayer(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function ensureBgLayer(w: number, h: number, facing: "back" | "front"): HTMLCanvasElement {
  const key = `${w}x${h}|${facing}`;
  if (bgLayer && bgKey === key) return bgLayer;
  const [c, ctx] = bgLayer ? [bgLayer, bgLayer.getContext("2d")!] : makeLayer(w, h);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const bg = ctx.createLinearGradient(0, 0, w, h);
  if (facing === "front") {
    bg.addColorStop(0, "#1c2838");
    bg.addColorStop(0.55, "#243b55");
    bg.addColorStop(1, "#141e30");
  } else {
    bg.addColorStop(0, "#141a24");
    bg.addColorStop(0.55, "#1f2c3d");
    bg.addColorStop(1, "#111822");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  bgLayer = c;
  bgKey = key;
  return c;
}

function ensureOrbLayers(w: number): { orb1: HTMLCanvasElement; r1: number; orb2: HTMLCanvasElement; r2: number } {
  const r1 = Math.max(32, Math.round(w * 0.35));
  const r2 = Math.max(24, Math.round(w * 0.28));
  const key = `${r1}|${r2}`;
  if (orb1Layer && orb2Layer && orbKey === key) return { orb1: orb1Layer, r1, orb2: orb2Layer, r2 };

  const [c1, x1] = orb1Layer ? [orb1Layer, orb1Layer.getContext("2d")!] : makeLayer(r1 * 2, r1 * 2);
  c1.width = r1 * 2;
  c1.height = r1 * 2;
  const g1 = x1.createRadialGradient(r1, r1, 10, r1, r1, r1);
  g1.addColorStop(0, "rgba(96, 205, 255, 0.35)");
  g1.addColorStop(1, "rgba(96, 205, 255, 0)");
  x1.clearRect(0, 0, c1.width, c1.height);
  x1.fillStyle = g1;
  x1.fillRect(0, 0, c1.width, c1.height);

  const [c2, x2] = orb2Layer ? [orb2Layer, orb2Layer.getContext("2d")!] : makeLayer(r2 * 2, r2 * 2);
  c2.width = r2 * 2;
  c2.height = r2 * 2;
  const g2 = x2.createRadialGradient(r2, r2, 10, r2, r2, r2);
  g2.addColorStop(0, "rgba(242, 201, 122, 0.28)");
  g2.addColorStop(1, "rgba(242, 201, 122, 0)");
  x2.clearRect(0, 0, c2.width, c2.height);
  x2.fillStyle = g2;
  x2.fillRect(0, 0, c2.width, c2.height);

  orb1Layer = c1;
  orb2Layer = c2;
  orbKey = key;
  return { orb1: c1, r1, orb2: c2, r2 };
}

function ensureTorchLayer(w: number, h: number): HTMLCanvasElement {
  const key = `${w}x${h}`;
  if (torchLayer && torchKey === key) return torchLayer;
  const [c, ctx] = torchLayer ? [torchLayer, torchLayer.getContext("2d")!] : makeLayer(w, h);
  c.width = w;
  c.height = h;
  const cx = w / 2;
  const cy = h * 0.4;
  const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, w * 0.55);
  grad.addColorStop(0, "rgba(255, 245, 200, 0.42)");
  grad.addColorStop(1, "rgba(255, 245, 200, 0)");
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  torchLayer = c;
  torchKey = key;
  return c;
}

function ensureGridLayer(w: number, h: number): HTMLCanvasElement {
  const key = `${w}x${h}`;
  if (gridLayer && gridKey === key) return gridLayer;
  const [c, ctx] = gridLayer ? [gridLayer, gridLayer.getContext("2d")!] : makeLayer(w, h);
  c.width = w;
  c.height = h;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w / 3, 0);
  ctx.lineTo(w / 3, h);
  ctx.moveTo((w * 2) / 3, 0);
  ctx.lineTo((w * 2) / 3, h);
  ctx.moveTo(0, h / 3);
  ctx.lineTo(w, h / 3);
  ctx.moveTo(0, (h * 2) / 3);
  ctx.lineTo(w, (h * 2) / 3);
  ctx.stroke();
  gridLayer = c;
  gridKey = key;
  return c;
}

function ensureHudLayer(
  w: number,
  h: number,
  devName: string,
  lensTag: string,
  baseW: number,
  baseH: number,
  zoomVal: number,
): HTMLCanvasElement {
  const zoomStr = zoomVal.toFixed(1);
  const key = `${w}x${h}|${devName}|${lensTag}|${baseW}x${baseH}|${zoomStr}`;
  if (hudLayer && hudKey === key) return hudLayer;
  const [c, ctx] = hudLayer ? [hudLayer, hudLayer.getContext("2d")!] : makeLayer(w, h);
  c.width = w;
  c.height = h;
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.font = `600 ${Math.max(14, Math.round(h * 0.045))}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(`${devName}  •  ${lensTag}`, w / 2, h / 2 - Math.round(h * 0.04));
  ctx.fillStyle = "rgba(255,255,255,0.62)";
  ctx.font = `500 ${Math.max(11, Math.round(h * 0.03))}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(`${baseW} × ${baseH}  •  ${zoomStr}×`, w / 2, h / 2 + Math.round(h * 0.04));
  hudLayer = c;
  hudKey = key;
  return c;
}

function encodeTaggedJpeg(gen: number, jpeg: ArrayBuffer): ArrayBuffer {
  const out = new Uint8Array(12 + jpeg.byteLength);
  out[0] = 0x50; // P
  out[1] = 0x47; // G
  out[2] = 0x45; // E
  out[3] = 0x4e; // N
  new DataView(out.buffer).setBigUint64(4, BigInt(gen), true);
  out.set(new Uint8Array(jpeg), 12);
  return out.buffer;
}

function drawPreviewFrame() {
  if (
    !previewActive ||
    (directPreviewListeners.size === 0 && previewFrameListeners.size === 0) ||
    !currentState.cameraOn ||
    currentState.videoPaused ||
    typeof document === "undefined"
  ) {
    return;
  }
  const dev = resolveDevice();
  if (!dev || dev.state !== "device") return;

  const baseW = currentSettings.vcamWidth;
  const baseH = currentSettings.vcamHeight;
  const targetW = Math.max(320, Math.min(960, previewTargetWidth || 640));
  const targetH = Math.max(180, Math.round((targetW * baseH) / Math.max(1, baseW)));

  if (!simCanvas) {
    simCanvas = document.createElement("canvas");
    simCtx = simCanvas.getContext("2d", { alpha: false });
  }
  if (!simCanvas || !simCtx) return;

  if (simCanvas.width !== targetW || simCanvas.height !== targetH) {
    simCanvas.width = targetW;
    simCanvas.height = targetH;
  }

  const ctx = simCtx;
  const tSec = (frameSeq++ % 3600) / 30;
  if (lastColorRef !== currentSettings.color) {
    cachedCssFilter = buildCssFilterString(currentSettings.color);
    lastColorRef = currentSettings.color;
  }

  const hasTransform =
    currentSettings.mirror ||
    currentSettings.rotation !== 0 ||
    currentState.zoom !== 1 ||
    (!cropPreviewActive &&
      (currentSettings.crop.left !== 0 ||
        currentSettings.crop.right !== 0 ||
        currentSettings.crop.top !== 0 ||
        currentSettings.crop.bottom !== 0));

  ctx.save();
  if (cachedCssFilter !== "none") ctx.filter = cachedCssFilter;

  if (hasTransform) {
    ctx.fillStyle = "#111822";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.translate(targetW / 2, targetH / 2);
    if (currentSettings.mirror) ctx.scale(-1, 1);
    if (currentSettings.rotation) ctx.rotate((currentSettings.rotation * Math.PI) / 180);

    const zoomScale = Math.max(0.5, currentState.zoom);
    const crop = cropPreviewActive ? { left: 0, right: 0, top: 0, bottom: 0 } : currentSettings.crop;
    const keptW = Math.max(0.1, 1 - (crop.left + crop.right) / 100);
    const keptH = Math.max(0.1, 1 - (crop.top + crop.bottom) / 100);
    const cropScale = 1 / Math.min(keptW, keptH);
    const totalScale = zoomScale * cropScale;
    ctx.scale(totalScale, totalScale);
    ctx.translate(-targetW / 2, -targetH / 2);
  }

  // Fast pre-rendered bitmap blits (zero per-frame gradient or path construction)
  ctx.drawImage(ensureBgLayer(targetW, targetH, currentSettings.facing), 0, 0);

  if (currentState.torch && currentSettings.facing === "back") {
    ctx.drawImage(ensureTorchLayer(targetW, targetH), 0, 0);
  }

  const { orb1, r1, orb2, r2 } = ensureOrbLayers(targetW);
  const orb1X = targetW / 2 + Math.sin(tSec * 0.7) * targetW * 0.22 - r1;
  const orb1Y = targetH / 2 + Math.cos(tSec * 0.5) * targetH * 0.15 - r1;
  ctx.drawImage(orb1, orb1X, orb1Y);

  const orb2X = targetW / 2 + Math.cos(tSec * 0.45) * targetW * 0.26 - r2;
  const orb2Y = targetH / 2 + Math.sin(tSec * 0.65) * targetH * 0.18 - r2;
  ctx.drawImage(orb2, orb2X, orb2Y);

  ctx.drawImage(ensureGridLayer(targetW, targetH), 0, 0);
  ctx.restore();

  const lensTag =
    currentSettings.facing === "front"
      ? "Front Lens · 16 MP"
      : currentSettings.cameraId === "2"
        ? "Wide Lens · 8 MP"
        : "Main Lens · 50 MP";
  ctx.drawImage(
    ensureHudLayer(targetW, targetH, dev.name ?? dev.model, lensTag, baseW, baseH, currentState.zoom),
    0,
    0,
  );

  const gen = currentState.previewGeneration;

  // Fast zero-copy path for local canvas consumers (0 JPEG encode/decode, 0 Blobs)
  if (directPreviewListeners.size > 0) {
    const directFrame: DirectPreviewFrame = { gen, source: simCanvas, width: targetW, height: targetH };
    for (const cb of directPreviewListeners) cb(directFrame);
  }

  // Optional legacy JPEG packet path only when external binary listeners exist
  if (previewFrameListeners.size > 0 && !encodingFrame) {
    encodingFrame = true;
    simCanvas.toBlob(
      async (blob) => {
        try {
          if (!blob) return;
          const buf = await blob.arrayBuffer();
          const tagged = encodeTaggedJpeg(gen, buf);
          const pkt = decodePreviewPacket(tagged);
          for (const cb of previewFrameListeners) cb(pkt);
        } finally {
          encodingFrame = false;
        }
      },
      "image/jpeg",
      0.82,
    );
  }
}

function previewTick(now: number) {
  previewRaf = 0;
  if (
    !previewActive ||
    !currentState.cameraOn ||
    currentState.videoPaused ||
    (directPreviewListeners.size === 0 && previewFrameListeners.size === 0)
  ) {
    return;
  }
  const intervalMs = currentSettings.fps === 60 ? 16 : 33;
  if (now - lastFrameAt >= intervalMs - 1) {
    lastFrameAt = now;
    drawPreviewFrame();
  }
  previewRaf = requestAnimationFrame(previewTick);
}

function ensurePreviewLoop() {
  const active =
    previewActive &&
    currentState.cameraOn &&
    !currentState.videoPaused &&
    (directPreviewListeners.size > 0 || previewFrameListeners.size > 0);
  if (!active) {
    if (previewRaf) {
      cancelAnimationFrame(previewRaf);
      previewRaf = 0;
    }
    if (previewFallbackTimer) {
      clearInterval(previewFallbackTimer);
      previewFallbackTimer = null;
    }
    return;
  }
  if (typeof requestAnimationFrame !== "undefined") {
    if (!previewRaf) {
      drawPreviewFrame();
      lastFrameAt = typeof performance !== "undefined" ? performance.now() : 0;
      previewRaf = requestAnimationFrame(previewTick);
    }
  } else if (!previewFallbackTimer) {
    drawPreviewFrame();
    previewFallbackTimer = setInterval(drawPreviewFrame, 33);
  }
}

function ensureMicLoop() {
  if (currentState.micOn && micLevelListeners.size > 0) {
    if (!micTimer) {
      let phase = 0;
      micTimer = setInterval(() => {
        phase += 0.25;
        const gainScale = currentSettings.micGain / 100;
        const base = (0.28 + 0.22 * Math.sin(phase) + 0.14 * Math.sin(phase * 2.7)) * gainScale;
        const rms = Math.max(0.02, Math.min(1, base));
        const peak = Math.max(rms, Math.min(1, rms * 1.25));
        const hot = peak > 0.92;
        for (const cb of micLevelListeners) cb({ rms, peak, hot });
      }, 60);
    }
  } else if (micTimer) {
    clearInterval(micTimer);
    micTimer = null;
  }
}

// ---------------------------------------------------------------------------
// Public API functions (drop-in replacement for @tauri-apps/api IPC calls)
// ---------------------------------------------------------------------------

export const getState = async (): Promise<Snapshot> => buildSnapshot();

export const setCamera = async (on: boolean): Promise<void> => {
  currentState.cameraOn = on;
  if (!on) {
    currentState.videoPaused = false;
    emitPreviewClear();
  }
  emitSnapshot();
  ensurePreviewLoop();
};

export const setVideoPaused = async (paused: boolean): Promise<void> => {
  currentState.videoPaused = paused;
  emitPreviewClear();
  emitSnapshot();
  ensurePreviewLoop();
};

export const setMic = async (on: boolean): Promise<void> => {
  currentState.micOn = on;
  currentSettings.micEnabled = on;
  emitSnapshot();
  ensureMicLoop();
};

export const refreshMicDevices = async (): Promise<void> => {
  emitSnapshot();
};

export const installVbCable = async (): Promise<InstallOutcome> => "notNeeded";

export const openSoundSettings = async (): Promise<void> => {};

export const updateSettings = async (patch: Partial<Settings>): Promise<void> => {
  currentSettings = { ...currentSettings, ...patch };
  if (patch.facing && patch.cameraId === undefined) {
    currentSettings.cameraId = null;
    currentState.zoom = 1;
  }
  emitSnapshot();
};

/** While the crop frame is open the preview shows the whole picture; the camera is not touched. */
export const setCropPreview = async (active: boolean): Promise<void> => {
  cropPreviewActive = active;
};

export const setTorch = async (on: boolean): Promise<void> => {
  currentState.torch = on;
  emitSnapshot();
};

export const zoom = async (zoomIn: boolean): Promise<void> => {
  const cam = resolveSelectedCamera();
  const min = cam?.zoomMin ?? 1;
  const max = cam?.zoomMax ?? 5;
  const factor = zoomIn ? 1.06 : 1 / 1.06;
  currentState.zoom = Math.round(Math.min(max, Math.max(min, currentState.zoom * factor)) * 100) / 100;
  emitSnapshot();
};

export const setZoom = async (value: number): Promise<void> => {
  const cam = resolveSelectedCamera();
  const min = cam?.zoomMin ?? 1;
  const max = cam?.zoomMax ?? 5;
  currentState.zoom = Math.min(max, Math.max(min, value));
  emitSnapshot();
};

export const dismissNotice = async (): Promise<void> => {
  currentState.notice = null;
  emitSnapshot();
};

export const showHiddenLenses = async (): Promise<void> => {
  currentState.hiddenCameras = [];
  emitSnapshot();
};

export const openUrl = async (_url: string): Promise<void> => {
  // External desktop links are intentionally suppressed in the embedded preview environment.
};

export const setPreviewActive = async (active: boolean): Promise<void> => {
  previewActive = active;
  ensurePreviewLoop();
};

/** The first-run guide is on screen: only then does the app look at the USB bus for the phone's maker. */
export const setWizardOpen = async (_open: boolean): Promise<void> => {};

/** How wide the picture is shown, in physical pixels, so no wider JPEGs are made. */
export const setPreviewWidth = async (width: number): Promise<void> => {
  previewTargetWidth = width;
};

export const setCameraRegistered = async (on: boolean): Promise<void> => {
  currentState.cameraMissing = !on;
  emitSnapshot();
};

/** One administrator prompt; resolves when the camera mode changed or the prompt was declined. */
export const setWin11Camera = async (on: boolean): Promise<void> => {
  currentState.win11On = on;
  emitSnapshot();
};

/** Creates the Windows 11 camera again after it failed to start. */
export const retryWin11Camera = async (): Promise<void> => {
  emitSnapshot();
};

export const openCameraPrivacySettings = async (): Promise<void> => {};

export const selectPhone = async (serial: string | null): Promise<void> => {
  const dev = serial ? currentState.devices.find((d) => d.serial === serial) : null;
  currentSettings.phone = serial;
  currentSettings.phoneName = dev?.name ?? dev?.model ?? null;
  currentState.wifiPhones = currentState.wifiPhones.map((p) => ({
    ...p,
    picked: p.serial !== null && p.serial === serial,
  }));
  emitSnapshot();
};

/** A new QR code for pairing over Wi-Fi, as SVG. */
export const wifiQrStart = async (): Promise<string> => {
  await wifiQrCancel();
  if (cachedQrSvg) return cachedQrSvg;
  // Deterministic crisp SVG QR pattern for ADB Wi-Fi pairing preview
  const cells = 21;
  const rects: string[] = [];
  const isFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= cells - 7) || (r >= cells - 7 && c < 7);
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      let dark = false;
      if (isFinder(r, c)) {
        const lr = r < 7 ? r : r - (cells - 7);
        const lc = c < 7 ? c : c - (cells - 7);
        dark = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else {
        dark = ((r * 7 + c * 13 + r * c) % 5) < 2;
      }
      if (dark) rects.push(`<rect x="${c + 2}" y="${r + 2}" width="1" height="1"/>`);
    }
  }
  cachedQrSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cells + 4} ${cells + 4}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${rects.join("")}</g></svg>`;
  return cachedQrSvg;
};

/** Resolves with the phone's serial once it scanned the code and paired; rejects with an error code. */
export const wifiQrWait = (): Promise<string> =>
  new Promise((_resolve, reject) => {
    qrReject = reject;
    qrTimer = setTimeout(() => {
      qrReject = null;
      reject("qrTimeout");
    }, 180_000);
  });

export const wifiQrCancel = async (): Promise<void> => {
  if (qrTimer) {
    clearTimeout(qrTimer);
    qrTimer = null;
  }
  if (qrReject) {
    const r = qrReject;
    qrReject = null;
    r("cancelled");
  }
};

export const wifiPairCode = async (_code: string, address: string | null): Promise<string> => {
  const serial = address?.trim() || "192.168.1.42:5555";
  const existing = currentState.devices.find((d) => d.serial === serial);
  if (!existing) {
    currentState.devices.push({
      serial,
      model: "Pixel 8 Pro",
      name: "Pixel 8 Pro",
      wifi: true,
      state: "device",
      oldAndroid: null,
    });
  }
  const wp = currentState.wifiPhones.find((p) => p.id === "wifi-pixel-8");
  if (wp) wp.serial = serial;
  currentSettings.phone = serial;
  currentSettings.phoneName = "Pixel 8 Pro";
  emitSnapshot();
  return serial;
};

export const wifiConnect = async (address: string): Promise<string> => wifiPairCode("000000", address);

export const wifiFromCable = async (): Promise<string> => {
  const serial = "192.168.1.24:5555";
  if (!currentState.devices.some((d) => d.serial === serial)) {
    currentState.devices.push({
      serial,
      model: "OnePlus 11R",
      name: "OnePlus 11R (Wi-Fi)",
      wifi: true,
      state: "device",
      oldAndroid: null,
    });
  }
  currentState.wifiPhones.push({
    id: `wifi-${Date.now()}`,
    name: "OnePlus 11R",
    serial,
    plain: true,
    picked: true,
  });
  currentSettings.phone = serial;
  currentSettings.phoneName = "OnePlus 11R (Wi-Fi)";
  emitSnapshot();
  return serial;
};

export const wifiForget = async (id: string): Promise<void> => {
  const target = currentState.wifiPhones.find((p) => p.id === id);
  if (target?.serial) {
    currentState.devices = currentState.devices.filter((d) => d.serial !== target.serial);
    if (currentSettings.phone === target.serial) {
      currentSettings.phone = null;
      currentSettings.phoneName = null;
    }
  }
  currentState.wifiPhones = currentState.wifiPhones.filter((p) => p.id !== id);
  emitSnapshot();
};

/** Saves a bug report to Downloads and opens the new-issue form; returns the file's path. */
export const saveReport = async (): Promise<string> => "plugcam-report-0.5.0.txt";

export const openLogFolder = async (): Promise<void> => {};

export const updateState = async (): Promise<UpdateView> => ({ ...currentUpdate });

export const checkForUpdates = async (): Promise<void> => {
  currentUpdate = { ...currentUpdate, phase: "checking", error: null };
  emitUpdate();
  setTimeout(() => {
    currentUpdate = { ...currentUpdate, phase: "upToDate", version: null, error: null };
    emitUpdate();
  }, 450);
};

/** Resolves only on failure: on success the app restarts as the new version. */
export const installUpdate = async (): Promise<void> => {};

export function onUpdate(cb: (u: UpdateView) => void): Promise<UnlistenFn> {
  updateListeners.add(cb);
  return Promise.resolve(() => {
    updateListeners.delete(cb);
  });
}

export function onState(cb: (s: Snapshot) => void): Promise<UnlistenFn> {
  stateListeners.add(cb);
  return Promise.resolve(() => {
    stateListeners.delete(cb);
  });
}

export function onPreviewClear(cb: (gen: number) => void): Promise<UnlistenFn> {
  previewClearListeners.add(cb);
  return Promise.resolve(() => {
    previewClearListeners.delete(cb);
  });
}

/** Generation-tagged JPEG frames of the preview, as raw bytes. */
export function subscribePreview(cb: (frame: PreviewPacket) => void): Promise<void> {
  previewFrameListeners.add(cb);
  ensurePreviewLoop();
  return Promise.resolve();
}

/** Zero-copy direct canvas frame subscription for browser previews (skips JPEG encode/decode). */
export function subscribeDirectPreview(cb: (frame: DirectPreviewFrame) => void): Promise<UnlistenFn> {
  directPreviewListeners.add(cb);
  ensurePreviewLoop();
  return Promise.resolve(() => {
    directPreviewListeners.delete(cb);
    ensurePreviewLoop();
  });
}

export function subscribeMicLevel(cb: (level: MicLevel) => void): () => void {
  micLevelListeners.add(cb);
  ensureMicLoop();
  return () => {
    micLevelListeners.delete(cb);
    ensureMicLoop();
  };
}
