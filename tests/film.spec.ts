import { test, expect } from "@playwright/test";
import { Input, Mp4InputFormat, FilePathSource } from "mediabunny";

test("fits the video to a chosen or custom length", async ({ page }, info) => {
  test.setTimeout(120000);
  await page.route("https://tiles.maps.eox.at/**", (route) => route.fulfill({ status: 204 }));
  await page.route("https://tiles.openfreemap.org/**", (route) =>
    route.fulfill({
      json: { tilejson: "3.0.0", tiles: ["https://tiles.openfreemap.org/fake/{z}/{x}/{y}"], version: "1.0.0" },
    }),
  );
  await page.route("https://tiles.openfreemap.org/fake/**", (route) => route.fulfill({ status: 204 }));
  await page.goto("/");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const download = page.getByRole("button", { name: "Download MP4" });
  await expect(download).toBeEnabled({ timeout: 35000 });
  const position = page.getByLabel("Video position");
  await expect(position).toHaveAttribute("max", /^16\.8/);

  await page.getByRole("button", { name: "Video length, Full trip" }).click();
  await page.getByRole("button", { name: "10 seconds" }).click();
  await expect(position).toHaveAttribute("max", "10");
  await expect(page.getByLabel("Video speed")).toHaveCount(0);

  // The menu also works from the keyboard and refuses lengths out of range.
  await page.getByRole("button", { name: "Video length, 10s" }).press("Enter");
  await expect(page.getByRole("button", { name: /^Full trip/ })).toBeFocused();
  const custom = page.getByLabel(/Custom length in seconds/);
  for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
  await expect(custom).toBeFocused();
  await custom.fill("2");
  await custom.press("Enter");
  await expect(custom).toBeVisible();
  await custom.fill("3");
  await custom.press("Enter");
  await expect(position).toHaveAttribute("max", "3");

  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 90000 }), download.click()]);
  expect(file.suggestedFilename()).toBe("Philippines-Trip-3s-1080x1920.mp4");
  const path = info.outputPath("three-seconds.mp4");
  await file.saveAs(path);
  const input = new Input({ formats: [new Mp4InputFormat()], source: new FilePathSource(path) });
  const stats = await (await input.getPrimaryVideoTrack())!.computePacketStats();
  expect(stats.packetCount).toBe(90);
  expect(await input.computeDuration()).toBeCloseTo(3, 2);
  input.dispose();

  // A different length needs a new export.
  await expect(page.getByText("Save MP4 again")).toBeVisible();
  await page.getByRole("button", { name: "Video length, 3s" }).click();
  await page.getByRole("button", { name: "5 seconds", exact: true }).click();
  await expect(download).toBeVisible();
});

test("exports an actual 1080x1920 H.264 video", async ({ page }, info) => {
  test.skip(!process.env.RENDER_SAMPLE, "Opt in to render the real satellite animation");
  test.setTimeout(420000);
  let count = 0,
    failed = 0;
  page.on("pageerror", (err) => console.log(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(msg.text().slice(0, 200));
  });
  page.on("response", (res) => {
    if (res.url().includes("tiles.maps.eox.at")) {
      count++;
      if (!res.ok() && res.status() !== 304) failed++;
    }
  });
  await page.goto("/");
  await expect(page.locator(".pin")).toHaveCount(6);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.locator(".cinema")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download MP4" })).toBeEnabled({ timeout: 35000 });
  await page.screenshot({ path: info.outputPath("start.png") });
  await page.getByRole("button", { name: "Download MP4" }).click();
  const begin = Date.now();
  const log = setInterval(async () => {
    if (page.isClosed()) return;
    const status = await page
      .locator(".film-footer")
      .textContent()
      .catch(() => "");
    console.log(Math.round((Date.now() - begin) / 1000), status, "tiles", count, "failed", failed);
  }, 7000);
  try {
    const download = await Promise.race([
      page.waitForEvent("download", { timeout: 360000 }),
      page
        .getByRole("alert")
        .filter({ hasText: "retry" })
        .waitFor({ timeout: 360000 })
        .then(async () => {
          throw new Error(await page.locator(".film-message").innerText());
        }),
    ]);
    const path = "exports/" + download.suggestedFilename();
    await download.saveAs(path);
    const input = new Input({ formats: [new Mp4InputFormat()], source: new FilePathSource(path) });
    const track = await input.getPrimaryVideoTrack();
    expect(await track!.getDisplayWidth()).toBe(1080);
    expect(await track!.getDisplayHeight()).toBe(1920);
    expect(await track!.getCodec()).toBe("avc");
    const stats = await track!.computePacketStats();
    expect(stats.averagePacketRate).toBeCloseTo(30, 1);
    console.log(path, await input.computeDuration(), stats);
    input.dispose();
    await page.screenshot({ path: info.outputPath("end.png") });
  } finally {
    clearInterval(log);
  }
});
