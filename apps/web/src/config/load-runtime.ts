import { parse } from "yaml";
import {
  resolveRuntimeConfig,
  type RuntimeConfig,
} from "@chinese-8-ball/geometry";
import tableYaml from "../../../../config/tables/joy-standard.yaml?raw";
import playerYaml from "../../../../config/player.yaml?raw";
import displayYaml from "../../../../config/display.yaml?raw";
import sessionYaml from "../../../../config/session-defaults.yaml?raw";

export function loadBrowserRuntimeConfig(): RuntimeConfig {
  return resolveRuntimeConfig({
    table: parse(tableYaml),
    player: parse(playerYaml),
    display: parse(displayYaml),
    session: parse(sessionYaml),
  });
}
