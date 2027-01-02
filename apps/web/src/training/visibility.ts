export type TrainingPhase =
  | "setup"
  | "observe"
  | "reveal"
  | "blind-summary";

export type MarkerStyle = "none" | "practice-ghost" | "blind-marker";

export type DrillKind = "none" | "radial" | "angular";

export type SceneVisibility = {
  showTrueGhost: boolean;
  showEstimateGhost: boolean;
  showBlindMarker: boolean;
  showHelpers: boolean;
  showErrors: boolean;
  showPottingGuide: boolean;
  showDistanceCircle: boolean;
};

export function sceneVisibility(
  phase: TrainingPhase,
  estimatePlaced: boolean,
  markerStyle: MarkerStyle,
  drill: DrillKind = "none",
): SceneVisibility {
  const revealed = phase === "reveal" || phase === "blind-summary";
  const radialAnswering = drill === "radial" && phase === "observe";
  const angularAnswering = drill === "angular" && phase === "observe";
  const answeringMarker = radialAnswering ? "blind-marker" : markerStyle;
  return {
    showTrueGhost: revealed,
    showEstimateGhost: estimatePlaced && answeringMarker === "practice-ghost",
    showBlindMarker: estimatePlaced && answeringMarker === "blind-marker",
    showHelpers: revealed,
    showErrors: revealed,
    showPottingGuide: revealed || radialAnswering,
    showDistanceCircle: angularAnswering,
  };
}

export function containsAnswerLeak(text: string): boolean {
  return /正确假想球|真值|位置误差|达标率|辅助线|ghost truth/i.test(text);
}
