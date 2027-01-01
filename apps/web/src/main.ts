import { BALL_DIAMETER_MM, TABLE_LENGTH_MM, TABLE_WIDTH_MM } from "@chinese-8-ball/geometry";
import "./style.css";

const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("Missing #app root element.");
}

app.innerHTML = `
  <h1>Chinese 8-Ball Trainer</h1>
  <p>
    Monorepo skeleton is running. This page will later host the 3D aiming
    practice view and multi-camera session review.
  </p>
  <div class="meta">
    table: ${TABLE_LENGTH_MM}mm x ${TABLE_WIDTH_MM}mm<br />
    ball diameter: ${BALL_DIAMETER_MM}mm<br />
    contracts: @chinese-8-ball/schemas
  </div>
`;
