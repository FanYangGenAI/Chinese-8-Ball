import {
  POCKET_IDS,
  aimErrors,
  estimatePocketResult,
  isBallOnTable,
  type PocketId,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CROUCH_MIN_EYE_HEIGHT_MM } from "../camera/observation";
import {
  TOP_DOWN_PAN_STEP_MM,
  TOP_DOWN_ZOOM_STEP_MM,
  VIEW_YAW_STEP_DEG,
  applyTrainingCamera,
  clampViewEyeHeight,
  currentEyePosition,
  currentLookTarget,
  cueToObjectDirection,
  defaultTrainingView,
  defaultLookPoint,
  enterTopDownView,
  evaluateAddress,
  isDefaultTopDownView,
  leaveAddressToFree,
  lookToward,
  orbitViewYaw,
  panTopDownView,
  snapToAddress,
  topDownPanFromDrag,
  zoomTopDownView,
  type TrainingViewState,
} from "../camera/training-view";
import { loadBrowserRuntimeConfig } from "../config/load-runtime";
import { isNudgeKey, nudgeEstimate, nudgeStepMm } from "../interaction/nudge";
import { pickBallCenterPlane, pickHorizontalPlane, pointerNdc } from "../interaction/plane-pick";
import { pickPocketAt, pocketOpeningCenter } from "../interaction/pocket-pick";
import { createTableScene } from "../scene/create-scene";
import { createTrainingOverlays } from "../scene/training-overlays";
import { DEFAULT_LAYOUT, PRESET_LAYOUTS } from "../training-layout";
import "../style.css";
import {
  BlindSetError,
  drawBlindSet,
  scoreBlindTrial,
  summarizeBlindTest,
  type BlindTrialPlan,
  type BlindTrialRecord,
  type ScoreSummary,
} from "./blind";
import { DrawLayoutError, drawBandLayout } from "./draw";
import {
  formatOptionalDeg,
  formatPocketConclusion,
  formatThicknessConclusion,
  layoutIssueLabel,
  layoutLegality,
  layoutTruth,
  pocketLabel,
  type DistanceBand,
} from "./layout-meta";
import {
  blindSessionPayload,
  postPracticeTrial,
  postSession,
  practiceSessionPayload,
  practiceTrialPayload,
  type PersistSession,
  type PersistTrial,
} from "./persist";
import {
  sceneVisibility,
  type MarkerStyle,
  type TrainingPhase,
} from "./visibility";

type ActiveLayout = {
  id: string;
  cue: Vec2;
  object: Vec2;
  pocketId: PocketId;
  distanceBand: DistanceBand;
};

type SessionMode = "practice" | "blind";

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
  let sessionMode: SessionMode = "practice";
  let estimate: Vec2 | null = null;
  let confirmEyeHeightMm: number | null = null;
  let drawSeed = 1;
  let statusNote = "先布置白球、目标球和目标袋口，确认合法后再开始作答。";
  let trialStartedAt = 0;
  let blindSeed = 2027;
  let blindPlans: BlindTrialPlan[] = [];
  let blindRecords: BlindTrialRecord[] = [];
  let blindIndex = 0;
  let blindSummary: ScoreSummary | null = null;
  let persistNote = "";
  let blindSessionId: string | null = null;
  let pendingBlindPayload: PersistSession | null = null;
  let practiceSessionId: string | null = null;
  let practiceSessionCreated = false;
  let practiceTrialIndex = 0;
  let pendingPracticeTrial: PersistTrial | null = null;
  let lastConfirmEye: { x: number; y: number; z: number } | null = null;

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
        <div class="actions">
          <button id="mode-practice" type="button" class="active">练习模式</button>
          <button id="mode-blind" type="button">十次盲测</button>
        </div>
        <div class="actions" id="setup-actions">
          <button id="draw-near" type="button">近台抽题</button>
          <button id="draw-mid" type="button">中台抽题</button>
          <button id="draw-far" type="button">远台抽题</button>
        </div>
        <p class="setup-label" id="pocket-label">目标袋口</p>
        <div class="pockets" id="pockets"></div>
        <p class="setup-label" id="preset-label">专项球型</p>
        <div class="presets" id="presets"></div>
        <div class="actions">
          <button id="start-trial" type="button">开始作答</button>
          <button id="start-blind" type="button">开始十次盲测</button>
          <button id="snap-address" type="button">回到入位</button>
          <button id="confirm" type="button">确认估计点</button>
          <button id="review-top" type="button">复位俯视</button>
          <button id="next-trial" type="button">下一题</button>
          <button id="retry-persist" type="button">重试入库</button>
        </div>
        <label class="slider"><span>眼高</span><strong id="eye-value"></strong><input id="eye" type="range" min="${CROUCH_MIN_EYE_HEIGHT_MM}" max="${runtime.player.eyeHeightMm}" step="1" /></label>
        <p class="readout"><span>站距</span><strong id="stance-value"></strong></p>
        <p class="readout"><span>视线俯仰</span><strong id="pitch-value"></strong></p>
        <div class="errors" id="errors"></div>
        <div class="summary" id="summary"></div>
        <p class="hint">布置阶段可拖动白球和目标球，也可点击袋口或左侧按钮选择目标袋口。左键绕台，滚轮调整站距。未放置估计点时，W / 上键升高眼高，S / 下键蹲下降低眼高，A / D 或左右键左右转看。入位后左键粗放估计点；已放置时用 WASD 或上下左右键按 1 mm 微调，Shift 为 5 mm。揭晓后复位俯视可用滚轮或 W / S 靠近远离，拖动或 A / D 平移。ESC 回到当前视角的默认状态。盲测中途刷新视为本场作废。</p>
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
  window.addEventListener("beforeunload", (event) => {
    if (blindInProgress()) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  resize();
  window.addEventListener("resize", resize);

  function markerStyle(): MarkerStyle {
    return sessionMode === "blind" && phase !== "reveal" && phase !== "blind-summary"
      ? "blind-marker"
      : "practice-ghost";
  }

  function blindInProgress(): boolean {
    return (
      sessionMode === "blind" &&
      blindPlans.length > 0 &&
      blindRecords.length < 10 &&
      phase !== "blind-summary"
    );
  }

  function answering(): boolean {
    return phase === "observe";
  }

  function bindControls(): void {
    const eye = input("#eye");
    eye.value = String(view.eyeHeightMm);

    eye.addEventListener("input", () => {
      setEyeHeight(Number(eye.value));
    });

    document.querySelector("#mode-practice")?.addEventListener("click", () => {
      if (blindInProgress()) {
        return;
      }
      sessionMode = "practice";
      resetToSetup();
    });
    document.querySelector("#mode-blind")?.addEventListener("click", () => {
      sessionMode = "blind";
      resetBlindIdle();
    });
    document.querySelector("#start-trial")?.addEventListener("click", startTrial);
    document.querySelector("#start-blind")?.addEventListener("click", startBlindTest);
    document.querySelector("#snap-address")?.addEventListener("click", () => {
      if (!answering()) {
        return;
      }
      view = snapToAddress(runtime, view, layout);
      render();
    });
    document.querySelector("#confirm")?.addEventListener("click", confirmEstimate);
    document.querySelector("#next-trial")?.addEventListener("click", () => {
      if (sessionMode === "blind") {
        resetBlindIdle();
        return;
      }
      resetToSetup();
    });
    document.querySelector("#retry-persist")?.addEventListener("click", () => {
      if (sessionMode === "blind") {
        void persistBlindSession();
        return;
      }
      void persistPracticeTrial();
    });
    document.querySelector("#review-top")?.addEventListener("click", () => {
      if (phase !== "reveal" && phase !== "blind-summary") {
        return;
      }
      view = enterTopDownView(view);
      render();
    });
    document.querySelector("#draw-near")?.addEventListener("click", () => drawBand("near"));
    document.querySelector("#draw-mid")?.addEventListener("click", () => drawBand("mid"));
    document.querySelector("#draw-far")?.addEventListener("click", () => drawBand("far"));
  }

  function bindPointer(target: HTMLElement): void {
    let dragging: "walk" | "pan" | "cue" | "object" | null = null;
    let activePointerId: number | null = null;
    let lastX = 0;
    let lastY = 0;
    target.addEventListener("contextmenu", (event) => event.preventDefault());
    const endDrag = (event?: PointerEvent): void => {
      if (event && activePointerId !== null && event.pointerId !== activePointerId) {
        return;
      }
      dragging = null;
      activePointerId = null;
    };
    target.addEventListener("pointerdown", (event) => {
      lastX = event.clientX;
      lastY = event.clientY;
      dragging = null;
      activePointerId = event.pointerId;
      const hit = pickBallCenterPlane(
        camera,
        pointerNdc(event, target),
        runtime.table.ballCenterFromFloorMm,
      );
      if (phase === "setup" && sessionMode === "practice" && event.button === 0 && hit) {
        if (near(hit, layout.cue)) {
          dragging = "cue";
        } else if (near(hit, layout.object)) {
          dragging = "object";
        }
      }
      if (
        !dragging &&
        phase === "setup" &&
        sessionMode === "practice" &&
        event.button === 0
      ) {
        const clothHit = pickHorizontalPlane(
          camera,
          pointerNdc(event, target),
          runtime.table.clothFromFloorMm,
        );
        const pocketId = clothHit ? pickPocketAt(clothHit, runtime) : null;
        if (pocketId) {
          selectPocket(pocketId);
          activePointerId = null;
          return;
        }
      }
      if (!dragging) {
        if (
          answering() &&
          event.button === 0 &&
          evaluateAddress(runtime, view, layout).addressed
        ) {
          if (hit) {
            estimate = hit;
            render();
          }
          activePointerId = null;
          return;
        }
        if (event.button !== 0) {
          activePointerId = null;
          return;
        }
        dragging = view.mode === "review" && view.reviewTopDown ? "pan" : "walk";
        if (dragging === "walk") {
          resumeWalkLook();
        }
      }
      target.setPointerCapture(event.pointerId);
    });
    target.addEventListener("pointermove", (event) => {
      if (!dragging || (activePointerId !== null && event.pointerId !== activePointerId)) {
        return;
      }
      if (event.buttons === 0) {
        endDrag();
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
      if (dragging === "pan") {
        const pan = topDownPanFromDrag(
          dx,
          dy,
          view.topDownHeightMm,
          view.fovDeg,
          target.clientHeight,
        );
        view = panTopDownView(view, pan.x, pan.y);
        render();
        return;
      }
      if (dragging === "walk") {
        view = {
          ...view,
          yawDeg: view.yawDeg + dx * 0.25,
        };
        resumeWalkLook();
        return;
      }
      render();
    });
    target.addEventListener("pointerup", endDrag);
    target.addEventListener("pointercancel", endDrag);
    target.addEventListener("lostpointercapture", endDrag);
    target.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        if (view.mode === "review" && view.reviewTopDown) {
          view = zoomTopDownView(view, event.deltaY * 1.1);
          render();
          return;
        }
        if (
          phase !== "reveal" &&
          phase !== "blind-summary" &&
          view.mode === "address"
        ) {
          view = leaveAddressToFree(runtime, view, layout);
        }
        const reviewing = phase === "reveal" || phase === "blind-summary";
        view = {
          ...view,
          mode: reviewing ? "review" : "free",
          reviewTopDown: false,
          reviewEye: null,
          stanceDistanceMm: Math.min(
            900,
            Math.max(
              reviewing ? 0 : 200,
              view.stanceDistanceMm + event.deltaY * 0.35,
            ),
          ),
        };
        render();
      },
      { passive: false },
    );
  }

  function resumeWalkLook(): void {
    if (
      phase !== "reveal" &&
      phase !== "blind-summary" &&
      view.mode === "address"
    ) {
      view = leaveAddressToFree(runtime, view, layout);
    }
    const eye = currentEyePosition(runtime, view, layout);
    view = {
      ...view,
      mode: phase === "reveal" || phase === "blind-summary" ? "review" : "free",
      reviewTopDown: false,
      reviewEye: null,
      lookHeadingDeg: view.lookCustomized
        ? lookToward(eye, defaultLookPoint(runtime, layout)).headingDeg
        : view.lookHeadingDeg,
    };
    render();
  }

  function estimateNudgeActive(): boolean {
    return Boolean(
      answering() &&
        estimate &&
        evaluateAddress(runtime, view, layout).addressed,
    );
  }

  function setEyeHeight(eyeHeightMm: number): void {
    view = {
      ...view,
      eyeHeightMm: clampViewEyeHeight(runtime, eyeHeightMm),
      lookCustomized: view.mode === "address" ? view.lookCustomized : false,
    };
    if (view.mode === "address") {
      view = snapToAddress(runtime, view, layout);
    }
    render();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      resetViewAdjustment();
      return;
    }
    if (estimateNudgeActive() && estimate && isNudgeKey(event.key)) {
      const direction = cueToObjectDirection(layout);
      if (!direction) {
        return;
      }
      event.preventDefault();
      estimate = nudgeEstimate(estimate, event.key, direction, nudgeStepMm(event.shiftKey));
      render();
      return;
    }
    if (adjustViewWithKey(event)) {
      return;
    }
    const standUp = event.key === "ArrowUp" || event.key === "w" || event.key === "W";
    const crouchDown = event.key === "ArrowDown" || event.key === "s" || event.key === "S";
    if (standUp || crouchDown) {
      event.preventDefault();
      setEyeHeight(view.eyeHeightMm + (standUp ? 10 : -10));
    }
  }

  function adjustViewWithKey(event: KeyboardEvent): boolean {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const stepScale = event.shiftKey ? 3 : 1;
    if (view.mode === "review" && view.reviewTopDown) {
      if (key === "a" || key === "ArrowLeft") {
        event.preventDefault();
        view = panTopDownView(view, -TOP_DOWN_PAN_STEP_MM * stepScale, 0);
        render();
        return true;
      }
      if (key === "d" || key === "ArrowRight") {
        event.preventDefault();
        view = panTopDownView(view, TOP_DOWN_PAN_STEP_MM * stepScale, 0);
        render();
        return true;
      }
      if (key === "w" || key === "ArrowUp") {
        event.preventDefault();
        view = zoomTopDownView(view, -TOP_DOWN_ZOOM_STEP_MM * stepScale);
        render();
        return true;
      }
      if (key === "s" || key === "ArrowDown") {
        event.preventDefault();
        view = zoomTopDownView(view, TOP_DOWN_ZOOM_STEP_MM * stepScale);
        render();
        return true;
      }
      return false;
    }
    if (key === "a" || key === "ArrowLeft" || key === "d" || key === "ArrowRight") {
      event.preventDefault();
      const delta = (key === "a" || key === "ArrowLeft" ? -1 : 1) * VIEW_YAW_STEP_DEG * stepScale;
      if (view.mode === "address") {
        view = leaveAddressToFree(runtime, view, layout);
      }
      if (phase === "reveal" || phase === "blind-summary") {
        view = { ...view, mode: "review", reviewEye: null };
      }
      view = orbitViewYaw(view, delta);
      resumeWalkLook();
      return true;
    }
    return false;
  }

  function resetViewAdjustment(): void {
    if (view.mode === "review" && view.reviewTopDown) {
      if (!isDefaultTopDownView(view)) {
        view = enterTopDownView(view);
        render();
        return;
      }
      if (lastConfirmEye) {
        view = {
          ...view,
          mode: "review",
          reviewTopDown: false,
          reviewEye: lastConfirmEye,
          eyeHeightMm: lastConfirmEye.z,
        };
        render();
      }
      return;
    }
    if (phase === "reveal" || phase === "blind-summary") {
      if (lastConfirmEye) {
        view = {
          ...defaultTrainingView(runtime),
          mode: "review",
          reviewEye: lastConfirmEye,
          eyeHeightMm: lastConfirmEye.z,
        };
        render();
      }
      return;
    }
    if (view.mode === "address") {
      view = snapToAddress(runtime, defaultTrainingView(runtime), layout);
      render();
      return;
    }
    view = defaultTrainingView(runtime);
    render();
  }

  function startTrial(): void {
    if (sessionMode !== "practice") {
      return;
    }
    const legality = layoutLegality(runtime, layout);
    if (!legality.legal) {
      statusNote = `球位不合法：${legality.issues.map(layoutIssueLabel).join("；")}`;
      render();
      return;
    }
    beginObserve("自由观察后回到入位，再放置估计点。");
  }

  function startBlindTest(): void {
    const accepted = window.confirm(
      "开始十次盲测后，中途刷新视为本场作废，未完成成绩不会揭晓。是否开始？",
    );
    if (!accepted) {
      return;
    }
    try {
      blindSeed = Date.now() % 100000;
      blindPlans = drawBlindSet(runtime, blindSeed);
      blindRecords = [];
      blindIndex = 0;
      blindSummary = null;
      persistNote = "";
      sessionMode = "blind";
      loadBlindTrial(0);
    } catch (error) {
      statusNote =
        error instanceof BlindSetError
          ? "盲测抽题失败：达到重抽上限。"
          : "盲测抽题失败。";
      render();
    }
  }

  function loadBlindTrial(index: number): void {
    const plan = blindPlans[index];
    layout = { ...plan.layout, cue: { ...plan.layout.cue }, object: { ...plan.layout.object } };
    beginObserve(`第 ${index + 1} / 10 题。全部完成前不显示答案。`);
  }

  function beginObserve(note: string): void {
    phase = "observe";
    estimate = null;
    confirmEyeHeightMm = null;
    trialStartedAt = Date.now();
    view = defaultTrainingView(runtime);
    statusNote = note;
    render();
  }

  function confirmEstimate(): void {
    if (!answering() || !estimate) {
      return;
    }
    if (!evaluateAddress(runtime, view, layout).addressed) {
      return;
    }
    const eye = currentEyePosition(runtime, view, layout);
    lastConfirmEye = eye;
    confirmEyeHeightMm = eye.z;
    if (sessionMode === "blind") {
      const plan = blindPlans[blindIndex];
      blindRecords.push(
        scoreBlindTrial(runtime, plan, estimate, {
          elapsedMs: Date.now() - trialStartedAt,
          addressEyeHeightMm: eye.z,
          addressEye: eye,
        }),
      );
      if (blindRecords.length < 10) {
        blindIndex += 1;
        loadBlindTrial(blindIndex);
        return;
      }
      blindSummary = summarizeBlindTest(blindRecords);
      phase = "blind-summary";
      estimate = blindRecords[9].estimate;
      view = { ...view, mode: "review", reviewTopDown: false, reviewEye: eye };
      statusNote = "十次盲测已完成。成绩含鼠标和方向键操作误差。";
      render();
      void persistBlindSession();
      return;
    }
    phase = "reveal";
    view = {
      ...view,
      mode: "review",
      reviewTopDown: false,
      reviewEye: eye,
    };
    statusNote = "已确认。现在可以对照估计点与正确假想球。";
    render();
    void persistPracticeTrial();
  }

  function resetToSetup(): void {
    sessionMode = "practice";
    phase = "setup";
    estimate = null;
    confirmEyeHeightMm = null;
    view = defaultTrainingView(runtime);
    statusNote = "先布置白球、目标球和目标袋口，确认合法后再开始作答。";
    persistNote = "";
    renderPockets();
    render();
  }

  function resetBlindIdle(): void {
    sessionMode = "blind";
    phase = "setup";
    blindPlans = [];
    blindRecords = [];
    blindSummary = null;
    estimate = null;
    view = defaultTrainingView(runtime);
    statusNote = "十次盲测开始前会提示：中途刷新视为本场作废。";
    persistNote = "";
    blindSessionId = null;
    pendingBlindPayload = null;
    render();
  }

  function reviewBlindTrial(index: number): void {
    const record = blindRecords[index];
    if (!record || (phase !== "blind-summary" && phase !== "reveal")) {
      return;
    }
    layout = {
      ...record.layout,
      cue: { ...record.layout.cue },
      object: { ...record.layout.object },
    };
    estimate = { ...record.estimate };
    confirmEyeHeightMm = record.addressEyeHeightMm;
    phase = "reveal";
    view = {
      ...defaultTrainingView(runtime),
      mode: "review",
      reviewEye: record.addressEye,
      eyeHeightMm: record.addressEyeHeightMm,
    };
    statusNote = `正在回看第 ${index + 1} 题。`;
    render();
  }

  function drawBand(band: "near" | "mid" | "far"): void {
    if (sessionMode !== "practice" || phase !== "setup") {
      return;
    }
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
        if (phase !== "setup" || sessionMode !== "practice") {
          return;
        }
        selectPocket(button.getAttribute("data-pocket") as PocketId);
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
        if (sessionMode !== "practice" || phase !== "setup") {
          return;
        }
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
    const visibility = sceneVisibility(phase, Boolean(estimate), markerStyle());
    const pocketShot =
      visibility.showHelpers && estimate
        ? estimatePocketResult({
            cueCenter: layout.cue,
            objectCenter: layout.object,
            estimate,
            pocketId: layout.pocketId,
            table: runtime.table,
          })
        : null;
    overlays.update(
      {
        estimate,
        trueGhost: truth?.ghost ?? null,
        cue: layout.cue,
        object: layout.object,
        pocketAim: truth?.pocketAim ?? layout.object,
        pocketOpening: pocketOpeningCenter(runtime, layout.pocketId),
        windowLeftEnd: pocketShot?.window?.leftEnd ?? null,
        windowRightEnd: pocketShot?.window?.rightEnd ?? null,
        estimatePathEnd: pocketShot?.hitPoint ?? null,
        estimateHitPoint: pocketShot?.hitPoint ?? null,
        showEstimateGhost: visibility.showEstimateGhost,
        showBlindMarker: visibility.showBlindMarker,
        showTrueGhost: visibility.showTrueGhost,
        showHelpers: visibility.showHelpers,
        showTargetPocket: true,
      },
      runtime.table.ballCenterFromFloorMm,
    );
    applyTrainingCamera(camera, runtime, view, layout);
    renderer.render(tableScene.scene, camera);
    updateHud();
  }

  function updateHud(): void {
    const address = evaluateAddress(runtime, view, layout);
    const canPlace = answering() && address.addressed;
    const legality = layoutLegality(runtime, layout);
    const reviewing = phase === "reveal" || phase === "blind-summary";
    setText("#eye-value", `${view.eyeHeightMm} mm`);
    const eyeSlider = document.querySelector<HTMLInputElement>("#eye");
    if (eyeSlider && document.activeElement !== eyeSlider) {
      eyeSlider.value = String(view.eyeHeightMm);
    }
    setText("#stance-value", `${Math.round(view.stanceDistanceMm)} mm`);
    const eye = currentEyePosition(runtime, view, layout);
    const look = currentLookTarget(runtime, view, layout);
    setText("#pitch-value", `${lookToward(eye, look).pitchDeg.toFixed(1)}°`);
    const place = document.querySelector("#place-flag");
    if (place) {
      place.textContent = canPlace ? "可放置：打开" : "可放置：关闭";
      place.classList.toggle("ready", canPlace);
    }
    setText("#status", statusText(address.addressed, legality.legal, legality.issues));
    toggleDisabled("#confirm", !(canPlace && estimate));
    toggleDisabled("#start-trial", sessionMode !== "practice" || phase !== "setup" || !legality.legal);
    toggleDisabled("#start-blind", !(sessionMode === "blind" && phase === "setup"));
    toggleDisabled("#snap-address", !answering());
    toggleDisabled("#review-top", !reviewing);
    toggleDisabled("#next-trial", sessionMode === "practice" ? phase !== "reveal" : phase !== "blind-summary" && phase !== "reveal");
    toggleDisabled(
      "#retry-persist",
      !(
        persistNote.includes("失败") &&
        ((sessionMode === "blind" && pendingBlindPayload) ||
          (sessionMode === "practice" && pendingPracticeTrial))
      ),
    );
    toggleDisabled("#draw-near", sessionMode !== "practice" || phase !== "setup");
    toggleDisabled("#draw-mid", sessionMode !== "practice" || phase !== "setup");
    toggleDisabled("#draw-far", sessionMode !== "practice" || phase !== "setup");
    document.querySelector("#mode-practice")?.classList.toggle("active", sessionMode === "practice");
    document.querySelector("#mode-blind")?.classList.toggle("active", sessionMode === "blind");
    const setupVisible = sessionMode === "practice";
    const canEditLayout = setupVisible && phase === "setup";
    setHidden("#setup-actions", !setupVisible);
    setHidden("#pockets", !setupVisible);
    setHidden("#presets", !setupVisible);
    setHidden("#pocket-label", !setupVisible);
    setHidden("#preset-label", !setupVisible);
    document.querySelectorAll<HTMLButtonElement>("#pockets button, #presets button").forEach((button) => {
      button.disabled = !canEditLayout;
    });
    renderErrors();
    renderSummary();
    const meta = document.querySelector("#meta");
    if (meta) {
      const lines = [
        `mode: ${sessionMode}`,
        `phase: ${phase}`,
        `layout: ${layout.id} / ${layout.pocketId}`,
        `eye height: ${view.eyeHeightMm} mm`,
        `addressed: ${address.addressed ? "yes" : "no"}`,
      ];
      if (sessionMode === "blind" && phase !== "blind-summary" && phase !== "reveal") {
        lines.push(`trial: ${Math.min(blindIndex + 1, 10)} / 10`);
      }
      if (phase === "setup" && sessionMode === "practice") {
        lines.push(
          legality.legal
            ? "layout legal"
            : `layout illegal: ${legality.issues.map(layoutIssueLabel).join(", ")}`,
        );
      }
      if ((phase === "reveal" || phase === "blind-summary") && estimate) {
        const truth = layoutTruth(runtime, layout, layout.distanceBand);
        if (truth) {
          lines.push(
            `estimate: (${estimate.x.toFixed(1)}, ${estimate.y.toFixed(1)})`,
            `ghost: (${truth.ghost.x.toFixed(1)}, ${truth.ghost.y.toFixed(1)})`,
          );
        }
      }
      if (persistNote) {
        lines.push(persistNote);
      }
      meta.textContent = lines.join("\n");
    }
  }

  function renderErrors(): void {
    const host = document.querySelector("#errors");
    if (!host) {
      return;
    }
    const visibility = sceneVisibility(phase, Boolean(estimate), markerStyle());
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
    const thickness = formatThicknessConclusion(
      errors.thickness.kind,
      errors.thickness.kind === "hit" || errors.thickness.kind === "graze"
        ? errors.thickness.thicknessDelta
        : null,
    );
    const pocketShot = estimatePocketResult({
      cueCenter: layout.cue,
      objectCenter: layout.object,
      estimate,
      pocketId: layout.pocketId,
      table: runtime.table,
    });
    const hitText = pocketShot.hitPoint
      ? `预瞄落点：(${pocketShot.hitPoint.x.toFixed(1)}, ${pocketShot.hitPoint.y.toFixed(1)})`
      : "预瞄落点：无法确定";
    host.innerHTML = `
      <p class="legend"><span class="swatch estimate"></span>青色：你的估计点</p>
      <p class="legend"><span class="swatch truth"></span>橙色：正确假想球</p>
      <p class="legend"><span class="swatch window"></span>绿线：两帮之间的入球区间</p>
      <p class="legend"><span class="swatch hit"></span>青点：预瞄会打到的位置</p>
      <p>球心位置误差：${errors.positionErrorMm.toFixed(2)} mm</p>
      <p>径向误差：${errors.radialErrorMm.toFixed(2)} mm</p>
      <p>切向误差：${errors.tangentialErrorMm.toFixed(2)} mm</p>
      <p>方向角：${formatOptionalDeg(errors.directionErrorDeg)}</p>
      <p>瞄准方向误差：${formatOptionalDeg(errors.aimDirectionErrorDeg)}</p>
      <p>厚薄结论：${thickness}</p>
      <p>${hitText}</p>
      <p>入球结论：${formatPocketConclusion(pocketShot.kind)}</p>
      <p>确认眼高：${confirmEyeHeightMm ?? "-"} mm</p>
    `;
  }

  function renderSummary(): void {
    const host = document.querySelector("#summary");
    if (!host) {
      return;
    }
    if (!blindSummary || (phase !== "blind-summary" && phase !== "reveal") || sessionMode !== "blind") {
      host.innerHTML = "";
      return;
    }
    const summary = blindSummary;
    host.innerHTML = `
      <p>主阈值 10 mm 达标率：${(summary.accuracy10 * 100).toFixed(1)}%（${summary.within10Count}/10）</p>
      <p>5 mm 达标率：${(summary.accuracy5 * 100).toFixed(1)}%（${summary.within5Count}/10）</p>
      <p>15 mm 达标率：${(summary.accuracy15 * 100).toFixed(1)}%（${summary.within15Count}/10）</p>
      <p>位置误差平均绝对 / 有符号均值 / 标准差：${summary.position.meanAbs.toFixed(2)} / ${summary.position.signedMean.toFixed(2)} / ${summary.position.std.toFixed(2)} mm</p>
      <p>径向误差平均绝对 / 有符号均值 / 标准差：${summary.radial.meanAbs.toFixed(2)} / ${summary.radial.signedMean.toFixed(2)} / ${summary.radial.std.toFixed(2)} mm</p>
      <p>切向误差平均绝对 / 有符号均值 / 标准差：${summary.tangential.meanAbs.toFixed(2)} / ${summary.tangential.signedMean.toFixed(2)} / ${summary.tangential.std.toFixed(2)} mm</p>
      <p>近台 / 中台 / 远台 10 mm 达标：${summary.byBand.near.within10Count}/${summary.byBand.near.count}，${summary.byBand.mid.within10Count}/${summary.byBand.mid.count}，${summary.byBand.far.within10Count}/${summary.byBand.far.count}</p>
      <p>左切 / 右切 10 mm 达标：${summary.bySide.left.within10Count}/${summary.bySide.left.count}，${summary.bySide.right.within10Count}/${summary.bySide.right.count}</p>
      <p>方向角有效题数：${summary.directionDefinedCount}；瞄准方向有效题数：${summary.aimDirectionDefinedCount}</p>
      <p>单场分组结果只作参考。成绩含操作误差。</p>
      <div class="trial-review">
        ${blindRecords
          .map(
            (record, index) =>
              `<button type="button" data-review="${index}">第${index + 1}题 ${record.positionErrorMm.toFixed(1)} mm</button>`,
          )
          .join("")}
      </div>
    `;
    host.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        reviewBlindTrial(Number(button.getAttribute("data-review")));
      });
    });
  }

  function statusText(
    addressed: boolean,
    legal: boolean,
    issues: ReturnType<typeof layoutLegality>["issues"],
  ): string {
    if (phase === "setup") {
      if (sessionMode === "blind") {
        return statusNote;
      }
      const pocket = `当前目标袋口：${pocketLabel(layout.pocketId)}。`;
      return legal
        ? `${pocket}${statusNote}`
        : `球位不合法：${issues.map(layoutIssueLabel).join("；")}。${pocket}`;
    }
    if (phase === "reveal" || phase === "blind-summary") {
      return statusNote;
    }
    const pocket = `目标袋口：${pocketLabel(layout.pocketId)}。`;
    if (addressed) {
      return estimate
        ? `已放置估计点，可用 WASD 或方向键微调后确认。${pocket}`
        : `已入位，请放置估计点。${pocket}`;
    }
    return `${statusNote || "自由观察。未入位时不能放置，请先回到入位。"}${pocket}`;
  }

  function selectPocket(pocketId: PocketId): void {
    if (phase !== "setup" || sessionMode !== "practice") {
      return;
    }
    layout = {
      ...layout,
      pocketId,
      distanceBand: layout.distanceBand === "preset" ? "preset" : "custom",
    };
    renderPockets();
    render();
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

  function toggleDisabled(selector: string, disabled: boolean): void {
    const element = document.querySelector<HTMLButtonElement>(selector);
    if (element) {
      element.disabled = disabled;
    }
  }

  function setHidden(selector: string, hidden: boolean): void {
    const element = document.querySelector<HTMLElement>(selector);
    if (element) {
      element.hidden = hidden;
    }
  }

  function near(point: Vec2, ball: Vec2): boolean {
    return Math.hypot(point.x - ball.x, point.y - ball.y) <= 42;
  }

  function bandLabel(band: "near" | "mid" | "far"): string {
    return band === "near" ? "近台" : band === "mid" ? "中台" : "远台";
  }

  async function persistBlindSession(): Promise<void> {
    if (!blindSummary || blindRecords.length !== 10) {
      return;
    }
    if (!blindSessionId) {
      blindSessionId = crypto.randomUUID();
    }
    pendingBlindPayload = blindSessionPayload(
      blindSessionId,
      blindSeed,
      runtime,
      blindRecords,
      blindSummary,
      {
        width: viewport?.clientWidth ?? 0,
        height: viewport?.clientHeight ?? 0,
      },
    );
    try {
      await postSession(pendingBlindPayload);
      persistNote = "盲测成绩已写入本机数据库。";
      pendingBlindPayload = null;
    } catch {
      persistNote = "入库失败，当场分析结果仍保留，可重试。";
    }
    render();
  }

  async function persistPracticeTrial(): Promise<void> {
    if (sessionMode !== "practice" || phase !== "reveal" || !estimate) {
      return;
    }
    const eye = lastConfirmEye ?? currentEyePosition(runtime, view, layout);
    const truth = layoutTruth(runtime, layout, layout.distanceBand);
    if (!truth) {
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
      return;
    }
    try {
      if (!practiceSessionId) {
        practiceSessionId = crypto.randomUUID();
      }
      if (!pendingPracticeTrial) {
        pendingPracticeTrial = practiceTrialPayload({
          sessionId: practiceSessionId,
          trialIndex: practiceTrialIndex,
          layoutId: layout.id,
          distanceBand: layout.distanceBand,
          pocketId: layout.pocketId,
          cue: layout.cue,
          object: layout.object,
          estimate,
          truth,
          errors: {
            positionErrorMm: errors.positionErrorMm,
            radialErrorMm: errors.radialErrorMm,
            tangentialErrorMm: errors.tangentialErrorMm,
            directionErrorDeg: errors.directionErrorDeg,
            aimDirectionErrorDeg: errors.aimDirectionErrorDeg,
            thicknessKind: errors.thickness.kind,
            thicknessDelta:
              errors.thickness.kind === "hit" || errors.thickness.kind === "graze"
                ? errors.thickness.thicknessDelta
                : null,
          },
          elapsedMs: Date.now() - trialStartedAt,
          addressEye: eye,
        });
      }
      if (!practiceSessionCreated) {
        await postSession(
          practiceSessionPayload(practiceSessionId, runtime, {
            width: viewport?.clientWidth ?? 0,
            height: viewport?.clientHeight ?? 0,
          }),
        );
        practiceSessionCreated = true;
      }
      await postPracticeTrial(practiceSessionId, pendingPracticeTrial);
      practiceTrialIndex += 1;
      pendingPracticeTrial = null;
      persistNote = "练习记录已追加，不计入盲测达标率。";
    } catch {
      persistNote = "练习入库失败，当场分析结果仍保留，可重试。";
    }
    render();
  }
}
