import { expect, orderTwoStalls, test } from './fixtures';

// Installable + offline (production build with the Angular service worker). The demo keeps its
// data in localStorage, so once the app itself is saved on the device it works with no network:
// a stall tablet keeps its queue when the shop's Wi-Fi drops.

test('the manifest makes the app installable: name, start page, colours and icons that load', async ({
  page,
  request
}) => {
  await page.goto('./?table=t3');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('manifest.webmanifest');
  const res = await request.get(`./${href}`);
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('application/manifest+json');
  const manifest = (await res.json()) as {
    name: string;
    short_name: string;
    start_url: string;
    display: string;
    theme_color: string;
    icons: { src: string; sizes: string; type: string; purpose?: string }[];
    shortcuts: { url: string }[];
  };
  expect(manifest.short_name).toBe('meja');
  expect(manifest.start_url).toBe('./');
  expect(manifest.display).toBe('standalone');
  expect(manifest.theme_color).toBe(
    await page.locator('meta[name="theme-color"]').getAttribute('content')
  );
  const sizes = manifest.icons.filter((i) => i.type === 'image/png').map((i) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons) {
    const r = await request.get(`./${icon.src}`);
    expect(r.status(), icon.src).toBe(200);
    expect(r.headers()['content-type'], icon.src).toContain(icon.type);
    if (icon.type === 'image/png') {
      // PNG header: width and height are big-endian at bytes 16-23.
      const png = await r.body();
      const [w, h] = icon.sizes.split('x').map(Number);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], icon.src).toEqual([w, h]);
    }
  }
  // Every shortcut opens a real stall screen.
  for (const s of manifest.shortcuts) {
    await page.goto(s.url);
    await expect(page.getByTestId('stall-name')).toBeVisible();
  }
});

test('offline: after one visit the customer and stall screens open and work with no network', async ({
  page,
  context
}) => {
  await page.goto('./?table=t3');
  await page.getByTestId('stall').first().waitFor();
  // Wait until the service worker controls the page and has saved every file of the app (the
  // list is its own ngsw.json), as a phone or stall tablet would after its first visit.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((ok) =>
        navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true })
      );
    }
  });
  const files = await page.evaluate(async () => {
    const ngsw = (await (await fetch('ngsw.json')).json()) as {
      assetGroups: { urls: string[] }[];
    };
    return ngsw.assetGroups.flatMap((g) => g.urls);
  });
  expect(files).toEqual(expect.arrayContaining(['/index.html', '/manifest.webmanifest']));
  await expect
    .poll(
      () =>
        page.evaluate(
          async (urls) =>
            (
              await Promise.all(urls.map((u) => caches.match(new URL(u, location.href).href)))
            ).filter((r) => !r).length,
          files
        ),
      { message: 'app files not yet saved by the service worker', timeout: 15_000 }
    )
    .toBe(0);

  await context.setOffline(true);
  // Order from the phone with no network...
  await orderTwoStalls(page);
  await expect(page.getByTestId('notice')).toBeVisible();
  // ...and the drinks stall's screen, never opened before, still opens and shows the ticket.
  await page.goto('./?stall=drinks');
  await expect(page.getByTestId('stall-name')).toBeVisible();
  await expect(page.getByText('kurang ais')).toBeVisible();
  // No update banner: nothing new was downloaded.
  await expect(page.getByTestId('update-banner')).toHaveCount(0);
  await context.setOffline(false);
});
