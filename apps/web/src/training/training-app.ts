import {
  POCKET_IDS,
  aimErrors,
  isBallOnTable,
  type PocketId,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CROUCH_MIN_EYE_HEIGHT_MM } from "../camera/observation";
import {
  applyTrainingCamera,
  clampViewEyeHeight,
  currentEyePosition,
  cueToObjectDirection,
  defaultTrainingView,
  evaluateAddress,
  leaveAddressToFree,
  snapToAddress,
  type TrainingViewState,
} from "../camera/training-view";
import { loadBrowserRuntimeConfig } from "../config/load-runtime";
import { nudgeEstimate, nudgeStepMm } from "../interaction/nudge";
import { pickBallCenterPlane, pointerNdc } from "../interaction/plane-pick";
import { createTableScene } from "../scene/create-scene";
import { createTrainingOverlays } from "../scene/training-overlays";
import { DEFAULT_LAYOUT, PRESET_LAYOUTS } from "../training-layout";
import "../style.css";
import { DrawLayoutError, drawBandLayout } from "./draw";
import {
  formatOptionalDeg,
  layoutIssueLabel,
  layoutLegality,
  layoutTruth,
  pocketLabel,
  type DistanceBand,
} from "./layout-meta";
import { sceneVisibility, type TrainingPhase } from "./visibility";

type ActiveLayout = {
  id: string;
  cue: Vec2;
  object: Vec2;
  pocketId: PocketId;
  distanceBand: DistanceBand;
};

export function startTrainingApp(): void {
  const app = document.querySelector<HTMLDivElement>("#app");
  if (!app) {
    throw new Error("Missing #app root element.");
  }

  const runtime: RuntimeConfig = loadBrowserRuntimeConfig();
  let view: TrainingViewState = defaultTrainingView(runtime);
  let layout: ActiveLayout = {
    id: DEFAULT_LAYOUT.id,
    cue: { ...DEFAULT_LAYOUT.cue },
    object: { ...DEFAULT_LAYOUT.object },
    pocketId: DEFAULT_LAYOUT.pocketId,
    distanceBand: "custom",
  };
  let phase: TrainingPhase = "setup";
  let estimate: Vec2 | null = null;
  let confirmEyeHeightMm: number | null = null;
  let drawSeed = 1;
  let statusNote = "先布置球位，确认合法后再开始作答。";

  const tableScene = createTableScene(runtime);
  const overlays = createTrainingOverlays(runtime.table.ballRadiusMm);
  tableScene.scene.add(overlays.group);
  tableScene.setGhostVisible(false);

  app.innerHTML = `
    <div class="shell">
      <aside class="panel">
        <h1>假想球训练</h1>
        <p class="status" id="status"></p>
        <p class="place-flag" id="place-flag">可放置：关闭</p>
        <div class="actions" id="setup-actions">
          <button id="draw-near" type="button">近台抽题</button>
          <button id="draw-mid" type="button">中台抽题</button>
          <button id="draw-far" type="button">远台抽题</button>
        </div>
        <div class="pockets" id="pockets"></div>
        <div class="presets" id="presets"></div>
        <div class="actions">
          <button id="start-trial" type="button">开始作答</button>
          <button id="snap-address" type="button">回到入位</button>
          <button id="confirm" type="button">确认估计点</button>
          <button id="review-top" type="button">复位俯视</button>
          <button id="next-trial" type="button">下一题</button>
        </div>
        <label class="slider"><span>眼高</span><strong id="eye-value"></strong><input id="eye" type="range" min="${CROUCH_MIN_EYE_HEIGHT_MM}" max="${runtime.player.eyeHeightMm}" step="1" /></label>
        <label class="slider"><span>站距</span><strong id="stance-value"></strong><input id="stance" type="range" min="0" max="900" step="5" /></label>
        <label class="slider"><span>视线俯仰</span><strong id="pitch-value"></strong><input id="pitch" type="range" min="-55" max="8" step="0.5" /></label>
        <div class="errors" id="errors"></div>
        <p class="hint">布置阶段可拖动母球和目标球。作答时左键绕台，右键转视线。入位后左键粗放估计点，方向键 1 mm、Shift 5 mm 微调。</p>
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

  renderPockets();
  renderPresets();
  bindControls();
  bindPointer(renderer.domElement);
  window.addEventListener("keydown", onKeyDown);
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
      view = {
        ...view,
        eyeHeightMm: clampViewEyeHeight(runtime, Number(eye.value)),
      };
      if (view.mode === "address") {
        view = snapToAddress(runtime, view, layout);
      }
      render();
    });
    stance.addEventListener("input", () => {
      if (phase !== "reveal" && view.mode === "address") {
        view = leaveAddressToFree(runtime, view, layout);
      }
      view = {
        ...view,
        stanceDistanceMm: Number(stance.value),
        mode: phase === "reveal" ? "review" : "free",
        reviewTopDown: false,
        reviewEye: null,
      };
      render();
    });
    pitch.addEventListener("input", () => {
      view = {
        ...view,
        lookPitchDeg: Number(pitch.value),
        lookCustomized: true,
      };
      render();
    });

    document.querySelector("#start-trial")?.addEventListener("click", startTrial);
    document.querySelector("#snap-address")?.addEventListener("click", () => {
      if (phase !== "observe") {
        return;
      }
      view = snapToAddress(runtime, view, layout);
      render();
    });
    document.querySelector("#confirm")?.addEventListener("click", confirmEstimate);
    document.querySelector("#next-trial")?.addEventListener("click", resetToSetup);
    document.querySelector("#review-top")?.addEventListener("click", () => {
      if (phase !== "reveal") {
        return;
      }
      view = { ...view, mode: "review", reviewTopDown: true, reviewEye: null };
      render();
    });
    document.querySelector("#draw-near")?.addEventListener("click", () => drawBand("near"));
    document.querySelector("#draw-mid")?.addEventListener("click", () => drawBand("mid"));
    document.querySelector("#draw-far")?.addEventListener("click", () => drawBand("far"));
  }

  function bindPointer(target: HTMLElement): void {
    let dragging: "walk" | "look" | "cue" | "object" | null = null;
    let lastX = 0;
    let lastY = 0;
    target.addEventListener("contextmenu", (event) => event.preventDefault());
    target.addEventListener("pointerdown", (event) => {
      lastX = event.clientX;
      lastY = event.clientY;
      const hit = pickBallCenterPlane(
        camera,
        pointerNdc(event, target),
        runtime.table.ballCenterFromFloorMm,
      );
      if (phase === "setup" && event.button === 0 && hit) {
        if (near(hit, layout.cue)) {
          dragging = "cue";
        } else if (near(hit, layout.object)) {
          dragging = "object";
        }
      }
      if (!dragging) {
        if (phase === "observe" && event.button === 0 && evaluateAddress(runtime, view, layout).addressed) {
          dragging = null;
          if (hit) {
            estimate = hit;
            render();
          }
          return;
        }
        dragging = event.button === 2 || event.shiftKey ? "look" : "walk";
      }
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
      if (dragging === "cue" || dragging === "object") {
        const hit = pickBallCenterPlane(
          camera,
          pointerNdc(event, target),
          runtime.table.ballCenterFromFloorMm,
        );
        if (hit && isBallOnTable(hit, runtime.table)) {
          layout = { ...layout, [dragging]: hit, distanceBand: "custom", id: "custom" };
        }
        render();
        return;
      }
      if (dragging === "walk") {
        if (phase !== "reveal" && view.mode === "address") {
          view = leaveAddressToFree(runtime, view, layout);
        }
        view = {
          ...view,
          mode: phase === "reveal" ? "review" : "free",
          reviewTopDown: false,
          reviewEye: null,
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
    target.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        if (phase !== "reveal" && view.mode === "address") {
          view = leaveAddressToFree(runtime, view, layout);
        }
        const minStance = phase === "reveal" ? 0 : 200;
        view = {
          ...view,
          mode: phase === "reveal" ? "review" : "free",
          reviewTopDown: false,
          reviewEye: null,
          stanceDistanceMm: Math.min(
            900,
            Math.max(minStance, view.stanceDistanceMm + Math.sign(event.deltaY) * 20),
          ),
        };
        render();
      },
      { passive: false },
    );
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (phase !== "observe" || !estimate) {
      return;
    }
    if (!evaluateAddress(runtime, view, layout).addressed) {
      return;
    }
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
      return;
    }
    const direction = cueToObjectDirection(layout);
    if (!direction) {
      return;
    }
    event.preventDefault();
    estimate = nudgeEstimate(estimate, event.key, direction, nudgeStepMm(event.shiftKey));
    render();
  }

  function startTrial(): void {
    const legality = layoutLegality(runtime, layout);
    if (!legality.legal) {
      statusNote = `球位不合法：${legality.issues.map(layoutIssueLabel).join("；")}`;
      render();
      return;
    }
    phase = "observe";
    estimate = null;
    confirmEyeHeightMm = null;
    view = defaultTrainingView(runtime);
    statusNote = "自由观察后回到入位，再放置估计点。";
    render();
  }

  function confirmEstimate(): void {
    if (phase !== "observe" || !estimate) {
      return;
    }
    if (!evaluateAddress(runtime, view, layout).addressed) {
      return;
    }
    const eye = currentEyePosition(runtime, view, layout);
    confirmEyeHeightMm = eye.z;
    phase = "reveal";
    view = {
      ...view,
      mode: "review",
      reviewTopDown: false,
      reviewEye: eye,
    };
    statusNote = "已确认。现在可以对照估计点与正确假想球。";
    render();
  }

  function resetToSetup(): void {
    phase = "setup";
    estimate = null;
    confirmEyeHeightMm = null;
    view = defaultTrainingView(runtime);
    statusNote = "先布置球位，确认合法后再开始作答。";
    render();
  }

  function drawBand(band: "near" | "mid" | "far"): void {
    try {
      const drawn = drawBandLayout(runtime, band, drawSeed);
      drawSeed += 1;
      layout = drawn;
      resetToSetup();
      statusNote = `已抽取${bandLabel(band)}题。`;
      render();
    } catch (error) {
      statusNote =
        error instanceof DrawLayoutError
          ? "抽题失败：达到重抽上限，请换一档或改用自由摆球。"
          : "抽题失败。";
      render();
    }
  }

  function renderPockets(): void {
    const host = document.querySelector("#pockets");
    if (!host) {
      return;
    }
    host.innerHTML = POCKET_IDS.map(
      (id) =>
        `<button type="button" data-pocket="${id}" class="${layout.pocketId === id ? "active" : ""}">${pocketLabel(id)}</button>`,
    ).join("");
    host.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        if (phase !== "setup") {
          return;
        }
        layout = {
          ...layout,
          pocketId: button.getAttribute("data-pocket") as PocketId,
          distanceBand: layout.distanceBand === "preset" ? "preset" : "custom",
        };
        renderPockets();
        render();
      });
    });
  }

  function renderPresets(): void {
    const host = document.querySelector("#presets");
    if (!host) {
      return;
    }
    host.innerHTML = PRESET_LAYOUTS.map(
      (preset) => `<button type="button" data-preset="${preset.id}">${preset.id}</button>`,
    ).join("");
    host.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        const preset = PRESET_LAYOUTS.find(
          (item) => item.id === button.getAttribute("data-preset"),
        );
        if (!preset) {
          return;
        }
        layout = {
          id: preset.id,
          cue: { ...preset.cue },
          object: { ...preset.object },
          pocketId: preset.pocketId,
          distanceBand: "preset",
        };
        resetToSetup();
        renderPockets();
      });
    });
  }

  function render(): void {
    view = {
      ...view,
      eyeHeightMm: clampViewEyeHeight(runtime, view.eyeHeightMm),
    };
    tableScene.setBalls([
      { id: "cue", ...layout.cue },
      { id: "object", ...layout.object },
    ]);
    tableScene.setGhostVisible(false);
    const truth = layoutTruth(runtime, layout, layout.distanceBand);
    const visibility = sceneVisibility(phase, Boolean(estimate), "practice-ghost");
    overlays.update(
      {
        estimate,
        trueGhost: truth?.ghost ?? null,
        cue: layout.cue,
        object: layout.object,
        pocketAim: truth?.pocketAim ?? layout.object,
        showEstimateGhost: visibility.showEstimateGhost,
        showBlindMarker: visibility.showBlindMarker,
        showTrueGhost: visibility.showTrueGhost,
        showHelpers: visibility.showHelpers,
      },
      runtime.table.ballCenterFromFloorMm,
    );
    applyTrainingCamera(camera, runtime, view, layout);
    renderer.render(tableScene.scene, camera);
    updateHud();
  }

  function updateHud(): void {
    const address = evaluateAddress(runtime, view, layout);
    const canPlace = phase === "observe" && address.addressed;
    const legality = layoutLegality(runtime, layout);
    setText("#eye-value", `${view.eyeHeightMm} mm`);
    setText("#stance-value", `${view.stanceDistanceMm} mm`);
    const pitch = document.querySelector<HTMLInputElement>("#pitch");
    if (pitch && document.activeElement !== pitch) {
      pitch.value = String(view.lookPitchDeg);
    }
    setText("#pitch-value", `${view.lookPitchDeg.toFixed(1)}°`);
    const place = document.querySelector("#place-flag");
    if (place) {
      place.textContent = canPlace ? "可放置：打开" : "可放置：关闭";
      place.classList.toggle("ready", canPlace);
    }
    setText("#status", statusText(address.addressed, legality.legal, legality.issues));
    const confirm = document.querySelector<HTMLButtonElement>("#confirm");
    if (confirm) {
      confirm.disabled = !(canPlace && estimate);
    }
    const start = document.querySelector<HTMLButtonElement>("#start-trial");
    if (start) {
      start.disabled = phase !== "setup" || !legality.legal;
    }
    const snap = document.querySelector<HTMLButtonElement>("#snap-address");
    if (snap) {
      snap.disabled = phase !== "observe";
    }
    const reviewTop = document.querySelector<HTMLButtonElement>("#review-top");
    if (reviewTop) {
      reviewTop.disabled = phase !== "reveal";
    }
    const next = document.querySelector<HTMLButtonElement>("#next-trial");
    if (next) {
      next.disabled = phase !== "reveal";
    }
    renderErrors();
    const meta = document.querySelector("#meta");
    if (meta) {
      const lines = [
        `phase: ${phase}`,
        `layout: ${layout.id} / ${layout.pocketId}`,
        `eye height: ${view.eyeHeightMm} mm`,
        `addressed: ${address.addressed ? "yes" : "no"}`,
      ];
      if (phase === "setup") {
        lines.push(
          legality.legal
            ? "layout legal"
            : `layout illegal: ${legality.issues.map(layoutIssueLabel).join(", ")}`,
        );
      }
      if (phase === "reveal" && estimate) {
        const truth = layoutTruth(runtime, layout, layout.distanceBand);
        if (truth) {
          lines.push(
            `estimate: (${estimate.x.toFixed(1)}, ${estimate.y.toFixed(1)})`,
            `ghost: (${truth.ghost.x.toFixed(1)}, ${truth.ghost.y.toFixed(1)})`,
          );
        }
      }
      meta.textContent = lines.join("\n");
    }
  }

  function renderErrors(): void {
    const host = document.querySelector("#errors");
    if (!host) {
      return;
    }
    const visibility = sceneVisibility(phase, Boolean(estimate), "practice-ghost");
    if (!visibility.showErrors || !estimate) {
      host.innerHTML = "";
      return;
    }
    const truth = layoutTruth(runtime, layout, layout.distanceBand);
    if (!truth) {
      host.innerHTML = "";
      return;
    }
    const errors = aimErrors({
      estimate,
      objectCenter: layout.object,
      pocketAim: truth.pocketAim,
      cueCenter: layout.cue,
      table: runtime.table,
    });
    if (!errors) {
      host.innerHTML = "";
      return;
    }
    const thickness =
      errors.thickness.kind === "hit" || errors.thickness.kind === "graze"
        ? `${errors.thickness.kind}${
            errors.thickness.thicknessDelta === null
              ? ""
              : ` / thickness_delta ${errors.thickness.thicknessDelta.toFixed(3)}`
          }`
        : errors.thickness.kind;
    host.innerHTML = `
      <p>球心位置误差：${errors.positionErrorMm.toFixed(2)} mm</p>
      <p>径向误差：${errors.radialErrorMm.toFixed(2)} mm</p>
      <p>切向误差：${errors.tangentialErrorMm.toFixed(2)} mm</p>
      <p>方向角：${formatOptionalDeg(errors.directionErrorDeg)}</p>
      <p>瞄准方向误差：${formatOptionalDeg(errors.aimDirectionErrorDeg)}</p>
      <p>偏厚偏薄：${thickness}</p>
      <p>确认眼高：${confirmEyeHeightMm ?? "-"} mm</p>
    `;
  }

  function statusText(
    addressed: boolean,
    legal: boolean,
    issues: ReturnType<typeof layoutLegality>["issues"],
  ): string {
    if (phase === "setup") {
      return legal
        ? statusNote
        : `球位不合法：${issues.map(layoutIssueLabel).join("；")}`;
    }
    if (phase === "reveal") {
      return statusNote;
    }
    if (addressed) {
      return estimate
        ? "已放置估计点，可用方向键微调后确认。"
        : "已入位，请放置估计点。";
    }
    return "自由观察。未入位时不能放置，请先回到入位。";
  }

  function resize(): void {
    if (!viewport) {
      return;
    }
    renderer.setSize(viewport.clientWidth, viewport.clientHeight, false);
    camera.aspect = viewport.clientWidth / Math.max(viewport.clientHeight, 1);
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

  function near(point: Vec2, ball: Vec2): boolean {
    return Math.hypot(point.x - ball.x, point.y - ball.y) <= 42;
  }

  function bandLabel(band: "near" | "mid" | "far"): string {
    return band === "near" ? "近台" : band === "mid" ? "中台" : "远台";
  }
}
