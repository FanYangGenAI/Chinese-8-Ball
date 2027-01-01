import {
  resolveRuntimeConfig,
  shotGeometry,
  type PocketId,
  type RuntimeConfig,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";
import {
  applyObservationCamera,
  defaultNaturalYawDeg,
  type ObservationMode,
  type ViewState,
} from "./camera/observation";
import { loadBrowserRuntimeConfig } from "./config/load-runtime";
import { createTableScene } from "./scene/create-scene";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import "./style.css";

const LAYOUT = {
  cue: { x: -420, y: -180 },
  object: { x: 360, y: 140 },
  pocketId: "top-right" as PocketId,
};

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("Missing #app root element.");
}

let runtime = loadBrowserRuntimeConfig();
const view: ViewState = {
  mode: "natural",
  yawDeg: defaultNaturalYawDeg(),
  eyeHeightMm: runtime.player.eyeHeightMm,
  stanceDistanceMm: runtime.player.stanceDistanceToTableEdgeMm,
  leanMm: runtime.player.forwardLeanMm,
  fovDeg: runtime.display.fovDeg,
  clothHeightMm: runtime.table.clothFromFloorMm,
};

let revealed = false;
const tableScene = createTableScene(runtime);
const initialShot = shotGeometry(
  LAYOUT.object,
  runtime.pockets.find((pocket) => pocket.id === LAYOUT.pocketId)?.aimPoint ??
    LAYOUT.object,
  runtime.table,
);
tableScene.setBalls([
  { id: "cue", ...LAYOUT.cue },
  { id: "object", ...LAYOUT.object },
  {
    id: "ghost",
    x: initialShot?.ghostCenter.x ?? LAYOUT.object.x,
    y: initialShot?.ghostCenter.y ?? LAYOUT.object.y,
  },
]);
tableScene.setGhostVisible(false);

app.innerHTML = `
  <div class="shell">
    <aside class="panel">
      <h1>自然观察瞄准</h1>
      <p class="status" id="status"></p>
      <div class="modes" id="modes"></div>
      <label class="slider"><span>眼高</span><strong id="eye-value"></strong><input id="eye" type="range" min="1400" max="1800" step="1" /></label>
      <label class="slider"><span>库边顶高</span><strong id="table-top-value"></strong><input id="table-top" type="range" min="800" max="900" step="1" /></label>
      <label class="slider"><span>台面宽度</span><strong id="width-value"></strong><input id="width" type="range" min="1200" max="1400" step="1" /></label>
      <label class="slider"><span>垂直 FOV</span><strong id="fov-value"></strong><input id="fov" type="range" min="30" max="80" step="1" /></label>
      <label class="slider"><span>站距</span><strong id="stance-value"></strong><input id="stance" type="range" min="200" max="800" step="5" /></label>
      <label class="slider"><span>观看距离</span><strong id="viewing-value"></strong><input id="viewing" type="range" min="300" max="1000" step="10" /></label>
      <button id="reveal" type="button">揭晓核对视角</button>
      <p class="hint">默认自然观察，不站到瞄准线上。拖动台面可绕台走动。瞄准线观察和俯视只在揭晓后可用。</p>
      <pre class="meta" id="meta"></pre>
    </aside>
    <div class="viewport" id="viewport"></div>
  </div>
`;

const viewport = document.querySelector<HTMLDivElement>("#viewport");
if (!viewport) {
  throw new Error("Missing viewport.");
}

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.84;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.append(renderer.domElement);

const pmrem = new THREE.PMREMGenerator(renderer);
tableScene.setEnvironment(pmrem.fromScene(new RoomEnvironment(), 0.04).texture);

const camera = new THREE.PerspectiveCamera(view.fovDeg, 1, 20, 20000);
camera.up.set(0, 0, 1);

bindControls();
resize();
render();
window.addEventListener("resize", resize);

let dragging = false;
let lastX = 0;
renderer.domElement.addEventListener("pointerdown", (event) => {
  if (view.mode !== "natural") {
    return;
  }
  dragging = true;
  lastX = event.clientX;
  renderer.domElement.setPointerCapture(event.pointerId);
});
renderer.domElement.addEventListener("pointermove", (event) => {
  if (!dragging || view.mode !== "natural") {
    return;
  }
  view.yawDeg += (event.clientX - lastX) * 0.25;
  lastX = event.clientX;
  render();
});
renderer.domElement.addEventListener("pointerup", () => {
  dragging = false;
});

function bindControls(): void {
  const eye = input("#eye");
  const tableTop = input("#table-top");
  const width = input("#width");
  const fov = input("#fov");
  const stance = input("#stance");
  const viewing = input("#viewing");
  eye.value = String(view.eyeHeightMm);
  tableTop.value = String(runtime.table.cushionTopFromFloorMm);
  width.value = String(runtime.table.widthMm);
  fov.value = String(view.fovDeg);
  stance.value = String(view.stanceDistanceMm);
  viewing.value = String(runtime.display.viewingDistanceMm);

  eye.addEventListener("input", () => {
    view.eyeHeightMm = Number(eye.value);
    render();
  });
  stance.addEventListener("input", () => {
    view.stanceDistanceMm = Number(stance.value);
    render();
  });
  fov.addEventListener("input", () => {
    view.fovDeg = Number(fov.value);
    runtime = {
      ...runtime,
      display: { ...runtime.display, fovDeg: view.fovDeg, calibrated: false },
    };
    render();
  });
  viewing.addEventListener("input", () => {
    runtime = {
      ...runtime,
      display: {
        ...runtime.display,
        viewingDistanceMm: Number(viewing.value),
        calibrated: false,
      },
    };
    render();
  });
  tableTop.addEventListener("input", () => {
    runtime = resolveRuntimeConfig({
      table: tableInputFromRuntime(runtime, {
        cushionTopMm: Number(tableTop.value),
      }),
      player: {
        player: {
          stature_mm: runtime.player.statureMm,
          eye_height_mm: view.eyeHeightMm,
        },
      },
      display: {
        display: {
          fov_deg: view.fovDeg,
          viewing_distance_mm: runtime.display.viewingDistanceMm,
        },
      },
    });
    view.clothHeightMm = runtime.table.clothFromFloorMm;
    tableScene.rebuildTable(runtime);
    refreshBalls();
    render();
  });
  width.addEventListener("input", () => {
    runtime = resolveRuntimeConfig({
      table: tableInputFromRuntime(runtime, {
        widthMm: Number(width.value),
      }),
    });
    tableScene.rebuildTable(runtime);
    refreshBalls();
    render();
  });

  document.querySelector("#reveal")?.addEventListener("click", () => {
    revealed = true;
    view.mode = "top-down";
    tableScene.setGhostVisible(true);
    const revealButton = document.querySelector<HTMLButtonElement>("#reveal");
    if (revealButton) {
      revealButton.textContent = "已揭晓核对视角";
      revealButton.disabled = true;
    }
    renderModes();
    render();
  });
  renderModes();
}

function renderModes(): void {
  const host = document.querySelector("#modes");
  if (!host) {
    return;
  }
  const modes: Array<{ id: ObservationMode; label: string; locked: boolean }> = [
    { id: "natural", label: "自然观察", locked: false },
    { id: "basic", label: "基础观察", locked: false },
    { id: "aim-line", label: "瞄准线观察", locked: !revealed },
    { id: "top-down", label: "俯视核对", locked: !revealed },
  ];
  host.innerHTML = modes
    .map(
      (mode) =>
        `<button type="button" data-mode="${mode.id}" ${mode.locked ? "disabled" : ""} class="${view.mode === mode.id ? "active" : ""}">${mode.label}</button>`,
    )
    .join("");
  host.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.getAttribute("data-mode") as ObservationMode;
      if ((mode === "aim-line" || mode === "top-down") && !revealed) {
        return;
      }
      view.mode = mode;
      renderModes();
      render();
    });
  });
}

function refreshBalls(): void {
  const shot = shotGeometry(
    LAYOUT.object,
    runtime.pockets.find((pocket) => pocket.id === LAYOUT.pocketId)?.aimPoint ??
      LAYOUT.object,
    runtime.table,
  );
  tableScene.setBalls([
    { id: "cue", ...LAYOUT.cue },
    { id: "object", ...LAYOUT.object },
    {
      id: "ghost",
      x: shot?.ghostCenter.x ?? LAYOUT.object.x,
      y: shot?.ghostCenter.y ?? LAYOUT.object.y,
    },
  ]);
  tableScene.setGhostVisible(revealed);
}

function render(): void {
  applyObservationCamera(camera, runtime, view, LAYOUT);
  renderer.render(tableScene.scene, camera);
  updateHud();
}

function updateHud(): void {
  setSliderValue("#eye-value", `${view.eyeHeightMm} mm`);
  setSliderValue("#table-top-value", `${runtime.table.cushionTopFromFloorMm} mm`);
  setSliderValue("#width-value", `${runtime.table.widthMm} mm`);
  setSliderValue("#fov-value", `${view.fovDeg}°`);
  setSliderValue("#stance-value", `${view.stanceDistanceMm} mm`);
  setSliderValue("#viewing-value", `${runtime.display.viewingDistanceMm} mm`);
  const status = document.querySelector("#status");
  const meta = document.querySelector("#meta");
  const shot = shotGeometry(
    LAYOUT.object,
    runtime.pockets.find((pocket) => pocket.id === LAYOUT.pocketId)?.aimPoint ??
      LAYOUT.object,
    runtime.table,
  );
  const calibrated = runtime.display.calibrated && runtime.player.measured;
  if (status) {
    status.textContent = calibrated
      ? "已校准配置"
      : "未校准默认配置：当前为估算眼高和垂直 FOV 50° 回退值";
  }
  if (meta) {
    meta.textContent = [
      `mode: ${modeLabel(view.mode)}`,
      `table: ${runtime.table.lengthMm} x ${runtime.table.widthMm} mm`,
      `cloth/ball z: ${runtime.table.clothFromFloorMm.toFixed(1)} / ${runtime.table.ballCenterFromFloorMm.toFixed(3)} mm`,
      `eye/stance/fov: ${view.eyeHeightMm} / ${view.stanceDistanceMm} / ${view.fovDeg}`,
      `viewing distance: ${runtime.display.viewingDistanceMm} mm`,
      `pockets: ${runtime.pockets.map((pocket) => `${pocket.id}(${pocket.aimPoint.x.toFixed(1)},${pocket.aimPoint.y.toFixed(1)})`).join(" ")}`,
      revealed && shot
        ? `ghost truth: (${shot.ghostCenter.x.toFixed(2)}, ${shot.ghostCenter.y.toFixed(2)})`
        : "ghost truth: hidden until reveal",
    ].join("\n");
  }
}

function resize(): void {
  if (!viewport) {
    return;
  }
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / Math.max(height, 1);
  camera.updateProjectionMatrix();
  render();
}

function tableInputFromRuntime(
  current: RuntimeConfig,
  overrides: { widthMm?: number; cushionTopMm?: number } = {},
) {
  const widthMm = overrides.widthMm ?? current.table.widthMm;
  const railY = (current.table.outerWidthMm - current.table.widthMm) / 2;
  return {
    table: {
      id: current.table.id,
      units: "mm" as const,
      playing_surface: {
        length: current.table.lengthMm,
        width: widthMm,
      },
      outer: {
        length: current.table.outerLengthMm,
        width: widthMm + railY * 2,
        height: current.table.outerHeightMm,
      },
      height: {
        cushion_top_from_floor:
          overrides.cushionTopMm ?? current.table.cushionTopFromFloorMm,
        cloth_from_floor: null,
        cushion_nose: null,
        cushion_nose_fallback: current.table.cushionNoseFallbackMm,
      },
      pockets: {
        mouth_width: current.table.pocketMouthWidthMm,
        corner_aim_inset: current.table.cornerAimInsetMm,
        side_aim_inset: current.table.sideAimInsetMm,
        jaw_style: current.table.jawStyle,
        jaw_radius_mm: current.table.jawRadiusMm,
      },
      balls: { diameter: current.table.ballDiameterMm },
    },
  };
}

function input(selector: string): HTMLInputElement {
  const element = document.querySelector<HTMLInputElement>(selector);
  if (!element) {
    throw new Error(`Missing ${selector}`);
  }
  return element;
}

function setSliderValue(selector: string, value: string): void {
  const element = document.querySelector(selector);
  if (element) {
    element.textContent = value;
  }
}

function modeLabel(mode: ObservationMode): string {
  switch (mode) {
    case "natural":
      return "自然观察";
    case "basic":
      return "基础观察";
    case "aim-line":
      return "瞄准线观察";
    case "top-down":
      return "俯视核对";
  }
}

export function currentRuntime(): RuntimeConfig {
  return runtime;
}
