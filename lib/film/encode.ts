import type { Cut } from "./fit";
import type { Renderer } from "./render";
import { FPS } from "./sequence";

export async function exportMp4(
  canvas: HTMLCanvasElement,
  renderer: Renderer,
  cut: Cut,
  signal: AbortSignal,
  update: (fraction: number) => void,
) {
  const { Output, Mp4OutputFormat, CanvasSource, BufferTarget, canEncodeVideo } = await import("mediabunny");
  const quality = 16_000_000;
  if (
    !(await canEncodeVideo("avc", {
      width: canvas.width,
      height: canvas.height,
      bitrate: quality,
      frameRate: FPS,
    }))
  ) {
    throw new Error(
      "This browser can’t encode H.264. Open the app in a recent Chrome or Safari on localhost.",
    );
  }
  const output = new Output({
    target: new BufferTarget(),
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
  });
  const video = new CanvasSource(canvas, { codec: "avc", bitrate: quality, keyFrameInterval: 1 });
  output.addVideoTrack(video, { frameRate: FPS });
  await output.start();
  try {
    // Allow for rounding, so a whole number of frames doesn't gain another one.
    const frames = Math.ceil(cut.duration * FPS - 1e-6);
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      await renderer.render(cut.frame(i / FPS), true, signal);
      await video.add(i / FPS, 1 / FPS);
      if (i % 3 === 0) {
        update((i + 1) / frames);
        // Yield periodically so cancel and progress updates work on software encoders too.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    await output.finalize();
    return new Blob([output.target.buffer!], { type: "video/mp4" });
  } catch (error) {
    if (output.state !== "finalized") await output.cancel();
    throw error;
  }
}
