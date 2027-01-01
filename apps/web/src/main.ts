import {
  pocketProfileById,
  resolveRuntimeConfig,
  shotGeometry,
  type PocketId,
  type RuntimeConfig,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";
import {
  applyObservationCamera,
  defaultNaturalYawDeg,
  observationPose,
  type ObservationMode,
  type ViewState,
} from "./camera/observation";
import { loadBrowserRuntimeConfig } from "./config/load-runtime";
import { DEFAULT_LAYOUT } from "./training-layout";
import type { OverlayFocus } from "./scene/pocket-overlay";
import { createTableScene } from "./scene/create-scene";
import { createGlbTableScene } from "./scene/scheme-glb";
import { createBabylonTableView } from "./scene/scheme-babylon";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import "./style.css";

const LAYOUT = DEFAULT_LAYOUT;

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
let scheme: "a" | "b" | "c" = "a";
let inspect:
  | "corner-top"
  | "corner-natural"
  | "corner-low"
  | "side-top"
  | "side-natural"
  | "side-low"
  | "corner-yaml"
  | "side-yaml"
  | "corner-ball"
  | "side-ball"
  | "corner-stance"
  | "side-stance"
  | "corner-cue-stance"
  | "side-cue-stance"
  | "overlay-corner"
  | "overlay-side"
  | "corner-ortho-solid"
  | "corner-ortho-net"
  | "corner-angle-ball"
  | "corner-outer"
  | "quarter-overview"
  | "table-top"
  | "table-natural"
  | "corner-tl-top"
  | "corner-br-top"
  | "corner-bl-top"
  | "side-bottom-top"
  | "stand-long-near"
  | "stand-long-far"
  | "stand-short-right"
  | "stand-short-left"
  | "overlay-tl"
  | "overlay-br"
  | "overlay-bl"
  | "overlay-bottom-side"
  | null = "table-top";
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
      <h1>袋口几何核对</h1>
      <p class="status" id="status"></p>
      <div class="modes" id="modes"></div>
      <p class="hint">当前渲染方案一整桌，用来验收四个角袋、两个中袋和训练站位。</p>
      <div class="schemes" id="inspect"></div>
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
    <div class="viewport" id="viewport">
      <div class="pane-view active" id="view-a"></div>
      <div class="pane-view" id="view-b"></div>
      <canvas class="pane-view" id="view-c"></canvas>
    </div>
  </div>
`;

const viewport = document.querySelector<HTMLDivElement>("#viewport");
const viewA = document.querySelector<HTMLDivElement>("#view-a");
const viewB = document.querySelector<HTMLDivElement>("#view-b");
const canvasC = document.querySelector<HTMLCanvasElement>("#view-c");
if (!viewport || !viewA || !viewB || !canvasC) {
  throw new Error("Missing comparison viewports.");
}

const rendererA = createThreeRenderer(viewA);
const rendererB = createThreeRenderer(viewB);
const pmrem = new THREE.PMREMGenerator(rendererA);
const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
tableScene.setEnvironment(environment);

const camera = new THREE.PerspectiveCamera(view.fovDeg, 1, 20, 20000);
camera.up.set(0, 0, 1);
const overlayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 20000);
overlayCamera.up.set(0, 1, 0);

let glbScene: Awaited<ReturnType<typeof createGlbTableScene>> | null = null;
const babylonView = createBabylonTableView(canvasC, runtime);

void createGlbTableScene(runtime).then((scene) => {
  glbScene = scene;
  glbScene.setEnvironment(environment);
  refreshBalls();
  render();
});

bindControls();
resize();
render();
window.addEventListener("resize", resize);

bindDrag(rendererA.domElement);
bindDrag(rendererB.domElement);
bindDrag(canvasC);

function createThreeRenderer(host: HTMLElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.append(renderer.domElement);
  return renderer;
}

function bindDrag(target: HTMLElement): void {
  let dragging = false;
  let lastX = 0;
  target.addEventListener("pointerdown", (event) => {
    if (view.mode !== "natural") {
      return;
    }
    dragging = true;
    lastX = event.clientX;
    target.setPointerCapture(event.pointerId);
  });
  target.addEventListener("pointermove", (event) => {
    if (!dragging || view.mode !== "natural") {
      return;
    }
    view.yawDeg += (event.clientX - lastX) * 0.25;
    lastX = event.clientX;
    render();
  });
  target.addEventListener("pointerup", () => {
    dragging = false;
  });
}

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
    glbScene?.rebuildTable(runtime);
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
    glbScene?.rebuildTable(runtime);
    refreshBalls();
    render();
  });

  document.querySelector("#reveal")?.addEventListener("click", () => {
    revealed = true;
    view.mode = "top-down";
    tableScene.setGhostVisible(true);
    glbScene?.setGhostVisible(true);
    const revealButton = document.querySelector<HTMLButtonElement>("#reveal");
    if (revealButton) {
      revealButton.textContent = "已揭晓核对视角";
      revealButton.disabled = true;
    }
    renderModes();
    render();
  });
  renderModes();
  renderInspect();
}

function renderInspect(): void {
  const host = document.querySelector("#inspect");
  if (!host) {
    return;
  }
  const items: Array<{ id: NonNullable<typeof inspect>; label: string }> = [
    { id: "corner-ortho-solid", label: "角袋正交无网" },
    { id: "corner-ortho-net", label: "角袋正交带网" },
    { id: "corner-angle-ball", label: "角袋45度带球" },
    { id: "corner-outer", label: "角袋外包角" },
    { id: "corner-top", label: "角袋正俯视" },
    { id: "corner-natural", label: "角袋自然站立" },
    { id: "corner-low", label: "角袋低视角" },
    { id: "side-top", label: "中袋正俯视" },
    { id: "side-natural", label: "中袋自然站立" },
    { id: "side-low", label: "中袋低视角" },
    { id: "corner-yaml", label: "角袋 YAML 自然观察" },
    { id: "side-yaml", label: "中袋 YAML 自然观察" },
    { id: "corner-ball", label: "角袋标准球" },
    { id: "side-ball", label: "中袋标准球" },
    { id: "corner-stance", label: "角袋站位带球" },
    { id: "side-stance", label: "中袋站位带球" },
    { id: "corner-cue-stance", label: "角袋母球侧站位" },
    { id: "side-cue-stance", label: "中袋母球侧站位" },
    { id: "overlay-corner", label: "角袋正交核对" },
    { id: "overlay-side", label: "中袋正交核对" },
    { id: "overlay-tl", label: "左上角袋核对" },
    { id: "overlay-br", label: "右下角袋核对" },
    { id: "overlay-bl", label: "左下角袋核对" },
    { id: "overlay-bottom-side", label: "下中袋核对" },
    { id: "quarter-overview", label: "整体检查" },
    { id: "table-top", label: "整桌正俯视" },
    { id: "table-natural", label: "默认训练视角" },
    { id: "corner-tl-top", label: "左上角袋" },
    { id: "corner-br-top", label: "右下角袋" },
    { id: "corner-bl-top", label: "左下角袋" },
    { id: "side-bottom-top", label: "下中袋" },
    { id: "stand-long-near", label: "近侧长边站立" },
    { id: "stand-long-far", label: "远侧长边站立" },
    { id: "stand-short-right", label: "右侧短边站立" },
    { id: "stand-short-left", label: "左侧短边站立" },
  ];
  host.innerHTML = items
    .map(
      (item) =>
        `<button type="button" data-inspect="${item.id}" class="${inspect === item.id ? "active" : ""}">${item.label}</button>`,
    )
    .join("");
  host.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      inspect = button.getAttribute("data-inspect") as NonNullable<typeof inspect>;
      renderInspect();
      refreshBalls();
      render();
    });
  });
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
      inspect = null;
      renderModes();
      renderInspect();
      refreshBalls();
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
  const inspectBall = inspectBallPose();
  const stanceLayout = inspectStanceLayout();
  const hideInspectBalls = Boolean(inspect?.startsWith("overlay-"));
  const balls = [
    {
      id: "cue" as const,
      ...(stanceLayout
        ? stanceLayout.cue
        : inspectBall || hideInspectBalls
          ? { x: -1800, y: -1800 }
          : LAYOUT.cue),
    },
    {
      id: "object" as const,
      ...(stanceLayout
        ? stanceLayout.object
        : inspectBall ?? (hideInspectBalls ? { x: -1800, y: -1800 } : LAYOUT.object)),
    },
    {
      id: "ghost" as const,
      x: shot?.ghostCenter.x ?? LAYOUT.object.x,
      y: shot?.ghostCenter.y ?? LAYOUT.object.y,
    },
  ];
  tableScene.setBalls(balls);
  tableScene.setGhostVisible(revealed);
  glbScene?.setBalls(balls);
  glbScene?.setGhostVisible(revealed);
  babylonView.setBalls(balls, runtime.table.ballCenterFromFloorMm, revealed);
}

function inspectBallPose(): { x: number; y: number } | null {
  if (inspect === "corner-ball" || inspect === "corner-angle-ball") {
    const pocket = pocketProfileById("top-right", runtime.table);
    return {
      x: pocket.openingCenter.x + pocket.inwardNormal.x * 92,
      y: pocket.openingCenter.y + pocket.inwardNormal.y * 92,
    };
  }
  if (inspect === "side-ball") {
    return { x: 0, y: 540 };
  }
  return null;
}

function inspectStanceLayout(): {
  cue: { x: number; y: number };
  object: { x: number; y: number };
  pocketId: PocketId;
} | null {
  if (inspect === "corner-stance") {
    const pocket = pocketProfileById("top-right", runtime.table);
    const object = {
      x: pocket.openingCenter.x + pocket.inwardNormal.x * 140,
      y: pocket.openingCenter.y + pocket.inwardNormal.y * 140,
    };
    return {
      pocketId: "top-right",
      object,
      cue: {
        x: object.x + pocket.inwardNormal.x * 220,
        y: object.y + pocket.inwardNormal.y * 220,
      },
    };
  }
  if (inspect === "side-stance" || inspect === "side-cue-stance") {
    return {
      pocketId: "top-side",
      object: { x: 0, y: 470 },
      cue: { x: 0, y: 250 },
    };
  }
  if (inspect === "corner-cue-stance") {
    const pocket = pocketProfileById("top-right", runtime.table);
    const object = {
      x: pocket.openingCenter.x + pocket.inwardNormal.x * 140,
      y: pocket.openingCenter.y + pocket.inwardNormal.y * 140,
    };
    return {
      pocketId: "top-right",
      object,
      cue: {
        x: object.x + pocket.inwardNormal.x * 220,
        y: object.y + pocket.inwardNormal.y * 220,
      },
    };
  }
  return null;
}

function render(): void {
  const overlayFocus = overlayFocusFromInspect(inspect);
  const orthoCorner =
    inspect === "corner-ortho-solid" || inspect === "corner-ortho-net";
  const activeCamera = overlayFocus || orthoCorner ? overlayCamera : camera;
  const stanceLayout = inspectStanceLayout();
  if (overlayFocus) {
    applyOverlayCamera(overlayCamera, runtime, overlayFocus);
  } else if (orthoCorner) {
    applyCornerReviewCamera(overlayCamera, runtime);
  } else if (stanceLayout) {
    const cueSide = inspect === "corner-cue-stance" || inspect === "side-cue-stance";
    const pocket = pocketProfileById(stanceLayout.pocketId, runtime.table);
    const stanceView = {
      ...view,
      mode: "natural" as const,
      yawDeg: cueSide
        ? (Math.atan2(
            stanceLayout.cue.y - pocket.openingCenter.y,
            stanceLayout.cue.x - pocket.openingCenter.x,
          ) *
            180) /
          Math.PI
        : (Math.atan2(stanceLayout.object.y, stanceLayout.object.x) * 180) / Math.PI,
    };
    const pose = observationPose(runtime, stanceView, stanceLayout);
    camera.up.set(pose.up.x, pose.up.y, pose.up.z);
    camera.fov = stanceView.fovDeg;
    camera.near = 20;
    camera.far = 20000;
    camera.position.set(pose.eye.x, pose.eye.y, pose.eye.z);
    camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    camera.updateProjectionMatrix();
  } else if (inspect && inspect !== "table-natural") {
    applyInspectCamera(camera, runtime, inspect);
  } else {
    applyObservationCamera(camera, runtime, view, LAYOUT);
  }
  tableScene.setOverlayVisible(Boolean(overlayFocus), overlayFocus ?? "top-right");
  tableScene.setReviewVisibility({
    hideNet: inspect === "corner-ortho-solid",
    hideShade: inspect === "corner-ortho-solid",
    hideBallShadows: inspect === "corner-ortho-solid",
    orthoLighting: Boolean(overlayFocus) || orthoCorner,
  });
  rendererA.shadowMap.enabled = inspect !== "corner-ortho-solid";
  rendererA.render(tableScene.scene, activeCamera);
  updateHud();
}

function overlayFocusFromInspect(
  mode: typeof inspect,
): OverlayFocus | null {
  if (mode === "overlay-corner") {
    return "top-right";
  }
  if (mode === "overlay-side") {
    return "top-side";
  }
  if (mode === "overlay-tl") {
    return "top-left";
  }
  if (mode === "overlay-br") {
    return "bottom-right";
  }
  if (mode === "overlay-bl") {
    return "bottom-left";
  }
  if (mode === "overlay-bottom-side") {
    return "bottom-side";
  }
  return null;
}

function applyOverlayCamera(
  targetCamera: THREE.OrthographicCamera,
  current: RuntimeConfig,
  focus: OverlayFocus,
): void {
  const clothZ = current.table.clothFromFloorMm;
  const aspect = camera.aspect || 1;
  const pocketId =
    focus === "corner" ? "top-right" : focus === "side" ? "top-side" : focus;
  const profile = pocketProfileById(pocketId, current.table);
  const halfHeight = profile.kind === "corner" ? 310 : 290;
  const center = {
    x: profile.openingCenter.x + profile.inwardNormal.x * 140,
    y: profile.openingCenter.y + profile.inwardNormal.y * 140,
  };
  targetCamera.left = -halfHeight * aspect;
  targetCamera.right = halfHeight * aspect;
  targetCamera.top = halfHeight;
  targetCamera.bottom = -halfHeight;
  targetCamera.near = 1;
  targetCamera.far = 20000;
  targetCamera.up.set(0, 1, 0);
  targetCamera.position.set(center.x, center.y, clothZ + 1200);
  targetCamera.lookAt(center.x, center.y, clothZ);
  targetCamera.updateProjectionMatrix();
}

function applyCornerReviewCamera(
  targetCamera: THREE.OrthographicCamera,
  current: RuntimeConfig,
): void {
  const clothZ = current.table.clothFromFloorMm;
  const pocket = pocketProfileById("top-right", current.table);
  const aspect = camera.aspect || 1;
  const halfHeight = 248;
  const center = {
    x: pocket.openingCenter.x + 78,
    y: pocket.openingCenter.y + 78,
  };
  targetCamera.left = -halfHeight * aspect;
  targetCamera.right = halfHeight * aspect;
  targetCamera.top = halfHeight;
  targetCamera.bottom = -halfHeight;
  targetCamera.near = 1;
  targetCamera.far = 20000;
  targetCamera.up.set(0, 1, 0);
  targetCamera.position.set(center.x, center.y, clothZ + 1200);
  targetCamera.lookAt(center.x, center.y, clothZ);
  targetCamera.updateProjectionMatrix();
}

function inspectPocketId(mode: NonNullable<typeof inspect>): PocketId {
  if (mode === "corner-tl-top") {
    return "top-left";
  }
  if (mode === "corner-br-top") {
    return "bottom-right";
  }
  if (mode === "corner-bl-top") {
    return "bottom-left";
  }
  if (mode === "side-bottom-top" || mode.startsWith("side-bottom")) {
    return "bottom-side";
  }
  if (mode.startsWith("side")) {
    return "top-side";
  }
  return "top-right";
}

function applyInspectCamera(
  targetCamera: THREE.PerspectiveCamera,
  current: RuntimeConfig,
  mode: NonNullable<typeof inspect>,
): void {
  const clothZ = current.table.clothFromFloorMm;
  const pocket = current.pockets.find((item) => item.id === inspectPocketId(mode));
  if (mode.endsWith("stance")) {
    return;
  }
  const aim = pocket?.aimPoint ?? { x: 800, y: 500 };
  targetCamera.up.set(0, 0, 1);
  targetCamera.near = 8;
  targetCamera.far = 20000;
  if (mode === "table-top") {
    targetCamera.up.set(0, 1, 0);
    targetCamera.fov = 38;
    targetCamera.position.set(0, 0, clothZ + 4200);
    targetCamera.lookAt(0, 0, clothZ);
  } else if (mode.startsWith("stand-")) {
    const yawDeg =
      mode === "stand-long-near"
        ? -90
        : mode === "stand-long-far"
          ? 90
          : mode === "stand-short-right"
            ? 0
            : 180;
    const pose = observationPose(
      current,
      {
        ...view,
        mode: "natural",
        yawDeg,
      },
      LAYOUT,
    );
    targetCamera.up.set(pose.up.x, pose.up.y, pose.up.z);
    targetCamera.fov = view.fovDeg;
    targetCamera.position.set(pose.eye.x, pose.eye.y, pose.eye.z);
    targetCamera.lookAt(pose.target.x, pose.target.y, pose.target.z);
  } else if (mode.endsWith("top")) {
    targetCamera.up.set(0, 1, 0);
    targetCamera.fov = 28;
    targetCamera.position.set(aim.x, aim.y, clothZ + 380);
    targetCamera.lookAt(aim.x, aim.y, clothZ);
  } else if (mode.endsWith("yaml")) {
    targetCamera.fov = current.display.fovDeg;
    targetCamera.position.set(
      aim.x - 260,
      aim.y - 340,
      current.player.eyeHeightMm,
    );
    targetCamera.lookAt(aim.x, aim.y, clothZ + 8);
  } else if (mode === "corner-angle-ball") {
    targetCamera.fov = 34;
    targetCamera.position.set(aim.x - 210, aim.y - 210, clothZ + 300);
    targetCamera.lookAt(aim.x, aim.y, clothZ + 4);
  } else if (mode === "corner-outer") {
    const pocket = pocketProfileById("top-right", current.table);
    const outward = {
      x: -pocket.inwardNormal.x,
      y: -pocket.inwardNormal.y,
    };
    targetCamera.fov = 36;
    targetCamera.position.set(
      pocket.openingCenter.x + outward.x * 310,
      pocket.openingCenter.y + outward.y * 310,
      clothZ + 240,
    );
    targetCamera.lookAt(
      pocket.openingCenter.x + outward.x * 70,
      pocket.openingCenter.y + outward.y * 70,
      clothZ + 18,
    );
  } else if (mode === "quarter-overview") {
    targetCamera.fov = 42;
    targetCamera.position.set(0, -1680, clothZ + 1680);
    targetCamera.lookAt(0, 0, clothZ);
  } else if (mode.endsWith("natural") || mode.endsWith("ball")) {
    targetCamera.fov = 32;
    targetCamera.position.set(aim.x - 240, aim.y - 300, clothZ + 520);
    targetCamera.lookAt(aim.x, aim.y, clothZ + 6);
  } else {
    targetCamera.fov = 36;
    targetCamera.position.set(aim.x - 130, aim.y - 175, clothZ + 62);
    targetCamera.lookAt(aim.x + 6, aim.y + 8, clothZ - 22);
  }
  targetCamera.updateProjectionMatrix();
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
      inspect?.endsWith("stance")
        ? `camera eye: ${camera.position.x.toFixed(1)}, ${camera.position.y.toFixed(1)}, ${camera.position.z.toFixed(1)}`
        : `outer rail: ${runtime.table.outerLengthMm} x ${runtime.table.outerWidthMm} mm`,
      `viewing distance: ${runtime.display.viewingDistanceMm} mm`,
      `pockets: ${runtime.pockets.map((pocket) => `${pocket.id}(${pocket.aimPoint.x.toFixed(1)},${pocket.aimPoint.y.toFixed(1)})`).join(" ")}`,
      `nominal/clear: corner ${pocketProfileById("top-right", runtime.table).mouthWidthMm}/${pocketProfileById("top-right", runtime.table).narrowestClearWidthMm.toFixed(3)} mm, side ${pocketProfileById("top-side", runtime.table).mouthWidthMm}/${pocketProfileById("top-side", runtime.table).narrowestClearWidthMm.toFixed(3)} mm`,
      revealed && shot
        ? `ghost truth: (${shot.ghostCenter.x.toFixed(2)}, ${shot.ghostCenter.y.toFixed(2)})`
        : "ghost truth: hidden until reveal",
    ].join("\n");
  }
}

function resize(): void {
  if (!viewport || !viewA || !viewB) {
    return;
  }
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  rendererA.setSize(width, height, false);
  rendererB.setSize(width, height, false);
  camera.aspect = width / Math.max(height, 1);
  camera.updateProjectionMatrix();
  babylonView.resize();
  babylonView.render();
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
        net_exit_diameter_mm: current.table.netExitDiameterMm,
        corner: {
          mouth_width: current.table.cornerMouthWidthMm,
          aim_inset: current.table.cornerAimInsetMm,
          jaw_radius_mm: current.table.cornerJawRadiusMm,
          slate_cut_radius_mm: current.table.cornerSlateCutRadiusMm,
          slate_cut_depth_mm: current.table.cornerSlateCutDepthMm,
          leather_radius_mm: current.table.cornerLeatherRadiusMm,
          leather_center_offset_mm: current.table.cornerLeatherCenterOffsetMm,
          leather_end_width_mm: current.table.cornerLeatherEndWidthMm,
        },
        side: {
          mouth_width: current.table.sideMouthWidthMm,
          aim_inset: current.table.sideAimInsetMm,
          jaw_radius_mm: current.table.sideJawRadiusMm,
          slate_cut_radius_mm: current.table.sideSlateCutRadiusMm,
          slate_cut_depth_mm: current.table.sideSlateCutDepthMm,
        },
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
