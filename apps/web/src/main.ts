const params = new URLSearchParams(window.location.search);
if (params.get("dev") === "1") {
  await import("./inspect-main");
} else {
  const { startTrainingApp } = await import("./training/training-app");
  startTrainingApp();
}

export {};
