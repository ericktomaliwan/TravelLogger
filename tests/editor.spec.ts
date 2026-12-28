import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";

async function start(page: Page) {
  await page.goto("/");
  await expect(page.getByText("6 places")).toBeVisible();
  await expect(page.locator(".pin")).toHaveCount(6);
  await expect(page.locator(".maplibregl-canvas")).toBeVisible();
}

test("renders the sample trip and scales to phone size", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await start(page);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: info.outputPath("desktop.png") });
  await expect(page.locator(".stop-row").last()).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.locator(".stop-row").last()).toBeInViewport({ ratio: 0.99 });
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: info.outputPath("laptop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".sidebar")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: info.outputPath("phone.png") });
  const bar = await page.locator(".player").boundingBox();
  for (const label of await page.locator(".pin-label:visible").all()) {
    const box = await label.boundingBox();
    expect(box!.y + box!.height).toBeLessThan(bar!.y);
  }
  expect(errors).toEqual([]);
});

test.describe("editing", () => {
  test.beforeEach(async ({ page }) => {
    // Interaction checks use empty tiles to avoid hitting public map servers.
    await page.route("https://tiles.maps.eox.at/**", (route) => route.fulfill({ status: 204 }));
    await page.route("https://tiles.openfreemap.org/**", (route) =>
      route.fulfill({
        json: {
          tilejson: "3.0.0",
          tiles: ["https://tiles.openfreemap.org/fake/{z}/{x}/{y}"],
          version: "1.0.0",
        },
      }),
    );
    await page.route("https://tiles.openfreemap.org/fake/**", (route) => route.fulfill({ status: 204 }));
    await start(page);
  });

  test("starts a trip, searches on submit, adds a place and coordinates, and restores edits", async ({
    page,
  }) => {
    let calls = 0;
    await page.route("**/api/geocode", async (route) => {
      calls++;
      expect(route.request().postDataJSON().query).toBe("2 Macquarie Street, Sydney");
      await route.fulfill({
        json: [
          {
            name: "Sydney Opera House",
            address: "2 Macquarie Street, Sydney",
            country: "AU",
            lat: -33.85719,
            lng: 151.21512,
          },
        ],
      });
    });
    await page.getByRole("button", { name: "Route options" }).click();
    await page.getByText("New trip").click();
    await page.getByRole("button", { name: "New trip" }).click();
    await expect(page.getByText("Add your first stop")).toBeVisible();
    const search = page.getByLabel("Add an address or place");
    await search.fill("2 Macquarie Street, Sydney");
    expect(calls).toBe(0);
    await search.press("Enter");
    await page.getByRole("button", { name: /Sydney Opera House/ }).click();
    expect(calls).toBe(1);
    await expect(page.getByText("1 place", { exact: true })).toBeVisible();
    await expect(page.locator(".pin").first()).toBeInViewport();
    await search.fill("-33.852, 151.21");
    await search.press("Enter");
    await expect(page.getByText("2 places")).toBeVisible();
    expect(calls).toBe(1);
    await page.getByRole("button", { name: "Options for Dropped pin" }).click();
    await page.getByText("Edit place").click();
    await page.getByLabel("Place name").fill("Sydney Harbour");
    await page.getByText("Save changes").click();
    await page.reload();
    await expect(page.locator(".pin")).toHaveCount(2);
    await expect(page.locator(".stop-name").last()).toHaveText("Sydney Harbour");
    await page.getByRole("button", { name: "Options for Sydney Harbour" }).click();
    await page.getByText("Remove place").click();
    await expect(page.locator(".pin")).toHaveCount(1);
  });

  const opera = {
    name: "Sydney Opera House",
    address: "Sydney Opera House, 2 Macquarie Street, Sydney, Australia",
    country: "AU",
    lat: -33.85719,
    lng: 151.21512,
  };

  test("navigates a long route by visit, address or number in both views", async ({ page }) => {
    const stops = Array.from({ length: 500 }, (_, i) => ({
      name: i === 0 || i === 472 ? "Central Station" : `Stop ${i + 1}`,
      address: i === 472 ? "West entrance" : "Main Street",
      lat: 35 + i / 1000,
      lng: 139,
      country: "JP",
      mode: "train",
    }));
    stops[499].name = "Terminal".repeat(20);
    await page.getByLabel("Trip file").setInputFiles({
      name: "route.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ name: "Long route", stops })),
    });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    const rows = page.locator(".stop-row");
    const jump = page.getByRole("button", { name: "Jump to stop" });
    const search = page.getByLabel("Find a stop");
    const compact = page.getByRole("button", { name: "Compact view" });
    const selected = page.locator('.stop-info[aria-current="step"]');
    await expect(rows).toHaveCount(500);
    await expect(rows.first()).toBeInViewport({ ratio: 1 });
    const fullHeight = await rows.first().evaluate((row) => row.clientHeight);

    await jump.click();
    await expect(search).toBeFocused();
    await search.fill("absent");
    await expect(page.getByText("No matching stops")).toBeVisible();
    await search.fill("central station");
    await expect(page.getByRole("dialog").getByRole("button")).toHaveCount(2);
    await search.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(selected).toBeFocused();
    await expect(selected.locator(".stop-index")).toHaveText("473");
    await expect(rows.nth(472)).toBeInViewport({ ratio: 1 });
    await compact.click();
    await expect(compact).toHaveAttribute("aria-pressed", "true");
    expect(await rows.first().evaluate((row) => row.clientHeight)).toBeLessThan(fullHeight);
    await expect(rows.nth(472)).toBeInViewport({ ratio: 1 });

    await page.setViewportSize({ width: 320, height: 680 });
    await jump.click();
    await search.fill("#500");
    await search.press("Enter");
    await expect(selected.locator(".stop-index")).toHaveText("500");
    await expect(rows.last()).toBeInViewport({ ratio: 1 });
    expect(await page.locator(".stops").evaluate((list) => list.scrollWidth - list.clientWidth)).toBe(0);
    await jump.click();
    await search.fill("west entrance");
    await page.getByRole("dialog").getByRole("button", { name: /Central Station/ }).click();
    await expect(selected.locator(".stop-index")).toHaveText("473");
    await page.reload();
    await expect(compact).toHaveAttribute("aria-pressed", "true");
    await expect(rows.first()).toBeInViewport({ ratio: 1 });
    await page.getByRole("slider").press("End");
    await expect(rows.last()).toBeInViewport({ ratio: 1 });
  });

  test("keeps mode controls and keyboard reordering available in compact view", async ({ page }) => {
    await page.getByLabel("Compact view").click();
    await page.getByLabel("Transport from Manila, Plane").click();
    await page.getByRole("button", { name: "Train", exact: true }).click();
    const handle = page.getByLabel("Reorder Manila");
    // dnd-kit attaches the arrow-key listener on the next task after Space goes down.
    await handle.press("Space", { delay: 80 });
    const target = page.getByRole("status");
    await expect(target).toContainText("over droppable area manila");
    await page.keyboard.press("ArrowDown");
    await expect(target).toContainText("over droppable area coron");
    await page.keyboard.press("Space");
    const moved = page.locator(".stop").nth(1);
    await expect(moved.locator(".stop-name")).toHaveText("Manila");
    await expect(moved.getByLabel("Transport from Manila, Train")).toBeVisible();
  });

  test("moves a place across a long list in one step and supports undo", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByLabel("Options for Manila").click();
    await page.getByRole("button", { name: "Move to position" }).click();
    const field = page.getByRole("spinbutton", { name: "New position" });
    const move = page.getByRole("button", { name: "Move place" });
    await expect(field).toBeFocused();
    await expect(move).toBeDisabled();
    await field.fill("7");
    await expect(move).toBeDisabled();
    await page.getByRole("button", { name: "Last", exact: true }).click();
    await expect(page.getByText("After Siargao")).toBeVisible();
    await move.click();
    const names = page.locator(".stop-name");
    await expect(names.last()).toHaveText("Manila");
    await expect(names.last()).toBeInViewport();
    await page.getByLabel("Options for Manila").click();
    await page.getByRole("button", { name: "Move to position" }).click();
    await field.fill("2");
    await expect(page.getByText("Before El Nido")).toBeVisible();
    await field.press("Enter");
    await expect(names.nth(1)).toHaveText("Manila");
    await expect(names.nth(1)).toBeInViewport();
    await page.getByLabel("Undo").click();
    await expect(names.last()).toHaveText("Manila");
  });

  test("suggests addresses after a pause in typing and waits for a busy geocoder", async ({ page }) => {
    const queries: string[] = [];
    await page.route("**/api/geocode", async (route) => {
      queries.push(route.request().postDataJSON().query);
      if (queries.length === 1) await route.fulfill({ status: 429, json: { error: "Wait a second" } });
      else await route.fulfill({ json: [opera] });
    });
    const search = page.getByLabel("Add an address or place");
    await search.pressSequentially("Sydney Op", { delay: 40 });
    await expect(page.getByRole("button", { name: /Sydney Opera House/ })).toBeVisible();
    expect(queries).toEqual(["Sydney Op", "Sydney Op"]);
    await search.press("Enter");
    await page.keyboard.press("Enter");
    await expect(page.getByText("7 places")).toBeVisible();
    await expect(page.locator(".stop-name").last()).toHaveText("Sydney Opera House");
    expect(queries).toHaveLength(2);
  });

  test("changes a place by picking a suggested address", async ({ page }) => {
    await page.route("**/api/geocode", (route) => route.fulfill({ json: [opera] }));
    const row = page.locator(".stop-info").first();
    const edit = async (name: string) => {
      await page.getByRole("button", { name: `Options for ${name}` }).click();
      await page.getByText("Edit place").click();
    };
    const address = page.getByLabel("Address", { exact: true });
    const match = page.locator(".address-field .result");

    await edit("Manila");
    await expect(address).toHaveValue("Manila, Metro Manila, Philippines");
    await address.fill("Sydney Op");
    await expect(match).toBeVisible();
    // Escape dismisses the suggestions first and leaves the dialog open.
    await address.press("Escape");
    await expect(match).toHaveCount(0);
    await expect(address).toBeVisible();
    await address.fill("Sydney Opera");
    await match.click();
    await expect(address).toHaveValue(opera.address);
    await expect(page.getByLabel("Place name")).toHaveValue(opera.name);
    await expect(page.getByLabel("Latitude")).toHaveValue(String(opera.lat));
    await expect(page.getByLabel("Longitude")).toHaveValue(String(opera.lng));
    await page.getByText("Save changes").click();
    await expect(row).toHaveAttribute("title", opera.address);
    await expect(row.locator(".stop-name")).toHaveText(opera.name);
    await expect(row.locator(".flag")).toHaveText("🇦🇺");

    // A name the user wrote stays when the address changes.
    await edit("Coron");
    await page.getByLabel("Place name").fill("Dive trip");
    await address.fill("Sydney Op");
    await match.click();
    await expect(page.getByLabel("Place name")).toHaveValue("Dive trip");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator(".stop-name").nth(1)).toHaveText("Coron");
  });

  test("duplicates a place below the original and keeps the list and map in view", async ({ page }) => {
    const names = page.locator(".stop-name");
    const duplicate = async (name: string) => {
      await page.getByRole("button", { name: `Options for ${name}` }).first().click();
      await page.getByRole("button", { name: "Duplicate place" }).click();
    };
    await page.setViewportSize({ width: 1280, height: 620 });
    await page.getByRole("button", { name: "Zoom in" }).click();
    // Wait for the zoom to finish before noting where the pins are.
    const pin = page.getByRole("button", { name: "Edit El Nido on map" });
    let last = "";
    await expect(async () => {
      const now = JSON.stringify(await pin.boundingBox());
      const moved = now !== last;
      last = now;
      expect(moved).toBe(false);
    }).toPass({ intervals: [250] });

    await duplicate("Coron");
    await expect(names).toHaveText([
      "Manila",
      "Coron",
      "Coron",
      "El Nido",
      "Puerto Princesa",
      "Cebu City",
      "Siargao",
    ]);
    await expect(page.getByLabel("Transport from Coron, Boat")).toHaveCount(2);
    await expect(page.locator(".pin")).toHaveCount(7);
    // Longer than the camera and list animations.
    await page.waitForTimeout(800);
    expect(JSON.stringify(await pin.boundingBox())).toBe(last);
    await expect(page.locator(".stop-row").nth(2)).toBeInViewport({ ratio: 0.99 });
    expect(await page.locator(".stops").evaluate((list) => list.scrollTop)).toBeLessThan(100);

    // The copy is a separate stop.
    await page.getByRole("button", { name: "Options for Coron" }).nth(1).click();
    await page.getByText("Edit place").click();
    await page.getByLabel("Place name").fill("Coron again");
    await page.getByText("Save changes").click();
    await expect(names.nth(1)).toHaveText("Coron");
    await expect(names.nth(2)).toHaveText("Coron again");
    await page.getByLabel("Undo").click();
    await page.getByLabel("Undo").click();
    await expect(names).toHaveCount(6);

    await duplicate("Siargao");
    await expect(names).toHaveCount(7);
    await expect(page.getByRole("button", { name: "Options for Siargao" }).first()).toBeFocused();
    await expect(page.locator(".stop-row").last()).toBeInViewport({ ratio: 0.99 });
  });

  test("drops, drags and edits a pin, then undoes the drag", async ({ page }) => {
    await page.getByRole("button", { name: "Drop pin" }).click();
    await page.locator(".maplibregl-canvas").click({ position: { x: 400, y: 330 } });
    await page.getByLabel("Place name").fill("My stop");
    await page.getByText("Add place", { exact: true }).click();
    await expect(page.locator(".pin")).toHaveCount(7);
    const pin = page.getByRole("button", { name: "Edit My stop on map" });
    const address = page.locator(".stop-info").last();
    const before = await address.getAttribute("title");
    await pin.hover();
    const box = (await pin.boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(box.x + 95, box.y + 85, { steps: 12 });
    await page.mouse.up();
    await expect(address).not.toHaveAttribute("title", before!);
    await page.getByLabel("Undo").click();
    await expect(address).toHaveAttribute("title", before!);
    await pin.click();
    await expect(page.getByLabel("Place name")).toHaveValue("My stop");
  });

  test("changes mode, drags stops, plays and scrubs the animation", async ({ page }) => {
    await page.getByRole("button", { name: "Transport from Manila, Plane" }).click();
    await page.getByRole("button", { name: "Car", exact: true }).last().click();
    await expect(page.getByLabel("Transport from Manila, Car")).toBeVisible();
    await expect(page.locator(".vehicle.car")).toHaveCount(2);
    await page.getByRole("button", { name: "Transport from Coron, Boat" }).click();
    await page.getByRole("button", { name: "Train", exact: true }).click();
    await expect(page.getByLabel("Transport from Coron, Train")).toBeVisible();
    await expect(page.locator(".vehicle.train")).toHaveCount(1);
    const source = page.getByLabel("Reorder Manila");
    const dest = page.getByLabel("Reorder El Nido");
    const box = (await dest.boundingBox())!;
    await source.hover();
    await page.mouse.down();
    await page.mouse.move(box.x + 5, box.y + 30, { steps: 18 });
    await page.mouse.up();
    await expect(page.locator(".stop-name").nth(2)).toHaveText("Manila");
    // dnd-kit suppresses document clicks for 50 ms after dropping the item.
    await page.getByLabel("Undo").click({ delay: 80 });
    await expect(page.locator(".stop-name").first()).toHaveText("Manila");
    await page.getByLabel("Redo").click();
    await expect(page.locator(".stop-name").nth(2)).toHaveText("Manila");
    await page.getByRole("button", { name: "Expand map", exact: true }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.locator(".sidebar")).toBeHidden();
    await expect(page.locator(".vehicle.moving")).toBeVisible();
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByRole("slider").press("End");
    await expect(page.getByLabel("Replay", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".sidebar")).toBeVisible();
    await expect(page.getByRole("slider")).toHaveValue("0");
  });
});

test("exports the trip as JSON and imports it again", async ({ page }) => {
  await page.route(/tiles\.maps\.eox\.at|tiles\.openfreemap\.org/, (route) => route.fulfill({ status: 204 }));
  await start(page);
  const menu = async (name: string) => {
    await page.getByRole("button", { name: "Route options" }).click();
    await page.getByRole("button", { name, exact: true }).click();
  };
  const choose = async (content: string, open = () => menu("Import from JSON")) => {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), open()]);
    await chooser.setFiles({ name: "trip.json", mimeType: "application/json", buffer: Buffer.from(content) });
  };
  const names = page.locator(".stop-name");
  const original = await names.allTextContents();

  const [download] = await Promise.all([page.waitForEvent("download"), menu("Export as JSON")]);
  expect(download.suggestedFilename()).toBe("Philippines-Trip.json");
  const exported = await readFile((await download.path())!, "utf8");

  // An empty trip is replaced right away, and it can't be exported.
  await menu("New trip");
  await page.getByRole("button", { name: "New trip" }).click();
  await expect(page.getByText("Add your first stop")).toBeVisible();
  await page.getByRole("button", { name: "Route options" }).click();
  await expect(page.getByText("Export as JSON")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await choose(exported);
  await expect(names).toHaveText(original);
  await expect(page.locator(".trip-name")).toHaveText("Philippines Trip");
  await expect(page.getByLabel("Transport from El Nido, Car")).toBeVisible();

  // A trip with places is replaced only after asking.
  const small = JSON.stringify({ name: "Sydney", stops: [{ name: "Manly", lat: -33.8, lng: 151.28 }] });
  await choose(small);
  await expect(page.getByRole("dialog")).toContainText("Import “Sydney”?");
  await expect(page.getByRole("dialog")).toContainText("It has 1 place and replaces your current trip.");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(names).toHaveText(original);

  // A bad file changes nothing and leads straight to another try.
  await choose('{"stops":[{"name":"Nowhere"}]}');
  await expect(page.getByRole("dialog")).toContainText("Place 1 (Nowhere) needs a lat");
  await choose(small, () => page.getByRole("button", { name: "Choose another file" }).click());
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(names).toHaveText(["Manly"]);
  await expect(page.locator(".pin").first()).toBeInViewport();
  await page.reload();
  await expect(names).toHaveText(["Manly"]);
  await choose(exported);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(names).toHaveText(original);
  await page.getByLabel("Undo").click();
  await expect(names).toHaveText(["Manly"]);
});

test.describe("road routes", () => {
  // El Nido to Puerto Princesa by way of a point well east of the straight line.
  const road = { km: 266.6, line: "wkfcAgduwUvtjDweh@fpjB~ggD" };
  const straight = (page: Page) => page.locator(".leg-distance").nth(2);

  test.beforeEach(async ({ page }) => {
    await page.route(/tiles\.maps\.eox\.at|tiles\.openfreemap\.org/, (route) => route.fulfill({ status: 204 }));
  });
  const toggle = async (page: Page) => {
    await page.getByRole("button", { name: "Route options" }).click();
    await page.getByRole("button", { name: "Follow roads by car" }).click();
  };

  test("walking animates and follows pedestrian routes only when enabled", async ({ page }) => {
    const legs: string[] = [];
    await page.route("**/api/road", (route) => {
      legs.push(route.request().postDataJSON().leg);
      return route.fulfill({ json: { road } });
    });
    const walk = async () => {
      await page.getByRole("button", { name: "Route options" }).click();
      await page.getByRole("button", { name: "Follow walking paths" }).click();
    };
    await start(page);
    await page.getByLabel("Transport from El Nido, Car").click();
    await page.getByRole("button", { name: "Walking", exact: true }).click();
    await expect(page.getByLabel("Transport from El Nido, Walking")).toBeVisible();
    await expect(page.locator(".vehicle.walking svg circle")).toHaveCount(1);
    await expect(page.locator(".paths g").nth(2)).toHaveAttribute("stroke-dasharray", "0.5 9");
    await toggle(page);
    await page.getByRole("slider").fill("8");
    const stride = page.locator(".vehicle.walking.moving path").last();
    const before = await stride.getAttribute("d");
    await page.getByRole("slider").fill("8.25");
    await expect(stride).not.toHaveAttribute("d", before!);
    await page.waitForTimeout(550);
    expect(legs).toEqual([]);
    await walk();
    await expect(straight(page)).toHaveAttribute("title", "Walking distance");
    await expect(straight(page)).toHaveText("267 km");
    await page.reload();
    await expect(page.getByLabel("Transport from El Nido, Walking")).toBeVisible();
    await expect(straight(page)).toHaveText("267 km");
    await walk();
    await expect(straight(page)).toHaveText("174 km");
    expect(legs).toEqual(["walking:119.389,11.179;118.7384,9.7494"]);
  });

  test("cars follow roads once turned on, and the routes are saved with the trip", async ({ page }) => {
    const legs: string[] = [];
    await page.route("**/api/road", async (route) => {
      legs.push(route.request().postDataJSON().leg);
      if (legs.length === 1) await route.fulfill({ status: 429, headers: { "Retry-After": "1" }, json: {} });
      else await route.fulfill({ json: { road } });
    });
    await start(page);
    await expect(straight(page)).toHaveText("174 km");
    await page.waitForTimeout(1000);
    expect(legs).toEqual([]);
    const line = page.locator(".paths g").nth(2).locator("path").last();
    await expect(line).toHaveAttribute("d", /Q/);

    await toggle(page);
    await expect(page.getByText("Finding road routes, 1 left")).toBeVisible();
    await expect(straight(page)).toHaveText("267 km");
    await expect(page.locator(".road-status")).toHaveCount(0);
    await expect(line).toHaveAttribute("d", /L.*L/);
    await expect(page.locator(".summary")).toContainText("1,504 km");
    await expect(page.getByRole("link", { name: "Report a map error" })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    const [credits, player] = [page.locator(".map-credits"), page.locator(".player")];
    await expect(async () => {
      const bar = (await player.boundingBox())!;
      expect((await credits.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    }).toPass({ timeout: 5000 });
    await page.setViewportSize({ width: 1440, height: 900 });
    // The first answer asked for a pause. Only rounded positions are sent.
    expect(legs).toEqual(Array(2).fill("119.389,11.179;118.738,9.749"));

    await page.reload();
    await expect(straight(page)).toHaveText("267 km");
    await page.getByRole("button", { name: "Transport from El Nido, Car" }).click();
    await page.getByRole("button", { name: "Train", exact: true }).click();
    await expect(straight(page)).toHaveText("174 km");
    await page.getByLabel("Undo").click();
    await expect(straight(page)).toHaveText("267 km");
    await toggle(page);
    await expect(straight(page)).toHaveText("174 km");
    await expect(line).toHaveAttribute("d", /Q/);
    await page.waitForTimeout(800);
    expect(legs).toHaveLength(2);
  });

  test("legs stay straight when there is no road or the service is down", async ({ page }) => {
    let down = true;
    await page.route("**/api/road", (route) =>
      down ? route.fulfill({ status: 503, json: { error: "Down" } }) : route.fulfill({ json: { road: null } }),
    );
    await start(page);
    await toggle(page);
    await expect(page.getByText("Couldn’t load road routes.")).toBeVisible();
    await expect(straight(page)).toHaveText("174 km");
    down = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(straight(page)).toHaveText("174 km · no road");
    await expect(page.locator(".road-status")).toHaveCount(0);
  });
});

test("switches map layers, displays street tiles and returns to the route", async ({ page }) => {
  await start(page);
  await page.getByLabel("Map style, Satellite").click();
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await page.getByLabel("Map style, Dark").click();
  await page.getByRole("button", { name: "Streets", exact: true }).click();
  await expect(page.getByLabel("Map style, Streets")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".tile-warning")).toHaveCount(0);
  await expect(page.locator(".pin")).toHaveCount(6);
});
