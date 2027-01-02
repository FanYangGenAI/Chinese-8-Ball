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
  VIEW_LOOK_STEP_DEG,
  VIEW_YAW_STEP_DEG,
  addressEyePosition,
  adjustObserveDistance,
  applyTrainingCamera,
  clampViewEyeHeight,
  currentEyePosition,
  currentLookTarget,
  cueToObjectDirection,
  defaultTrainingView,
  enterTopDownView,
  evaluateAddress,
  isShotLineApproach,
  lookToward,
  orbitViewYaw,
  panTopDownView,
  releaseAddressToApproach,
  snapToAddress,
  topDownPanFromDrag,
  turnObserveLook,
  zoomTopDownView,
  type TrainingViewState,
} from "../camera/training-view";
import { loadBrowserRuntimeConfig } from "../config/load-runtime";
import { isNudgeKey, nudgeEstimate, nudgeStepMm } from "../interaction/nudge";
import { pickBallCenterPlane, pickHorizontalPlane, pointerNdc } from "../interaction/plane-pick";
import { pickPocketAt, pocketOpeningCenter } from "../interaction/pocket-pick";
import { createTableScene } from "../scene/create-scene";
import { createTrainingOverlays } from "../scene/training-overlays";
import { DEFAULT_LAYOUT, PRESET_LAYOUTS, presetLabel } from "../training-layout";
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
import { DrawLayoutError, drawBandLayout, drawRandomBandLayout } from "./draw";
import {
  constrainAngularEstimate,
  constrainRadialEstimate,
  nudgeAblationEstimate,
} from "./ablation";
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
  hasSeenLayout,
  layoutSeenKey,
  loadMarkerStyle,
  loadPendingBlind,
  markLayoutSeen,
  saveMarkerStyle,
  savePendingBlind,
  clearPendingBlind,
  trainingSource,
} from "./local-store";
import {
  ablationSessionPayload,
  blindSessionPayload,
  motorBaselineSessionPayload,
  postPracticeTrial,
  postSession,
  practiceSessionPayload,
  practiceTrialPayload,
  type PersistSession,
  type PersistTrial,
  type TrialPersistExtras,
} from "./persist";
import { dequeuePracticeTrial, enqueuePracticeTrial } from "./practice-queue";
import { TrialTelemetry } from "./trial-telemetry";
import {
  sceneVisibility,
  type DrillKind,
  type MarkerStyle,
  type TrainingPhase,
} from "./visibility";

type ActiveLayout = {
  id: string;
  cue: Vec2;
  object: Vec2;
  pocketId: PocketId;
  distanceBand: DistanceBand;
  seed?: number;
};

type SessionMode = "practice" | "blind" | "motor" | "radial" | "angular";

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
  const practiceSeed = Date.now() % 1_000_000_000;
  const recordSource = trainingSource();
  let drawSeed = practiceSeed;
  let statusNote = "先布置白球、目标球和目标袋口，确认合法后再开始作答。";
  let trialStartedAt = 0;
  let trialTelemetry: TrialTelemetry | null = null;
  let currentDrawSeed: number | null = null;
  let currentSeenBefore = false;
  let blindSeed = 2027;
  let blindPlans: BlindTrialPlan[] = [];
  let blindRecords: BlindTrialRecord[] = [];
  let blindIndex = 0;
  let blindSummary: ScoreSummary | null = null;
  let persistNote = "";
  let persistFailed = false;
  let blindSessionId: string | null = null;
  let pendingBlindPayload: PersistSession | null = null;
  let practiceSessionId: string | null = null;
  let practiceSessionCreated = false;
  let practiceTrialIndex = 0;
  let practiceQueue: PersistTrial[] = [];
  let practiceFlushing = false;
  let drillSessionId: string | null = null;
  let drillSessionCreated = false;
  let drillSessionMode: "radial_training" | "angular_training" | null = null;
  let drillTrialIndex = 0;
  let drillQueue: PersistTrial[] = [];
  let drillFlushing = false;
  let lastConfirmEye: { x: number; y: number; z: number } | null = null;
  let motorRecords: PersistTrial[] = [];
  let motorIndex = 0;
  let motorSessionId: string | null = null;
  let selectedMarkerStyle: MarkerStyle = loadMarkerStyle();
  let panelCollapsed = false;

  const tableScene = createTableScene(runtime);
  const overlays = createTrainingOverlays(runtime.table.ballRadiusMm);
  tableScene.scene.add(overlays.group);
  tableScene.setGhostVisible(false);

  app.innerHTML = `
    <div class="shell">
      <aside class="panel">
        <div class="panel-head">
          <h1>假想球训练</h1>
          <button id="collapse-panel" type="button">收起</button>
        </div>
        <p class="status" id="status"></p>
        <p class="place-flag" id="place-flag">可放置：关闭</p>
        <div class="modes">
          <button id="mode-practice" type="button" class="active">练习模式</button>
          <button id="mode-radial" type="button">径向专项</button>
          <button id="mode-angular" type="button">角度专项</button>
          <button id="mode-blind" type="button">十次盲测</button>
          <button id="mode-motor" type="button">操作基线</button>
        </div>
        <p class="setup-label" id="marker-label">放置标记</p>
        <div class="marker-actions" id="marker-actions">
          <button id="marker-ghost" type="button">假想球</button>
          <button id="marker-cross" type="button">进球点</button>
        </div>
        <div class="setup-actions" id="setup-actions">
          <button id="draw-near" type="button">近台</button>
          <button id="draw-mid" type="button">中台</button>
          <button id="draw-far" type="button">远台</button>
        </div>
        <p class="setup-label" id="pocket-label">目标袋口</p>
        <div class="pockets" id="pockets"></div>
        <p class="setup-label" id="preset-label">专项球型</p>
        <div class="presets" id="presets"></div>
        <div class="actions" id="trial-actions">
          <button id="start-trial" type="button">开始作答</button>
          <button id="start-blind" type="button">开始十次盲测</button>
          <button id="start-motor" type="button">开始操作基线</button>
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
        <details class="hint-box">
          <summary>操作说明</summary>
          <p class="hint">布置阶段可拖动白球和目标球，也可点击袋口或左侧按钮选择目标袋口。左键绕台，滚轮调整站距。站到母球后方后再向前滚轮，可以沿击球线靠近。未放置估计点时，W / 上键升高眼高，S / 下键蹲下降低眼高，A / D 或左右键左右转看。回到击球线附近后，左键粗放估计点；已放置时用 WASD 或上下左右键按 1 mm 微调，Shift 为 5 mm。“回到入位”只作辅助吸附。揭晓后复位俯视可用滚轮或 W / S 靠近远离，拖动或 A / D 平移。点“回到入位”或按 ESC 回到确认时的入位角度。盲测进行中不能直接清场；成绩未入库前不能结束本场。放置标记可在假想球和进球点之间选择，练习、盲测、操作基线和两个专项都共用这一选择。径向专项作答时给出进球线，估计点只能沿进球线移动。角度专项作答时给出一个球径圆周，估计点只能沿圆周移动，进球线等到确认后再显示。专项成绩单独入库，不计入盲测达标率。操作基线会显示可见目标点，结果单独入库。操作基线进行中可点“退出基线”或切回练习模式。盲测中途刷新视为本场作废。开始作答后侧栏会收起，可点“菜单”再打开。</p>
          <p class="hint"><a href="?dev=1">袋口几何核对入口</a></p>
          <pre class="meta" id="meta"></pre>
        </details>
      </aside>
      <div class="viewport" id="viewport">
        <div class="play-hud" id="play-hud" hidden>
          <div class="play-hud-bar">
            <button id="expand-panel" type="button">菜单</button>
            <p class="status" id="hud-status"></p>
            <p class="place-flag" id="hud-place">可放置：关闭</p>
          </div>
          <div class="play-hud-actions">
            <button id="hud-start-trial" type="button">开始作答</button>
            <button id="hud-start-blind" type="button">开始十次盲测</button>
            <button id="hud-start-motor" type="button">开始操作基线</button>
            <button id="hud-snap-address" type="button">回到入位</button>
            <button id="hud-confirm" type="button">确认估计点</button>
            <button id="hud-review-top" type="button">复位俯视</button>
            <button id="hud-next-trial" type="button">下一题</button>
            <button id="hud-retry-persist" type="button">重试入库</button>
          </div>
          <div class="errors" id="hud-errors"></div>
          <div class="summary" id="hud-summary"></div>
        </div>
      </div>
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
    if (blindInProgress() || pendingBlindPayload) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  resize();
  window.addEventListener("resize", resize);
  restorePendingBlind();

  function markerStyle(): MarkerStyle {
    return selectedMarkerStyle === "blind-marker" ? "blind-marker" : "practice-ghost";
  }

  function layoutSetupMode(): boolean {
    return sessionMode === "practice" || sessionMode === "radial" || sessionMode === "angular";
  }

  function drillKind(): DrillKind {
    if (sessionMode === "radial" || sessionMode === "angular") {
      return sessionMode;
    }
    return "none";
  }

  function currentDrillTruth() {
    return layoutTruth(runtime, layout, layout.distanceBand);
  }

  function constrainEstimate(raw: Vec2): Vec2 {
    const truth = currentDrillTruth();
    if (!truth) {
      return raw;
    }
    if (sessionMode === "radial") {
      return constrainRadialEstimate(
        raw,
        layout.object,
        truth.pottingDirection,
        runtime.table,
      );
    }
    if (sessionMode === "angular") {
      return constrainAngularEstimate(
        raw,
        layout.object,
        truth.pottingDirection,
        runtime.table.ballDiameterMm,
      );
    }
    return raw;
  }

  function markerChoiceLocked(): boolean {
    return blindInProgress() || phase === "observe";
  }

  function setMarkerStyle(style: MarkerStyle): void {
    if (markerChoiceLocked() || (style !== "practice-ghost" && style !== "blind-marker")) {
      return;
    }
    selectedMarkerStyle = style;
    saveMarkerStyle(style);
    render();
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

  function blindResultsLocked(): boolean {
    return Boolean(pendingBlindPayload);
  }

  function tickTelemetry(): void {
    if (!answering() || !trialTelemetry) {
      return;
    }
    trialTelemetry.tick(
      Date.now(),
      evaluateAddress(runtime, view, layout).addressed,
      view.eyeHeightMm,
      runtime.player.eyeHeightMm,
      view.yawDeg,
    );
  }

  function currentPersistExtras(): TrialPersistExtras {
    const now = Date.now();
    tickTelemetry();
    const telemetry =
      trialTelemetry?.snapshot(now) ??
      new TrialTelemetry(trialStartedAt || now, view.eyeHeightMm, view.yawDeg).snapshot(now);
    const eye = currentEyePosition(runtime, view, layout);
    const look = lookToward(eye, currentLookTarget(runtime, view, layout));
    return {
      telemetry,
      confirmLookHeadingDeg: look.headingDeg,
      confirmLookPitchDeg: look.pitchDeg,
      viewportWidth: viewport?.clientWidth ?? 0,
      viewportHeight: viewport?.clientHeight ?? 0,
      markerStyle: markerStyle(),
      seenBefore: currentSeenBefore,
      drawSeed: currentDrawSeed,
    };
  }

  function bindControls(): void {
    const eye = input("#eye");
    eye.value = String(view.eyeHeightMm);

    eye.addEventListener("input", () => {
      setEyeHeight(Number(eye.value));
    });

    document.querySelector("#mode-practice")?.addEventListener("click", () => {
      if (blindInProgress() || !confirmLeaveMotor()) {
        return;
      }
      resetToSetup("practice");
    });
    document.querySelector("#mode-radial")?.addEventListener("click", () => {
      if (blindInProgress() || !confirmLeaveMotor()) {
        return;
      }
      enterDrillMode("radial");
    });
    document.querySelector("#mode-angular")?.addEventListener("click", () => {
      if (blindInProgress() || !confirmLeaveMotor()) {
        return;
      }
      enterDrillMode("angular");
    });
    document.querySelector("#mode-blind")?.addEventListener("click", () => {
      if (blindInProgress() || !confirmLeaveMotor()) {
        return;
      }
      if (blindResultsLocked() && !window.confirm("盲测成绩尚未入库。放弃本机未写入成绩并离开？")) {
        return;
      }
      sessionMode = "blind";
      resetBlindIdle();
    });
    document.querySelector("#mode-motor")?.addEventListener("click", () => {
      if (blindInProgress()) {
        return;
      }
      if (sessionMode === "motor" && (phase === "observe" || phase === "reveal")) {
        if (!confirmLeaveMotor()) {
          return;
        }
      }
      resetMotorIdle();
    });
    document.querySelector("#marker-ghost")?.addEventListener("click", () => {
      setMarkerStyle("practice-ghost");
    });
    document.querySelector("#marker-cross")?.addEventListener("click", () => {
      setMarkerStyle("blind-marker");
    });
    document.querySelector("#start-trial")?.addEventListener("click", startTrial);
    document.querySelector("#start-blind")?.addEventListener("click", startBlindTest);
    document.querySelector("#start-motor")?.addEventListener("click", startMotorBaseline);
    document.querySelector("#snap-address")?.addEventListener("click", () => {
      if (answering()) {
        view = snapToAddress(runtime, view, layout);
        render();
        return;
      }
      if (phase === "reveal" || phase === "blind-summary") {
        restoreConfirmAddressView();
      }
    });
    document.querySelector("#confirm")?.addEventListener("click", confirmEstimate);
    document.querySelector("#next-trial")?.addEventListener("click", () => {
      if (sessionMode === "blind") {
        if (phase === "reveal") {
          phase = "blind-summary";
          statusNote = "十次盲测已完成。成绩含鼠标和方向键操作误差。";
          setPanelCollapsed(false);
          render();
          return;
        }
        if (blindResultsLocked()) {
          persistNote = "盲测成绩尚未入库，请先重试入库。";
          persistFailed = true;
          render();
          return;
        }
        resetBlindIdle();
        return;
      }
      if (sessionMode === "motor") {
        if (phase === "observe") {
          if (!confirmLeaveMotor()) {
            return;
          }
          resetToSetup("practice");
          return;
        }
        resetMotorIdle();
        return;
      }
      startNextRandomTrial();
    });
    document.querySelector("#collapse-panel")?.addEventListener("click", () => {
      setPanelCollapsed(true);
    });
    document.querySelector("#expand-panel")?.addEventListener("click", () => {
      setPanelCollapsed(false);
    });
    bindHudButton("#hud-start-trial", "#start-trial");
    bindHudButton("#hud-start-blind", "#start-blind");
    bindHudButton("#hud-start-motor", "#start-motor");
    bindHudButton("#hud-snap-address", "#snap-address");
    bindHudButton("#hud-confirm", "#confirm");
    bindHudButton("#hud-review-top", "#review-top");
    bindHudButton("#hud-next-trial", "#next-trial");
    bindHudButton("#hud-retry-persist", "#retry-persist");
    document.querySelector("#retry-persist")?.addEventListener("click", () => {
      if (sessionMode === "blind" || pendingBlindPayload) {
        void persistBlindSession();
        return;
      }
      if (sessionMode === "motor") {
        void persistMotorBaseline();
        return;
      }
      void flushPracticeQueue();
      void flushDrillQueue();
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
    let dragging: "walk" | "look" | "pan" | "cue" | "object" | null = null;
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
      if (phase === "setup" && layoutSetupMode() && event.button === 0 && hit) {
        if (near(hit, layout.cue)) {
          dragging = "cue";
        } else if (near(hit, layout.object)) {
          dragging = "object";
        }
      }
      if (
        !dragging &&
        phase === "setup" &&
        layoutSetupMode() &&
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
            estimate = constrainEstimate(hit);
            trialTelemetry?.recordPlacement(estimate, Date.now());
            render();
          }
          activePointerId = null;
          return;
        }
        if (event.button !== 0) {
          activePointerId = null;
          return;
        }
        if (view.mode === "review" && view.reviewTopDown) {
          dragging = "pan";
        } else if (isShotLineApproach(view) && answering()) {
          dragging = "look";
          beginCustomLook();
        } else {
          dragging = "walk";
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
      if (dragging === "look") {
        view = turnObserveLook(view, dx * 0.18);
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
        const reviewing = phase === "reveal" || phase === "blind-summary";
        view = adjustObserveDistance(
          runtime,
          view,
          layout,
          event.deltaY * 0.35,
          reviewing,
        );
        render();
      },
      { passive: false },
    );
  }

  function beginCustomLook(): void {
    if (view.mode === "address") {
      view = releaseAddressToApproach(runtime, view, layout);
    }
    if (view.lookCustomized) {
      return;
    }
    const eye = currentEyePosition(runtime, view, layout);
    const look = lookToward(eye, currentLookTarget(runtime, view, layout));
    view = {
      ...view,
      lookHeadingDeg: look.headingDeg,
      lookPitchDeg: look.pitchDeg,
      lookCustomized: true,
    };
  }

  function resumeWalkLook(): void {
    if (
      phase !== "reveal" &&
      phase !== "blind-summary" &&
      isShotLineApproach(view)
    ) {
      view = releaseAddressToApproach(runtime, view, layout);
      render();
      return;
    }
    view = {
      ...view,
      mode: phase === "reveal" || phase === "blind-summary" ? "review" : "free",
      reviewTopDown: false,
      reviewEye: null,
      lookCustomized: false,
      approachT: 0,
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
      lookCustomized:
        view.mode === "address" || view.approachT > 0
          ? view.lookCustomized
          : false,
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
      if (sessionMode === "radial" || sessionMode === "angular") {
        const truth = currentDrillTruth();
        if (!truth) {
          return;
        }
        estimate = nudgeAblationEstimate(
          estimate,
          event.key,
          sessionMode,
          layout.object,
          truth.pottingDirection,
          runtime.table.ballDiameterMm,
          runtime.table,
          nudgeStepMm(event.shiftKey),
        );
      } else {
        estimate = nudgeEstimate(estimate, event.key, direction, nudgeStepMm(event.shiftKey));
      }
      trialTelemetry?.recordNudge();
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
      const turnLeft = key === "a" || key === "ArrowLeft";
      if (answering() && isShotLineApproach(view)) {
        beginCustomLook();
        view = turnObserveLook(
          view,
          (turnLeft ? -1 : 1) * VIEW_LOOK_STEP_DEG * stepScale,
        );
        render();
        return true;
      }
      const delta = (turnLeft ? -1 : 1) * VIEW_YAW_STEP_DEG * stepScale;
      if (phase === "reveal" || phase === "blind-summary") {
        view = { ...view, mode: "review", reviewEye: null };
      }
      view = orbitViewYaw(view, delta);
      resumeWalkLook();
      return true;
    }
    return false;
  }

  function restoreConfirmAddressView(): void {
    const eye =
      lastConfirmEye ??
      view.reviewEye ??
      addressEyePosition(layout, confirmEyeHeightMm ?? view.eyeHeightMm);
    lastConfirmEye = eye;
    view = {
      ...view,
      mode: "review",
      reviewTopDown: false,
      reviewEye: eye,
      eyeHeightMm: eye.z,
    };
    render();
  }

  function resetViewAdjustment(): void {
    if (phase === "reveal" || phase === "blind-summary") {
      restoreConfirmAddressView();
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

  function enterDrillMode(mode: "radial" | "angular"): void {
    if (!applyRandomLayout()) {
      const note = statusNote;
      resetToSetup(mode);
      statusNote = note;
      render();
      return;
    }
    resetToSetup(mode);
    statusNote =
      mode === "radial"
        ? "已随机抽取新题。径向专项作答时会给出进球线，只判断一个球径的远近。"
        : "已随机抽取新题。角度专项作答时距离固定为一个球径，只判断进球线反向。";
    renderPockets();
    render();
  }

  function startNextRandomTrial(): void {
    const mode =
      sessionMode === "radial" || sessionMode === "angular" ? sessionMode : "practice";
    if (!applyRandomLayout()) {
      const note = statusNote;
      resetToSetup(mode);
      statusNote = note;
      render();
      return;
    }
    sessionMode = mode;
    startTrial();
  }

  function applyRandomLayout(): boolean {
    try {
      const drawn = drawRandomBandLayout(runtime, drawSeed);
      drawSeed += 1;
      layout = {
        id: drawn.id,
        cue: { ...drawn.cue },
        object: { ...drawn.object },
        pocketId: drawn.pocketId,
        distanceBand: drawn.distanceBand,
        seed: drawn.seed,
      };
      currentDrawSeed = drawn.seed;
      return true;
    } catch (error) {
      statusNote =
        error instanceof DrawLayoutError
          ? "抽题失败：达到重抽上限，请换一档或改用自由摆球。"
          : "抽题失败。";
      return false;
    }
  }

  function startTrial(): void {
    if (!layoutSetupMode()) {
      return;
    }
    const legality = layoutLegality(runtime, layout);
    if (!legality.legal) {
      statusNote = `球位不合法：${legality.issues.map(layoutIssueLabel).join("；")}`;
      render();
      return;
    }
    currentSeenBefore = hasSeenLayout(layoutSeenKey(layout.pocketId, layout.cue, layout.object));
    currentDrawSeed = layout.seed ?? null;
    if (sessionMode === "radial") {
      beginObserve("进球线已给出。请只估计假想球球心离目标球有多远，估计点会停在进球线上。");
      return;
    }
    if (sessionMode === "angular") {
      beginObserve("距离已固定为一个球径。请只判断进球线的反向，估计点会停在目标球外侧的圆周上。");
      return;
    }
    beginObserve("自由观察后回到击球线附近，即可放置估计点。");
  }

  function startBlindTest(): void {
    if (blindResultsLocked()) {
      persistNote = "盲测成绩尚未入库，请先重试入库。";
      persistFailed = true;
      render();
      return;
    }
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
    currentDrawSeed = blindSeed;
    currentSeenBefore = hasSeenLayout(layoutSeenKey(layout.pocketId, layout.cue, layout.object));
    beginObserve(`第 ${index + 1} / 10 题。全部完成前不显示答案。`);
  }

  function beginObserve(note: string): void {
    phase = "observe";
    estimate = null;
    confirmEyeHeightMm = null;
    trialStartedAt = Date.now();
    view = defaultTrainingView(runtime);
    trialTelemetry = new TrialTelemetry(trialStartedAt, view.eyeHeightMm, view.yawDeg);
    statusNote = note;
    setPanelCollapsed(true);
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
    const extras = currentPersistExtras();
    markLayoutSeen(layoutSeenKey(layout.pocketId, layout.cue, layout.object));
    if (sessionMode === "blind") {
      const plan = blindPlans[blindIndex];
      blindRecords.push(
        scoreBlindTrial(runtime, plan, estimate, {
          elapsedMs: extras.telemetry.elapsedMs,
          addressEyeHeightMm: eye.z,
          addressEye: eye,
          telemetry: extras.telemetry,
          confirmLookHeadingDeg: extras.confirmLookHeadingDeg,
          confirmLookPitchDeg: extras.confirmLookPitchDeg,
          viewportWidth: extras.viewportWidth,
          viewportHeight: extras.viewportHeight,
          markerStyle: extras.markerStyle,
          seenBefore: extras.seenBefore,
          drawSeed: extras.drawSeed,
        }),
      );
      if (blindRecords.length < 10) {
        blindIndex += 1;
        loadBlindTrial(blindIndex);
        return;
      }
      blindSummary = summarizeBlindTest(blindRecords);
      phase = "blind-summary";
      setPanelCollapsed(false);
      estimate = blindRecords[9].estimate;
      view = { ...view, mode: "review", reviewTopDown: false, reviewEye: eye };
      statusNote = "十次盲测已完成。成绩含鼠标和方向键操作误差。";
      render();
      void persistBlindSession();
      return;
    }
    if (sessionMode === "motor") {
      confirmMotorTrial(eye, extras);
      return;
    }
    phase = "reveal";
    view = {
      ...view,
      mode: "review",
      reviewTopDown: false,
      reviewEye: eye,
    };
    if (sessionMode === "radial") {
      statusNote = "已确认。径向误差为负表示假想球球心偏近，为正表示偏远。";
      render();
      enqueueConfirmedDrillTrial(eye, extras);
      return;
    }
    if (sessionMode === "angular") {
      statusNote = "已确认。方向角表示进球线反向判断偏了多少、偏哪一侧。";
      render();
      enqueueConfirmedDrillTrial(eye, extras);
      return;
    }
    statusNote = "已确认。现在可以对照估计点与正确假想球。";
    render();
    enqueueConfirmedPracticeTrial(eye, extras);
  }

  function confirmLeaveMotor(): boolean {
    if (sessionMode !== "motor") {
      return true;
    }
    if (phase !== "observe" && !(phase === "reveal" && persistFailed)) {
      return true;
    }
    return window.confirm("操作基线尚未完成或尚未入库。离开将丢弃本次记录？");
  }

  function resetToSetup(nextMode: SessionMode = "practice"): void {
    sessionMode =
      nextMode === "radial" || nextMode === "angular" || nextMode === "practice"
        ? nextMode
        : "practice";
    phase = "setup";
    estimate = null;
    confirmEyeHeightMm = null;
    motorRecords = [];
    motorIndex = 0;
    motorSessionId = null;
    view = defaultTrainingView(runtime);
    statusNote =
      sessionMode === "radial"
        ? "径向专项：先布置球位。作答时会给出进球线，只判断一个球径的远近。"
        : sessionMode === "angular"
          ? "角度专项：先布置球位。作答时距离固定为一个球径，只判断进球线反向。"
          : "先布置白球、目标球和目标袋口，确认合法后再开始作答。";
    if (practiceQueue.length === 0 && drillQueue.length === 0) {
      persistNote = "";
      persistFailed = false;
    }
    setPanelCollapsed(false);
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
    persistFailed = false;
    blindSessionId = null;
    pendingBlindPayload = null;
    clearPendingBlind();
    setPanelCollapsed(false);
    render();
  }

  function resetMotorIdle(): void {
    sessionMode = "motor";
    phase = "setup";
    motorRecords = [];
    motorIndex = 0;
    motorSessionId = null;
    estimate = null;
    layout = {
      id: DEFAULT_LAYOUT.id,
      cue: { ...DEFAULT_LAYOUT.cue },
      object: { ...DEFAULT_LAYOUT.object },
      pocketId: DEFAULT_LAYOUT.pocketId,
      distanceBand: "preset",
    };
    view = defaultTrainingView(runtime);
    statusNote = "操作基线会显示可见目标点。用与正式作答相同的方式放置并微调 10 次。";
    persistNote = "";
    persistFailed = false;
    setPanelCollapsed(false);
    render();
  }

  function startMotorBaseline(): void {
    if (sessionMode !== "motor" || phase !== "setup") {
      return;
    }
    motorRecords = [];
    motorIndex = 0;
    motorSessionId = crypto.randomUUID();
    currentSeenBefore = false;
    currentDrawSeed = null;
    loadMotorTrial(0);
  }

  function loadMotorTrial(index: number): void {
    motorIndex = index;
    layout = {
      id: DEFAULT_LAYOUT.id,
      cue: { ...DEFAULT_LAYOUT.cue },
      object: { ...DEFAULT_LAYOUT.object },
      pocketId: DEFAULT_LAYOUT.pocketId,
      distanceBand: "preset",
    };
    beginObserve(`操作基线第 ${index + 1} / 10 次。目标点可见，请按正式作答方式放置。`);
  }

  function confirmMotorTrial(
    eye: { x: number; y: number; z: number },
    extras: TrialPersistExtras,
  ): void {
    if (!estimate || !motorSessionId) {
      return;
    }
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
    motorRecords = enqueuePracticeTrial(
      motorRecords,
      practiceTrialPayload({
        sessionId: motorSessionId,
        trialIndex: motorIndex,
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
        elapsedMs: extras.telemetry.elapsedMs,
        addressEye: eye,
        extras,
      }),
    );
    if (motorRecords.length < 10) {
      loadMotorTrial(motorIndex + 1);
      return;
    }
    phase = "reveal";
    view = { ...view, mode: "review", reviewTopDown: false, reviewEye: eye };
    const meanError =
      motorRecords.reduce((sum, trial) => sum + trial.positionErrorMm, 0) / motorRecords.length;
    statusNote = `操作基线完成。10 次平均位置误差 ${meanError.toFixed(2)} mm，不计入练习或盲测达标率。`;
    render();
    void persistMotorBaseline();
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
    lastConfirmEye = { ...record.addressEye };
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
    if (!layoutSetupMode() || phase !== "setup") {
      return;
    }
    try {
      const drawn = drawBandLayout(runtime, band, drawSeed);
      drawSeed += 1;
      layout = { ...drawn, seed: drawn.seed };
      currentDrawSeed = drawn.seed;
      resetToSetup(sessionMode);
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
        if (phase !== "setup" || !layoutSetupMode()) {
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
      (preset) =>
        `<button type="button" data-preset="${preset.id}">${presetLabel(preset.id)}</button>`,
    ).join("");
    host.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => {
        if (!layoutSetupMode() || phase !== "setup") {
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
        currentDrawSeed = null;
        resetToSetup(sessionMode);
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
    const visibility = sceneVisibility(
      phase,
      Boolean(estimate),
      markerStyle(),
      drillKind(),
    );
    const showMotorTarget = sessionMode === "motor" && phase === "observe";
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
        showTrueGhost: visibility.showTrueGhost || showMotorTarget,
        showHelpers: visibility.showHelpers,
        showPottingGuide: visibility.showPottingGuide,
        showDistanceCircle: visibility.showDistanceCircle,
        showTargetPocket: true,
        ballDiameterMm: runtime.table.ballDiameterMm,
      },
      runtime.table.ballCenterFromFloorMm,
    );
    applyTrainingCamera(camera, runtime, view, layout);
    renderer.render(tableScene.scene, camera);
    tickTelemetry();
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
    toggleDisabled("#start-trial", !layoutSetupMode() || phase !== "setup" || !legality.legal);
    toggleDisabled("#start-blind", !(sessionMode === "blind" && phase === "setup" && !blindResultsLocked()));
    toggleDisabled("#start-motor", !(sessionMode === "motor" && phase === "setup"));
    toggleDisabled("#mode-blind", blindInProgress());
    toggleDisabled("#mode-practice", blindInProgress());
    toggleDisabled("#mode-radial", blindInProgress());
    toggleDisabled("#mode-angular", blindInProgress());
    toggleDisabled("#mode-motor", blindInProgress());
    toggleDisabled(
      "#snap-address",
      !(answering() || phase === "reveal" || phase === "blind-summary"),
    );
    toggleDisabled("#review-top", !reviewing);
    const nextButton = document.querySelector<HTMLButtonElement>("#next-trial");
    if (nextButton) {
      if (sessionMode === "blind" && phase === "reveal") {
        nextButton.textContent = "返回汇总";
      } else if (sessionMode === "blind" && phase === "blind-summary") {
        nextButton.textContent = "结束本场";
      } else if (sessionMode === "motor" && phase === "observe") {
        nextButton.textContent = "退出基线";
      } else if (sessionMode === "motor" && phase === "reveal") {
        nextButton.textContent = "结束基线";
      } else {
        nextButton.textContent = "下一题";
      }
    }
    toggleDisabled(
      "#next-trial",
      layoutSetupMode()
        ? phase !== "reveal"
        : sessionMode === "motor"
          ? phase !== "reveal" && phase !== "observe"
          : phase !== "blind-summary" && phase !== "reveal",
    );
    toggleDisabled(
      "#retry-persist",
      !(
        persistFailed &&
        (pendingBlindPayload !== null ||
          practiceQueue.length > 0 ||
          drillQueue.length > 0 ||
          sessionMode === "motor")
      ),
    );
    toggleDisabled("#draw-near", !layoutSetupMode() || phase !== "setup");
    toggleDisabled("#draw-mid", !layoutSetupMode() || phase !== "setup");
    toggleDisabled("#draw-far", !layoutSetupMode() || phase !== "setup");
    document.querySelector("#mode-practice")?.classList.toggle("active", sessionMode === "practice");
    document.querySelector("#mode-radial")?.classList.toggle("active", sessionMode === "radial");
    document.querySelector("#mode-angular")?.classList.toggle("active", sessionMode === "angular");
    document.querySelector("#mode-blind")?.classList.toggle("active", sessionMode === "blind");
    document.querySelector("#mode-motor")?.classList.toggle("active", sessionMode === "motor");
    document.querySelector("#marker-ghost")?.classList.toggle("active", markerStyle() === "practice-ghost");
    document.querySelector("#marker-cross")?.classList.toggle("active", markerStyle() === "blind-marker");
    toggleDisabled("#marker-ghost", markerChoiceLocked());
    toggleDisabled("#marker-cross", markerChoiceLocked());
    setHidden("#start-trial", !layoutSetupMode() || phase !== "setup");
    setHidden("#start-blind", sessionMode !== "blind" || phase !== "setup");
    setHidden("#start-motor", sessionMode !== "motor" || phase !== "setup");
    const setupVisible = layoutSetupMode() && phase === "setup";
    const canEditLayout = setupVisible;
    setHidden("#marker-label", phase !== "setup");
    setHidden("#marker-actions", phase !== "setup");
    setHidden("#snap-address", phase === "setup");
    setHidden("#confirm", phase !== "observe");
    setHidden("#review-top", phase !== "reveal" && phase !== "blind-summary");
    setHidden(
      "#next-trial",
      !(
        phase === "reveal" ||
        phase === "blind-summary" ||
        (sessionMode === "motor" && phase === "observe")
      ),
    );
    setHidden("#retry-persist", !persistFailed);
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
    syncCollapsedHud();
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
      if (phase === "setup" && layoutSetupMode()) {
        lines.push(
          legality.legal
            ? "layout legal"
            : `layout illegal: ${legality.issues.map(layoutIssueLabel).join(", ")}`,
        );
      }
      if (drillQueue.length > 0) {
        lines.push(`专项待写入：${drillQueue.length} 题`);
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
      if (practiceQueue.length > 0) {
        lines.push(`练习待写入：${practiceQueue.length} 题`);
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
    const visibility = sceneVisibility(
      phase,
      Boolean(estimate),
      markerStyle(),
      drillKind(),
    );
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
      <p>径向误差：${errors.radialErrorMm.toFixed(2)} mm${
        sessionMode === "radial" ? "（本项专项主看这一项）" : ""
      }</p>
      <p>切向误差：${errors.tangentialErrorMm.toFixed(2)} mm</p>
      <p>方向角：${formatOptionalDeg(errors.directionErrorDeg)}${
        sessionMode === "angular" ? "（本项专项主看这一项）" : ""
      }</p>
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
      if (sessionMode === "blind" || sessionMode === "motor") {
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
      if (sessionMode === "radial") {
        return estimate
          ? `已放置估计点，可用上下键沿进球线微调后确认。${pocket}`
          : `已回到击球线附近，请沿进球线放置估计点。${pocket}`;
      }
      if (sessionMode === "angular") {
        return estimate
          ? `已放置估计点，可用左右键沿圆周微调后确认。${pocket}`
          : `已回到击球线附近，请在圆周上放置估计点。${pocket}`;
      }
      return estimate
        ? `已放置估计点，可用 WASD 或方向键微调后确认。${pocket}`
        : `已回到击球线附近，请放置估计点。${pocket}`;
    }
    return `${statusNote || "自由观察。回到击球线附近后即可放置估计点。"}${pocket}`;
  }

  function selectPocket(pocketId: PocketId): void {
    if (phase !== "setup" || !layoutSetupMode()) {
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

  function bindHudButton(hudSelector: string, sourceSelector: string): void {
    document.querySelector(hudSelector)?.addEventListener("click", () => {
      document.querySelector<HTMLButtonElement>(sourceSelector)?.click();
    });
  }

  function setPanelCollapsed(collapsed: boolean): void {
    panelCollapsed = collapsed;
    document.querySelector(".shell")?.classList.toggle("panel-collapsed", panelCollapsed);
    const hud = document.querySelector<HTMLElement>("#play-hud");
    if (hud) {
      hud.hidden = !panelCollapsed;
    }
    resize();
  }

  function syncCollapsedHud(): void {
    const hud = document.querySelector<HTMLElement>("#play-hud");
    if (hud) {
      hud.hidden = !panelCollapsed;
    }
    document.querySelector(".shell")?.classList.toggle("panel-collapsed", panelCollapsed);
    setText("#hud-status", document.querySelector("#status")?.textContent ?? "");
    const place = document.querySelector("#place-flag");
    const hudPlace = document.querySelector("#hud-place");
    if (place && hudPlace) {
      hudPlace.textContent = place.textContent;
      hudPlace.classList.toggle("ready", place.classList.contains("ready"));
    }
    mirrorHudButton("#hud-start-trial", "#start-trial");
    mirrorHudButton("#hud-start-blind", "#start-blind");
    mirrorHudButton("#hud-start-motor", "#start-motor");
    mirrorHudButton("#hud-snap-address", "#snap-address");
    mirrorHudButton("#hud-confirm", "#confirm");
    mirrorHudButton("#hud-review-top", "#review-top");
    mirrorHudButton("#hud-next-trial", "#next-trial");
    mirrorHudButton("#hud-retry-persist", "#retry-persist");
    const errors = document.querySelector("#errors");
    const hudErrors = document.querySelector("#hud-errors");
    if (errors && hudErrors) {
      hudErrors.innerHTML = errors.innerHTML;
    }
    const summary = document.querySelector("#summary");
    const hudSummary = document.querySelector("#hud-summary");
    if (summary && hudSummary) {
      hudSummary.innerHTML = summary.innerHTML;
      hudSummary.querySelectorAll("button").forEach((button) => {
        button.addEventListener("click", () => {
          const index = button.getAttribute("data-review");
          summary
            .querySelector<HTMLButtonElement>(`button[data-review="${index}"]`)
            ?.click();
        });
      });
    }
  }

  function mirrorHudButton(hudSelector: string, sourceSelector: string): void {
    const hudButton = document.querySelector<HTMLButtonElement>(hudSelector);
    const sourceButton = document.querySelector<HTMLButtonElement>(sourceSelector);
    if (!hudButton || !sourceButton) {
      return;
    }
    hudButton.hidden = sourceButton.hidden;
    hudButton.disabled = sourceButton.disabled;
    hudButton.textContent = sourceButton.textContent;
  }

  function near(point: Vec2, ball: Vec2): boolean {
    return Math.hypot(point.x - ball.x, point.y - ball.y) <= 42;
  }

  function bandLabel(band: "near" | "mid" | "far"): string {
    return band === "near" ? "近台" : band === "mid" ? "中台" : "远台";
  }

  async function persistBlindSession(): Promise<void> {
    if (!pendingBlindPayload) {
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
        recordSource,
      );
      savePendingBlind(pendingBlindPayload);
    }
    try {
      await postSession(pendingBlindPayload);
      persistNote = "盲测成绩已写入本机数据库。";
      persistFailed = false;
      pendingBlindPayload = null;
      clearPendingBlind();
    } catch {
      persistFailed = true;
      persistNote = "入库失败，当场分析结果仍保留，可重试。";
    }
    render();
  }

  function restorePendingBlind(): void {
    const pending = loadPendingBlind();
    if (!pending || pending.mode !== "blind_test" || pending.trials.length !== 10) {
      return;
    }
    pendingBlindPayload = pending;
    blindSessionId = pending.id;
    blindSeed = pending.randomSeed ?? blindSeed;
    sessionMode = "blind";
    phase = "blind-summary";
    setPanelCollapsed(false);
    persistFailed = true;
    persistNote = "发现未入库的盲测成绩，请重试入库。不会重新计分。";
    statusNote = "已恢复未写入的盲测成绩。入库成功前不能结束本场。";
    blindRecords = pending.trials.map((trial, index) => {
      const restoredLayout = {
        id: trial.layoutId,
        cue: { x: trial.cueX, y: trial.cueY },
        object: { x: trial.objectX, y: trial.objectY },
        pocketId: trial.pocketId,
        distanceBand: trial.distanceBand,
      };
      const truth = layoutTruth(runtime, restoredLayout, trial.distanceBand);
      return {
        index,
        layout: restoredLayout,
        truth: truth ?? {
          pocketAim: restoredLayout.object,
          ghost: { x: trial.ghostX, y: trial.ghostY },
          pottingDirection: { x: 1, y: 0 },
          cutAngleDeg: trial.cutAngleDeg,
          cutSide: trial.cutSide,
          cueObjectDistanceMm: trial.cueObjectDistanceMm,
          objectPocketDistanceMm: trial.objectPocketDistanceMm,
          distanceBand: trial.distanceBand,
        },
        estimate: { x: trial.estimateX, y: trial.estimateY },
        positionErrorMm: trial.positionErrorMm,
        radialErrorMm: trial.radialErrorMm,
        tangentialErrorMm: trial.tangentialErrorMm,
        directionErrorDeg: trial.directionErrorDeg,
        aimDirectionErrorDeg: trial.aimDirectionErrorDeg,
        thicknessKind: trial.thicknessKind,
        thicknessDelta: trial.thicknessDelta,
        within5: trial.positionErrorMm <= 5,
        within10: trial.withinThreshold,
        within15: trial.positionErrorMm <= 15,
        elapsedMs: trial.elapsedMs,
        addressEyeHeightMm: trial.addressEyeHeightMm,
        addressEye: {
          x: trial.addressEyeX,
          y: trial.addressEyeY,
          z: trial.addressEyeZ,
        },
      };
    });
    blindSummary = summarizeBlindTest(blindRecords);
    estimate = blindRecords[9]?.estimate ?? null;
    render();
  }

  function enqueueConfirmedDrillTrial(
    eye: { x: number; y: number; z: number },
    extras: TrialPersistExtras,
  ): void {
    if (!estimate || (sessionMode !== "radial" && sessionMode !== "angular")) {
      return;
    }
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
    const persistMode = sessionMode === "radial" ? "radial_training" : "angular_training";
    if (!drillSessionId || drillSessionMode !== persistMode) {
      drillSessionId = crypto.randomUUID();
      drillSessionCreated = false;
      drillSessionMode = persistMode;
      drillTrialIndex = 0;
    }
    drillQueue = enqueuePracticeTrial(
      drillQueue,
      practiceTrialPayload({
        sessionId: drillSessionId,
        trialIndex: drillTrialIndex,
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
        elapsedMs: extras.telemetry.elapsedMs,
        addressEye: eye,
        extras: {
          ...extras,
          markerStyle: markerStyle(),
        },
      }),
    );
    drillTrialIndex += 1;
    void flushDrillQueue();
  }

  async function flushDrillQueue(): Promise<void> {
    if (drillFlushing || drillQueue.length === 0 || !drillSessionMode) {
      return;
    }
    drillFlushing = true;
    try {
      if (!drillSessionId) {
        drillSessionId = crypto.randomUUID();
      }
      if (!drillSessionCreated) {
        await postSession(
          ablationSessionPayload(
            drillSessionId,
            drillSessionMode,
            runtime,
            {
              width: viewport?.clientWidth ?? 0,
              height: viewport?.clientHeight ?? 0,
            },
            recordSource,
            practiceSeed,
          ),
        );
        drillSessionCreated = true;
      }
      while (drillQueue.length > 0) {
        await postPracticeTrial(drillSessionId, drillQueue[0]);
        drillQueue = dequeuePracticeTrial(drillQueue);
      }
      persistFailed = false;
      persistNote =
        drillSessionMode === "radial_training"
          ? "径向专项记录已追加，不计入盲测达标率。"
          : "角度专项记录已追加，不计入盲测达标率。";
    } catch {
      persistFailed = true;
      persistNote = "专项入库失败，当场分析结果仍保留，可重试。";
    } finally {
      drillFlushing = false;
      render();
    }
  }

  function enqueueConfirmedPracticeTrial(
    eye: { x: number; y: number; z: number },
    extras: TrialPersistExtras,
  ): void {
    if (!estimate) {
      return;
    }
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
    if (!practiceSessionId) {
      practiceSessionId = crypto.randomUUID();
    }
    practiceQueue = enqueuePracticeTrial(
      practiceQueue,
      practiceTrialPayload({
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
        elapsedMs: extras.telemetry.elapsedMs,
        addressEye: eye,
        extras,
      }),
    );
    practiceTrialIndex += 1;
    void flushPracticeQueue();
  }

  async function flushPracticeQueue(): Promise<void> {
    if (practiceFlushing || practiceQueue.length === 0) {
      return;
    }
    practiceFlushing = true;
    try {
      if (!practiceSessionId) {
        practiceSessionId = crypto.randomUUID();
      }
      if (!practiceSessionCreated) {
        await postSession(
          practiceSessionPayload(
            practiceSessionId,
            runtime,
            {
              width: viewport?.clientWidth ?? 0,
              height: viewport?.clientHeight ?? 0,
            },
            recordSource,
            practiceSeed,
          ),
        );
        practiceSessionCreated = true;
      }
      while (practiceQueue.length > 0) {
        await postPracticeTrial(practiceSessionId, practiceQueue[0]);
        practiceQueue = dequeuePracticeTrial(practiceQueue);
      }
      persistFailed = false;
      persistNote = "练习记录已追加，不计入盲测达标率。";
    } catch {
      persistFailed = true;
      persistNote = "练习入库失败，当场分析结果仍保留，可重试。";
    } finally {
      practiceFlushing = false;
      render();
    }
  }

  async function persistMotorBaseline(): Promise<void> {
    if (!motorSessionId || motorRecords.length !== 10) {
      return;
    }
    try {
      await postSession(
        motorBaselineSessionPayload(
          motorSessionId,
          runtime,
          motorRecords,
          {
            width: viewport?.clientWidth ?? 0,
            height: viewport?.clientHeight ?? 0,
          },
          recordSource,
        ),
      );
      persistFailed = false;
      persistNote = "操作基线已写入本机数据库，不计入练习或盲测达标率。";
    } catch {
      persistFailed = true;
      persistNote = "操作基线入库失败，当场结果仍保留，可重试。";
    }
    render();
  }
}
