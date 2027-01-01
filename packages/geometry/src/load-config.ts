import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import {
  resolveRuntimeConfig,
  type ConfigBundleInput,
  type RuntimeConfig,
} from "./config.js";

export function repoRootFromGeometryPackage(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
}

export function readYamlFile(path: string): unknown {
  return parse(readFileSync(path, "utf8"));
}

export function loadDefaultConfigBundle(
  repoRoot: string = repoRootFromGeometryPackage(),
): ConfigBundleInput {
  return {
    table: readYamlFile(resolve(repoRoot, "config/tables/joy-standard.yaml")) as ConfigBundleInput["table"],
    overlayTable: undefined,
    player: readYamlFile(resolve(repoRoot, "config/player.yaml")) as ConfigBundleInput["player"],
    display: readYamlFile(resolve(repoRoot, "config/display.yaml")) as ConfigBundleInput["display"],
    session: readYamlFile(
      resolve(repoRoot, "config/session-defaults.yaml"),
    ) as ConfigBundleInput["session"],
  };
}

export function loadMeasuredLocalBundle(
  repoRoot: string = repoRootFromGeometryPackage(),
): ConfigBundleInput {
  const defaults = loadDefaultConfigBundle(repoRoot);
  return {
    ...defaults,
    overlayTable: readYamlFile(
      resolve(repoRoot, "config/tables/measured-local.yaml"),
    ) as ConfigBundleInput["overlayTable"],
  };
}

export function loadDefaultRuntimeConfig(
  repoRoot: string = repoRootFromGeometryPackage(),
): RuntimeConfig {
  return resolveRuntimeConfig(loadDefaultConfigBundle(repoRoot));
}
