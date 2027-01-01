export type TrainingPhase =
  | "setup"
  | "observe"
  | "reveal"
  | "blind-hold"
  | "blind-summary";

export type MarkerStyle = "none" | "practice-ghost" | "blind-marker";

export type SceneVisibility = {
  showTrueGhost: boolean;
  showEstimateGhost: boolean;
  showBlindMarker: boolean;
  showHelpers: boolean;
  showErrors: boolean;
};

export function sceneVisibility(
  phase: TrainingPhase,
  estimatePlaced: boolean,
  markerStyle: MarkerStyle,
): SceneVisibility {
  const revealed = phase === "reveal" || phase === "blind-summary";
  return {
    showTrueGhost: revealed,
    showEstimateGhost: estimatePlaced && markerStyle === "practice-ghost",
    showBlindMarker: estimatePlaced && markerStyle === "blind-marker",
    showHelpers: revealed,
    showErrors: revealed,
  };
}

export function containsAnswerLeak(text: string): boolean {
  return /正确假想球|真值|位置误差|达标率|辅助线|ghost truth/i.test(text);
}
