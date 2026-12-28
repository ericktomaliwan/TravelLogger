import { expect, test } from "@playwright/test";

// Build and run this spec with the same placeholder key. No live key or metered requests.
test.skip(process.env.NEXT_PUBLIC_MAPTILER_VIDEO_KEY !== "local-simulation", "Optional imagery build");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const stops = [
      { id: "a", name: "Circular Quay", lat: -33.8613, lng: 151.2107 },
      { id: "b", name: "Martin Place", lat: -33.8676, lng: 151.2111 },
    ].map((s) => ({ ...s, country: "AU", address: s.name, mode: "walking" }));
    localStorage.setItem("travel-logger-v1", JSON.stringify({ trip: { name: "Sydney", stops } }));
  });
  await page.route("https://tiles.openfreemap.org/**", (route) => route.fulfill({
    json: { tilejson: "3.0.0", tiles: ["https://tiles.openfreemap.org/fake/{z}/{x}/{y}"] },
  }));
  await page.route("https://tiles.openfreemap.org/fake/**", (route) => route.fulfill({ status: 204 }));
  await page.route("https://tiles.maps.eox.at/**", (route) => route.fulfill({ status: 204 }));
});

test("close-ups use detailed tiles in the editor and the video", async ({ page }) => {
  const zooms: number[] = [];
  const tile = await page.evaluate(() => {
    const image = document.createElement("canvas");
    image.width = image.height = 256;
    const ctx = image.getContext("2d")!;
    ctx.fillStyle = "#0ce417";
    ctx.fillRect(0, 0, 256, 256);
    return image.toDataURL().split(",")[1];
  });
  await page.route("https://api.maptiler.com/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/tiles/satellite-v2/tiles.json" && url.searchParams.get("key") === "local-simulation") {
      return route.fulfill({
        json: { tilejson: "3.0.0", tiles: ["https://api.maptiler.com/mock/{z}/{x}/{y}"], maxzoom: 22 },
      });
    }
    zooms.push(Number(url.pathname.split("/")[2]));
    return route.fulfill({ contentType: "image/png", body: Buffer.from(tile, "base64") });
  });
  await page.goto("/");
  await expect(page.getByRole("link", { name: /MapTiler/ })).toBeVisible();
  await expect.poll(() => Math.max(...zooms)).toBeGreaterThanOrEqual(15);
  zooms.length = 0;
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByRole("button", { name: "Download MP4" })).toBeEnabled({ timeout: 30000 });
  await page.getByLabel("Video position").fill("3.4");
  await expect.poll(() => Math.max(...zooms)).toBeGreaterThanOrEqual(16);
  await expect.poll(() => page.locator(".film-screen canvas").evaluate((canvas: HTMLCanvasElement) =>
    canvas.getContext("2d")!.getImageData(300, 600, 1, 1).data[1],
  )).toBeGreaterThan(175);
});

test("a rejected key is visible before exporting", async ({ page }) => {
  await page.route("https://api.maptiler.com/**", (route) => route.fulfill({ status: 403 }));
  await page.goto("/");
  await expect(page.locator(".tile-warning")).toContainText("MapTiler");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.locator(".film-message[role=alert]")).toContainText("MapTiler", { timeout: 30000 });
  await expect(page.getByRole("button", { name: "Download MP4" })).toBeDisabled();
});
