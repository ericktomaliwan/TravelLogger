import { test, expect } from "@playwright/test";
test("dense city playback", async ({ page }, info) => {
  test.skip(!process.env.RENDER_SAMPLE, "Opt in to load real satellite imagery");
  test.setTimeout(100000);
  await page.addInitScript(() => {
    const stops = [
      ["Manly", -33.8, 151.284, "plane"],
      ["Martin Place", -33.8676, 151.2112, "plane"],
      ["The Strand", -33.8694, 151.20785, "car"],
      ["Queen Victoria Building", -33.8718, 151.2067, "car"],
      ["Circular Quay", -33.8614, 151.2109, "boat"],
      ["Manly", -33.8, 151.284, "plane"],
    ].map(([name, lat, lng, mode], i) => ({
      name,
      lat,
      lng,
      mode,
      address: name + ", Australia",
      id: "s" + i,
      country: "AU",
    }));
    localStorage.setItem(
      "travel-logger-v1",
      JSON.stringify({ trip: { name: "Sydney", stops }, base: "dark", units: "km" }),
    );
  });
  await page.goto("/");
  await expect(page.locator(".pin")).toHaveCount(6);
  await page.getByText("Preview", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause video" })).toBeVisible({ timeout: 45000 });
  const screen = page.locator(".film-screen");
  for (const i of [2.7, 4.3, 5.2, 7.5, 9.3]) {
    await expect
      .poll(async () => Number(await page.locator(".film-controls input").inputValue()), {
        timeout: 45000,
        intervals: [100],
      })
      .toBeGreaterThanOrEqual(i);
    await screen.screenshot({ path: info.outputPath("time" + i + ".png") });
    // A failed map load previously left the entire city background black.
    const visible = await screen.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext("2d")!.getImageData(180, 400, 550, 150);
      let light = 0;
      for (let n = 0; n < data.length; n += 4) if (data[n] + data[n + 1] + data[n + 2] > 145) light++;
      return light / (data.length / 4);
    });
    expect(visible).toBeGreaterThan(0.03);
  }
  await page.getByLabel("Video position").press("Home");
  await page.getByLabel("Video position").fill("4.3");
  await page.waitForLoadState("networkidle");
  await screen.screenshot({ path: info.outputPath("city.png") });
  await page.getByRole("button", { name: "Back to editor" }).click();
  await expect(page.locator(".cinema")).toHaveCount(0);
});
