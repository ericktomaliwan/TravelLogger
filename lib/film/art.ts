import type { Mode, Stop } from "../trip";
import { walkingPose } from "../walking";
import { clamp, WIDTH, HEIGHT, type Film } from "./sequence";

type Pen = CanvasRenderingContext2D;
const font = '"Inter Variable", system-ui, sans-serif';
const region = new Intl.DisplayNames(["en"], { type: "region" });
const flags = (code?: string) =>
  code ? String.fromCodePoint(...Array.from(code, (c) => c.charCodeAt(0) + 127397)) + " " : "";

function shadow(ctx: Pen, strength = 0.75) {
  ctx.shadowColor = `rgba(0,12,21,${strength})`;
  ctx.shadowBlur = 9;
  ctx.shadowOffsetY = 3;
}

function shape(ctx: Pen, path: string, color: string | CanvasGradient) {
  ctx.fillStyle = color;
  ctx.fill(new Path2D(path));
}

function box(
  ctx: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string | CanvasGradient,
) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

export function vehicle(ctx: Pen, mode: Mode, x: number, y: number, angle: number, size: number, elapsed: number) {
  if (size < 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  if (mode === "walking") {
    const { head, body, back, front } = walkingPose(elapsed);
    ctx.scale(Math.sin(angle) < -0.01 ? -size : size, size);
    shadow(ctx);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4.4;
    ctx.strokeStyle = "#c6d7e8";
    ctx.stroke(new Path2D(back.arm + back.leg));
    ctx.fillStyle = "white";
    ctx.beginPath();
    ctx.arc(3, head, 4, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = "white";
    ctx.lineWidth = 6.4;
    ctx.stroke(new Path2D(body));
    ctx.lineWidth = 4.4;
    ctx.stroke(new Path2D(front.arm + front.leg));
    ctx.restore();
    return;
  }
  ctx.rotate(angle);
  ctx.scale(size, size);
  shadow(ctx);
  const hull = ctx.createLinearGradient(-7, 0, 7, 0);
  hull.addColorStop(0, "#a1b4c6");
  hull.addColorStop(0.3, "#fefefe");
  hull.addColorStop(0.7, "#eff6fd");
  hull.addColorStop(1, "#a1b4c6");
  if (mode === "plane") {
    shape(
      ctx,
      "M0 -11 L26 5 L27 9 L4 4 L4 17 L12 23 L12 26 L0 23 L-12 26 L-12 23 L-4 17 L-4 4 L-27 9 L-26 5Z",
      "#e2ecf2",
    );
    ctx.shadowColor = "transparent";
    shape(ctx, "M-4 -4 L-25 8 L-4 3 M4 -4 L25 8 L4 3", "#fff");
    box(ctx, -13, -6, 4.4, 11, 2, hull);
    box(ctx, 8.6, -6, 4.4, 11, 2, hull);
    shape(ctx, "M0 -30 Q-4 -29 -4 -16 L-4 11 Q-3 22 0 26 Q3 22 4 11 L4 -16 Q4 -29 0 -30", hull);
    shape(ctx, "M-2.8 -23 Q0 -26 2.8 -23 L3 -21 Q0 -23 -3 -21Z", "#44576e");
    shape(ctx, "M0 11 L-1.4 22 L0 27 L1.4 22Z", "#699beb");
    box(ctx, 25, 5, 1.8, 3.2, 1, "#77eac7");
    box(ctx, -26.8, 5, 1.8, 3.2, 1, "#ff8581");
  } else if (mode === "car") {
    box(ctx, -12, -20, 24, 42, 7, "#161e29");
    ctx.shadowColor = "transparent";
    box(ctx, -11, -22, 22, 43, 6, hull);
    box(ctx, -9, -14, 18, 28, 4, "#192d40");
    box(ctx, -13, -9, 26, 3, 1.5, "#b1c2d4");
    box(ctx, -8, -7, 16, 16, 3, "#fff");
    box(ctx, -6, -4, 12, 7, 1.6, "#496177");
    for (const dx of [-8, 4]) {
      box(ctx, dx, 17, 4, 2.5, 1, "#ee3235");
      box(ctx, dx, -20, 4, 2.6, 1, "#fff3ac");
    }
  } else if (mode === "train") {
    box(ctx, -8.5, 8, 17, 30, 3, hull);
    shape(ctx, "M-8.5 5 L-8.5 -20 Q-8 -34 0 -35 Q8 -34 8.5 -20 L8.5 5Z", hull);
    ctx.shadowColor = "transparent";
    box(ctx, -2, 4, 4, 5, 1, "#44576e");
    shape(ctx, "M-6 -21 Q-5 -29 0 -30 Q5 -29 6 -21 Q0 -24 -6 -21Z", "#2b3d52");
    for (const y of [-14, 13]) {
      box(ctx, -4, y, 8, y < 0 ? 14 : 20, 2, "#c4d0dc");
      box(ctx, -7.6, y, 1.9, y < 0 ? 16 : 21, 0.9, "#8f62e8");
      box(ctx, 5.7, y, 1.9, y < 0 ? 16 : 21, 0.9, "#8f62e8");
    }
  } else {
    shape(ctx, "M0 -29 Q14 -17 12 5 L10 24 H-10 L-12 5 Q-14 -17 0 -29", hull);
    ctx.shadowColor = "transparent";
    shape(ctx, "M0 -23 Q7 -15 7 -9 H-7 Q-7 -15 0 -23Z", "#cddae4");
    box(ctx, -9, -10, 18, 26, 4, "#557695");
    box(ctx, -8, -6, 16, 21, 3, "#fcfdff");
    box(ctx, -4, 1, 8, 9, 2, "#2b83ce");
    box(ctx, -5, 17, 10, 4, 1, "#bccdda");
    shape(ctx, "M-10 4 L-26 37 L-16 31 L-24 48 L-9 23 M10 4 L25 37 L15 32 L24 48 L9 23", "#ebfbff90");
  }
  ctx.restore();
}

const nameFont = `640 19px ${font}`;

// The size and position of the name of a place that is at x, y.
export function labelBox(ctx: Pen, stop: Stop, x: number, y: number, scale: number) {
  ctx.save();
  ctx.font = nameFont;
  const text = flags(stop.country) + stop.name;
  const w = Math.min(ctx.measureText(text).width + 26, WIDTH - 42) * scale;
  ctx.restore();
  return {
    text,
    scale,
    x: clamp(x, w / 2 + 12, WIDTH - w / 2 - 12),
    y: clamp(y - 31 * scale, 27, HEIGHT - 43),
    w,
    h: 34 * scale,
  };
}

export function label(ctx: Pen, place: ReturnType<typeof labelBox>, color: string, alpha: number) {
  if (alpha <= 0) return;
  const { text, scale } = place;
  const w = place.w / scale;
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = nameFont;
  ctx.translate(place.x, place.y);
  ctx.scale(scale, scale);
  box(ctx, -w / 2, -17, w, 34, 17, "#111929a3");
  box(ctx, -w / 2, -17, w, 34, 17, color + "53");
  shadow(ctx);
  ctx.fillStyle = "white";
  ctx.fillText(text, 0, 1, w - 22);
  ctx.restore();
}

export function marker(ctx: Pen, x: number, y: number, amount: number, color: string) {
  if (x < -30 || y < -30 || x > WIDTH + 30 || y > HEIGHT + 30) return;
  ctx.save();
  ctx.strokeStyle = "#f8fdff";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(x, y, 5, 3.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.stroke();
  if (amount > 0) {
    ctx.globalAlpha = amount;
    ctx.beginPath();
    const r = 8 + (1 - amount) * 23;
    ctx.ellipse(x, y, r, r * 0.68, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function caption(ctx: Pen, code: string, opacity: number) {
  ctx.save();
  ctx.globalAlpha = opacity;
  shadow(ctx);
  ctx.font = `625 24px ${font}`;
  ctx.fillStyle = "white";
  ctx.textAlign = "center";
  ctx.fillText(flags(code) + region.of(code), WIDTH / 2, HEIGHT - 78, WIDTH - 38);
  ctx.restore();
}

export function counter(ctx: Pen, km: number, unit: Film["units"], alpha: number) {
  ctx.save();
  const value = km / (unit === "mi" ? 1.609344 : 1);
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  shadow(ctx);
  ctx.fillStyle = "#fff";
  ctx.font = `650 19px ${font}`;
  const text = "+" + (value < 10 ? value.toFixed(1) : Math.round(value).toLocaleString("en-US"));
  const w = ctx.measureText(text).width;
  ctx.fillText(text, WIDTH / 2 - 8, HEIGHT * 0.665);
  ctx.font = `560 11px ${font}`;
  ctx.fillText(unit, WIDTH / 2 + w / 2 + 4, HEIGHT * 0.665);
  ctx.restore();
}

export function recap(ctx: Pen, stats: Film["stats"], alpha: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff";
  shadow(ctx);
  const width = (WIDTH - 38) / stats.length;
  const y = HEIGHT - 105 + (1 - alpha) * 16;
  for (const [index, stat] of stats.entries()) {
    ctx.font = `600 33px ${font}`;
    const x = 19 + width * (index + 0.5);
    ctx.fillText(stat.value.toLocaleString("en-US"), x, y, width - 11);
    ctx.font = `650 9px ${font}`;
    ctx.letterSpacing = "1.5px";
    ctx.fillText(stat.label, x, y + 17, width - 7);
    ctx.letterSpacing = "0px";
  }
  ctx.restore();
}

// EOX requires its line in the video whenever the imagery shows. OpenStreetMap accepts a readable
// end credit when openstreetmap.org/copyright is in the video description, as the README explains.
export function credits(ctx: Pen, closing: number, detailed: boolean) {
  ctx.save();
  ctx.font = `500 6.2px ${font}`;
  ctx.fillStyle = "#ffffffc4";
  ctx.textAlign = "center";
  shadow(ctx);
  ctx.fillText(
    "EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017) CC BY 4.0",
    WIDTH / 2,
    HEIGHT - 9,
    WIDTH - 20,
  );
  if (detailed) {
    ctx.save();
    ctx.font = `600 9px ${font}`;
    ctx.fillStyle = "#fff";
    ctx.textAlign = "right";
    ctx.fillText("© MapTiler", WIDTH - 10, HEIGHT - 21);
    ctx.restore();
  }
  ctx.globalAlpha = closing;
  ctx.fillText("© OpenMapTiles.org · © OpenStreetMap contributors", WIDTH / 2, HEIGHT - 19);
  ctx.restore();
}
