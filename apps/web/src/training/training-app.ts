import type { RuntimeConfig } from "@chinese-8-ball/geometry";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CROUCH_MIN_EYE_HEIGHT_MM } from "../camera/observation";
import {
  applyTrainingCamera,
  clampViewEyeHeight,
  defaultTrainingView,
  evaluateAddress,
  leaveAddressToFree,
  snapToAddress,
  type TrainingViewState,
} from "../camera/training-view";
import { loadBrowserRuntimeConfig } from "../config/load-runtime";
import { createTableScene } from "../scene/create-scene";
import { DEFAULT_LAYOUT } from "../training-layout";
import "../style.css";

export function startTrainingApp(): void {
  const app = document.querySelector<HTMLDivElement>("#app");
  if (!app) {
    throw new Error("Missing #app root element.");
  }

  let runtime: RuntimeConfig = loadBrowserRuntimeConfig();
  let view: TrainingViewState = defaultTrainingView(runtime);
  const layout = DEFAULT_LAYOUT;
  const tableScene = createTableScene(runtime);
  tableScene.setBalls([
    { id: "cue", ...layout.cue },
    { id: "object", ...layout.object },
  ]);
  tableScene.setGhostVisible(false);

  app.innerHTML = `
    <div class="shell">
      <aside class="panel">
        <h1>假想球训练</h1>
        <p class="status" id="status">自由观察。未入位时不能放置估计点。</p>
        <p class="place-flag" id="place-flag">可放置：关闭</p>
        <div class="actions">
          <button id="snap-address" type="button">回到入位</button>
        </div>
        <label class="slider"><span>眼高</span><strong id="eye-value"></strong><input id="eye" type="range" min="${CROUCH_MIN_EYE_HEIGHT_MM}" max="${runtime.player.eyeHeightMm}" step="1" /></label>
        <label class="slider"><span>站距</span><strong id="stance-value"></strong><input id="stance" type="range" min="200" max="800" step="5" /></label>
        <label class="slider"><span>视线俯仰</span><strong id="pitch-value"></strong><input id="pitch" type="range" min="-55" max="8" step="0.5" /></label>
        <p class="hint">左键拖动绕台走动，右键拖动调整视线。蹲下会降低眼高并改变俯视角。作答前眼睛必须留在球台外框之外。</p>
        <p class="hint"><a href="?dev=1">袋口几何核对入口</a></p>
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
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  viewport.append(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  tableScene.setEnvironment(pmrem.fromScene(new RoomEnvironment(), 0.04).texture);

  const camera = new THREE.PerspectiveCamera(view.fovDeg, 1, 20, 20000);
  camera.up.set(0, 0, 1);

  bindControls();
  bindPointer(renderer.domElement);
  resize();
  window.addEventListener("resize", resize);

  function bindControls(): void {
    const eye = input("#eye");
    const stance = input("#stance");
    const pitch = input("#pitch");
    eye.value = String(view.eyeHeightMm);
    stance.value = String(view.stanceDistanceMm);
    pitch.value = String(view.lookPitchDeg);

    eye.addEventListener("input", () => {
      const eyeHeightMm = clampViewEyeHeight(runtime, Number(eye.value));
      view = { ...view, eyeHeightMm };
      if (view.mode === "address") {
        view = snapToAddress(runtime, view, layout);
      }
      render();
    });
    stance.addEventListener("input", () => {
      if (view.mode === "address") {
        view = leaveAddressToFree(runtime, view, layout);
      }
      view = { ...view, stanceDistanceMm: Number(stance.value), mode: "free" };
      render();
    });
    pitch.addEventListener("input", () => {
      view = {
        ...view,
        lookPitchDeg: Number(pitch.value),
        lookCustomized: true,
        mode: view.mode === "address" ? "address" : view.mode,
      };
      render();
    });
    document.querySelector("#snap-address")?.addEventListener("click", () => {
      view = snapToAddress(runtime, view, layout);
      pitch.value = String(view.lookPitchDeg);
      render();
    });
  }

  function bindPointer(target: HTMLElement): void {
    let dragging: "walk" | "look" | null = null;
    let lastX = 0;
    let lastY = 0;
    target.addEventListener("contextmenu", (event) => event.preventDefault());
    target.addEventListener("pointerdown", (event) => {
      dragging = event.button === 2 || event.shiftKey ? "look" : "walk";
      lastX = event.clientX;
      lastY = event.clientY;
      target.setPointerCapture(event.pointerId);
    });
    target.addEventListener("pointermove", (event) => {
      if (!dragging) {
        return;
      }
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      if (dragging === "walk") {
        if (view.mode === "address") {
          view = leaveAddressToFree(runtime, view, layout);
        }
        view = {
          ...view,
          mode: "free",
          yawDeg: view.yawDeg + dx * 0.25,
        };
      } else {
        view = {
          ...view,
          lookCustomized: true,
          lookHeadingDeg: view.lookHeadingDeg - dx * 0.18,
          lookPitchDeg: Math.min(8, Math.max(-55, view.lookPitchDeg - dy * 0.12)),
        };
      }
      render();
    });
    target.addEventListener("pointerup", () => {
      dragging = null;
    });
    target.addEventListener("wheel", (event) => {
      event.preventDefault();
      if (view.mode === "address") {
        view = leaveAddressToFree(runtime, view, layout);
      }
      view = {
        ...view,
        mode: "free",
        stanceDistanceMm: Math.min(
          800,
          Math.max(200, view.stanceDistanceMm + Math.sign(event.deltaY) * 20),
        ),
      };
      render();
    }, { passive: false });
  }

  function render(): void {
    view = {
      ...view,
      eyeHeightMm: clampViewEyeHeight(runtime, view.eyeHeightMm),
    };
    applyTrainingCamera(camera, runtime, view, layout);
    renderer.render(tableScene.scene, camera);
    updateHud();
  }

  function updateHud(): void {
    const address = evaluateAddress(runtime, view, layout);
    setText("#eye-value", `${view.eyeHeightMm} mm`);
    setText("#stance-value", `${view.stanceDistanceMm} mm`);
    const pitch = document.querySelector<HTMLInputElement>("#pitch");
    if (pitch && document.activeElement !== pitch) {
      pitch.value = String(
        view.lookCustomized
          ? view.lookPitchDeg
          : Number(pitch.value || view.lookPitchDeg),
      );
    }
    setText(
      "#pitch-value",
      `${(view.lookCustomized ? view.lookPitchDeg : Number(pitch?.value ?? view.lookPitchDeg)).toFixed(1)}°`,
    );
    const place = document.querySelector("#place-flag");
    const status = document.querySelector("#status");
    const meta = document.querySelector("#meta");
    if (place) {
      place.textContent = address.addressed ? "可放置：打开" : "可放置：关闭";
      place.classList.toggle("ready", address.addressed);
    }
    if (status) {
      if (address.addressed) {
        status.textContent = "已入位，可以放置估计点。";
      } else if (view.mode === "address") {
        status.textContent = "已回到入位点，但视线还没对准出杆通道。";
      } else {
        status.textContent = "自由观察。侧面站位时不能放置，请先回到入位。";
      }
    }
    if (meta) {
      meta.textContent = [
        `mode: ${view.mode}`,
        `eye height: ${view.eyeHeightMm} mm`,
        `addressed: ${address.addressed ? "yes" : "no"}`,
        `lateral: ${address.lateralMm.toFixed(1)} mm`,
        `heading error: ${address.headingErrorDeg.toFixed(2)}°`,
        `behind cue: ${address.behindMm.toFixed(1)} mm`,
        `look corridor: ${address.lookOnCorridor ? "yes" : "no"}`,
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

  function input(selector: string): HTMLInputElement {
    const element = document.querySelector<HTMLInputElement>(selector);
    if (!element) {
      throw new Error(`Missing ${selector}`);
    }
    return element;
  }

  function setText(selector: string, value: string): void {
    const element = document.querySelector(selector);
    if (element) {
      element.textContent = value;
    }
  }

}
