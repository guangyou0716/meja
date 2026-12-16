// Draws the app icons (public/icons/*.png) from public/favicon.svg with Playwright's Chromium,
// so the PNGs always match the SVG. Run from apps/web: node scripts/make-icons.mjs
// The maskable icon puts the drawing inside the middle 80% (the safe zone) on a full-bleed
// background, because launchers may cut it to a circle or a rounded square.
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const svg = await readFile(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const out = (name) => new URL(`../public/icons/${name}`, import.meta.url).pathname;

const icons = [
  { name: 'icon-192.png', size: 192, inset: 0, bg: 'transparent' },
  { name: 'icon-512.png', size: 512, inset: 0, bg: 'transparent' },
  { name: 'icon-maskable-512.png', size: 512, inset: 0.1, bg: '#7c2d12' }
];

const browser = await chromium.launch();
try {
  for (const { name, size, inset, bg } of icons) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const pad = Math.round(size * inset);
    await page.setContent(
      `<body style="margin:0;background:${bg}"><img src="${dataUrl}" style="display:block;` +
        `margin:${pad}px;width:${size - 2 * pad}px;height:${size - 2 * pad}px"></body>`
    );
    await page.screenshot({ path: out(name), omitBackground: bg === 'transparent' });
    await page.close();
  }
} finally {
  await browser.close();
}
