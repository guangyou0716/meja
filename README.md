# meja

**One table, many stalls.** A web system for a Malaysian kopitiam or food court: customers order from their table by
phone, and the order is split so that **each stall gets only its own part** — the drinks counter makes the kopi, the
nasi lemak stall makes the nasi lemak — and each stall sees what each table owes it. ("Meja" is Malay for "table".)

Status: browser-only MVP. The domain rules in plain TypeScript; the **Angular customer screen** (pick or scan the
table, browse the menu by stall, choose options, place, follow each stall's part); the **stall screen**
(`?stall=drinks`, `?stall=nasi-lemak`, `?stall=ckt`: a stall's queue, one step per tap (new, being made, ready,
served), cancel a new ticket with a reason the table sees, sold-out toggle, what each table owes); EN / BM / 中文; and
an **installable app that works offline**. There is no server in the demo yet: the customer and stall screens are tabs
of one browser and share its saved data (a change in one tab shows in the other without a reload). A NestJS +
PostgreSQL API is in review as a separate pull request.
Synthetic demo data only (a made-up kopitiam with made-up prices). **No payments**: the app shows amounts, it never
charges or collects money.

**Live demo:** https://meja-demo.guangyou.workers.dev/?table=t3 (browser-only: no server, no sign-in; your orders stay in
your browser's localStorage).

## Why

QR table ordering is everywhere in Malaysian F&B, and open-source QR ordering for a single kitchen is common. But a
kopitiam or food court is several businesses under one roof: the shop runs the drinks, tenants run the food stalls, and
each stall is paid by the table when it serves. A table's one order has to become one ticket per stall, every item has
to reach the right stall with its choices (kopi **ais**, **kurang manis**, **bungkus**), and a double tap on a slow
connection must not order everything twice.

## Customer screen (`apps/web`)

| Menu by stall                   | Choices for one item                    | The order                       | Placed: one part per stall                |
| ------------------------------- | --------------------------------------- | ------------------------------- | ----------------------------------------- |
| ![Menu](docs/customer-menu.png) | ![Item choices](docs/customer-item.png) | ![Cart](docs/customer-cart.png) | ![Placed order](docs/customer-orders.png) |

- **Table from the QR link**: `/?table=t3` opens the menu for Table 3; an unknown or missing table asks "Which table are
  you at?". Changing table empties the cart.
- **Menu by stall**, with closed stalls and sold-out items shown but not orderable.
- **Item choices**: "choose 1" groups start on their first option (Hot, Normal...), optional groups and add-ons up to
  their limit, quantity 1-20, a note for the stall; the button shows the line price as you choose.
- **Cart**: each line with its choices and price, + / − (− on 1 removes it). A line the menu no longer allows (sold out
  since it was added) shows why and blocks placing.
- **Place**: the cart gets one client key, kept until the order goes through, so a retry of the same cart can never
  become a second order; a changed cart gets a new key. The placed screen shows each stall's ticket, its status and
  what to pay that stall.
- Saved in `localStorage` (format version 1; unreadable data is copied aside to `meja.state.unreadable`, never thrown
  away). Focus moves to the new screen's heading on every screen change; checked with axe and layout probes at 320,
  360, 390, 600, 768 and 1280 px (no sideways scroll).

## Stall screen and languages

| Stall queue (`?stall=drinks`)        | Menu in Bahasa Melayu                    | Stall screen in 中文                   |
| ------------------------------------ | ---------------------------------------- | -------------------------------------- |
| ![Stall queue](docs/stall-queue.png) | ![Menu in BM](docs/customer-menu-ms.png) | ![Stall in Chinese](docs/stall-zh.png) |

- **Ticket age**: each open ticket shows how long ago the order came in ("Just in", then "Waiting 7 min"), refreshed
  every 30 s and when the tab is shown again. A ticket still new or being made 10 minutes after the order is marked
  **Late** (a word and a red edge, not colour alone); a ready ticket is not. Times come from an injected clock
  (`CLOCK`), so the unit tests move time by hand and the browser test uses Playwright's fake clock — no test waits for
  real minutes.
- **New-ticket alert (opt-in)**: a "Sound and vibration for new tickets" checkbox on the stall screen, off by default
  and remembered on that device (`meja.stallAlert`). A ticket arriving from another tab rings once (a two-tone Web Audio
  beep — no sound file, nothing fetched — plus a short vibration where the device has one). Browsers only allow sound
  and vibration after the page has been tapped, so the chime checks `navigator.userActivation` and stays silent
  instead of logging blocked-call warnings. Every arrival is also read out by screen readers through a polite live
  region ("New ticket: Table 5"), with or without sound. The stall's own steps never ring.
- **EN · BM · 中文** switch in the header of both screens (`aria-pressed`, each button has its own `lang`). The choice is
  saved in `localStorage` (`meja.locale`); a first visit follows the browser language. `<html lang>` (`en`, `ms`,
  `zh-Hans`) and the page title follow the switch.
- Typed catalogs in `apps/web/src/app/i18n/catalog.ts`: English is the source and Malay/Chinese are
  `Record<UiKey, string>`, so a missing translation does not compile. The domain gives every refusal a stable key and
  parameters; Malay and Chinese have one message per domain key (again checked by the compiler), English shows the
  domain's own message. Shop names inside a refusal (item, choice group) come with the shop's translations
  (`paramNames`), so a sold-out line reads "炒粿条 (Char kuey teow) 已售完。" in Chinese. On-screen messages are
  kept as keys / domain errors, not strings, so a message already shown changes language with the switch.
- Unit tests check same placeholders in every language, no English left in Malay/Chinese, and that every real domain
  refusal reads fully in both.
- **Shop names in every language**: stalls, items, choice groups, options and tables can carry the shop's own Malay
  and Chinese names (`names: { ms, zh }`); a language left out falls back to the main name (Kopi and Nasi Lemak
  Contoh are the same in Malay). The names are copied into each order line and ticket, so one order reads "1 × Char kuey
  teow (Not spicy, Regular)" on the customer's English phone and "1 × 炒粿条 (Char kuey teow) (不辣、普通)" on a stall
  screen set to 中文 (checked by an e2e test).

## Install and offline

- The production build is a **Progressive Web App**: `manifest.webmanifest` (name, colours, start page, 192/512 px icons
  and a maskable icon drawn from `favicon.svg` by `apps/web/scripts/make-icons.mjs`, and shortcuts to the three stall
  screens), so phones and stall tablets can add it to the home screen and open it full screen.
- The **Angular service worker** (`@angular/service-worker`, `ngsw-config.json`) saves every file of the app on the
  first visit. After that the customer and stall screens open and work with no network — the demo keeps its orders in
  `localStorage`, so a stall tablet keeps its queue when the shop's Wi-Fi drops. It is registered only once the first
  screen has settled, and not at all in development.
- **Updates**: a new version is downloaded in the background; a bar then says "A new version of meja is ready" with
  **Reload** (in the chosen language; it sits in a live region so screen readers announce it). If the saved copy can no
  longer be used, the bar asks for a reload instead. Nothing is lost on reload: the cart and orders are in
  `localStorage`, not in the page.
- `e2e/pwa.e2e.ts` checks the manifest and that each icon loads at its stated size, then visits once, waits until the
  service worker has saved every file listed in its `ngsw.json`, goes offline, places an order and opens a stall screen
  it never opened before. (With service workers blocked the same test fails at the first offline page load.)
- `e2e/update.e2e.ts` tests the update bar end to end with the real service worker and no test hook in the app: after
  the app is saved, the test server hands that browser (and only that one, by a cookie) a "next build" — a changed
  `index.html` plus an `ngsw.json` with its hash — as a phone would see after a redeploy. The bar appears, is announced
  in a live region, passes axe, fits at 320/360 px in English, Malay and Chinese with a 44 px Reload, and Reload opens
  the new build with the table kept. (If the served hash does not match the file, the download fails and the test
  fails.)

| Update bar after a redeploy        |
| ---------------------------------- |
| ![Update bar](docs/update-bar.png) |

## Rules (`packages/domain`)

- **Money in sen only** (`Sen` = whole number; RM 1 = 100 sen). Line total = (item price + option prices) x quantity;
  an option can be cheaper (kopi-O) but a line never goes below zero. `formatRM(1250_00)` → `RM 1,250.00`.
- **Menu** (`shop.ts`): stalls (open or closed), items on a stall with choice groups (`min`..`max` options, e.g. Sugar:
  exactly one; Add-ons: up to two), sold-out flag, tables. Optional Malay / Chinese names on each (`localName(thing, lang)` picks one, falling back to
  the main name). `validateShop` checks ids, names (other-language names too: known language, 1-60 characters),
  prices and group limits.
- **Placing an order** (`order.ts`): every cart line is checked against the menu right now (item exists, stall open,
  not sold out, each choice group answered within its limits, no unknown options, quantity 1-20, note up to 80
  characters, at most 30 lines). Names and prices are **copied into the order**, so a later menu change does not alter
  it.
- **Idempotent**: the phone sends a client key with the cart. The same key with the same cart (a retry) returns the
  first order and adds nothing; the same key with a different cart is refused.
- **Split rule** (`ticket.ts`): an order becomes one ticket per stall, in the shop's stall order; every order line is in
  exactly one ticket (its item's stall) and the ticket totals add up to the order total. A property test checks this
  for 2,000 random carts (seeded, replayable), plus the retry rule.
- **Ticket steps**: new → preparing → ready → served, each with a time; a stall can cancel a ticket only while it is
  new, with a reason the table sees. Times are ISO 8601 instants given by the caller; the domain never reads the clock.
- **Amounts due** per stall per table: served tickets are due, open ones pending, cancelled ones not owed.

## Stack

- npm workspaces monorepo; `packages/domain` is plain TypeScript 6 (strict, `exactOptionalPropertyTypes`,
  `noUncheckedIndexedAccess`), no framework, so the same rules can run in the browser, in tests and in an API.
- Vitest, ESLint (typescript-eslint), Prettier, GitHub Actions on Node 22 and 24, Dependabot.
- `apps/web`: Angular 22 (standalone components, signals, zoneless, `OnPush`), unit and component tests with the
  Angular Vitest builder (TestBed + jsdom). The domain package is imported as source, so the screen uses exactly the
  tested rules.
- Browser tests: Playwright (Chromium at 390 px and 1280 px) against the production build, served by
  `apps/web/e2e/serve.mjs` with the same headers as the demo (`public/_headers`, CSP included). Every test fails on a
  console error or a CSP violation; axe-core checks WCAG 2.2 AA on the customer and stall screens. On small phones
  (320/360 px, in English, Malay and Chinese) `e2e/narrow.e2e.ts` walks every customer screen and every stall screen state (empty, ticket, ready,
  owed + done, cancel form with error, sold out) and fails on sideways scroll, anything past the screen edge, clipped
  text, or a control under 44 px (a radio or checkbox counts its label).
- Next: a NestJS API with PostgreSQL (orders and stall screens across devices), then shop setup screens.

## Run

```sh
npm ci
npm run format:check && npm run lint && npm run typecheck && npm test && npm run build
npm start --workspace @meja/web   # http://localhost:4200/?table=t3

# browser tests (after npm run build; first time: npx playwright install chromium)
npm run e2e --workspace @meja/web
```

## Demo deploy

`apps/web/wrangler.demo.jsonc` (Worker `meja-demo`) serves the built files with Cloudflare Workers static assets: no
Worker code, no server, no database. `apps/web/public/_headers` sets the CSP (`script-src 'self'`, no inline script;
`style-src` also allows inline styles because Angular adds component styles at run time), `nosniff`, `no-referrer`,
a Permissions-Policy and `X-Frame-Options: DENY`. Deploy (needs Cloudflare credentials in the environment):

```sh
cd apps/web && npm run build && npx wrangler deploy -c wrangler.demo.jsonc
```

## Out of scope

Payments of any kind (no gateway, DuitNow, e-wallets or cards), delivery platforms, printers, customer accounts and
real customer data.

## License

MIT
