# meja

**One table, many stalls.** A web system for a Malaysian kopitiam or food court: customers order from their table by
phone, and the order is split so that **each stall gets only its own part** — the drinks counter makes the kopi, the
nasi lemak stall makes the nasi lemak — and each stall sees what each table owes it. ("Meja" is Malay for "table".)

Status: increment 1 — the domain rules in plain TypeScript with tests. The Angular customer and stall screens come next.
Synthetic demo data only (a made-up kopitiam with made-up prices). **No payments**: the app shows amounts, it never
charges or collects money.

## Why

QR table ordering is everywhere in Malaysian F&B, and open-source QR ordering for a single kitchen is common. But a
kopitiam or food court is several businesses under one roof: the shop runs the drinks, tenants run the food stalls, and
each stall is paid by the table when it serves. A table's one order has to become one ticket per stall, every item has
to reach the right stall with its choices (kopi **ais**, **kurang manis**, **bungkus**), and a double tap on a slow
connection must not order everything twice.

## Rules (`packages/domain`)

- **Money in sen only** (`Sen` = whole number; RM 1 = 100 sen). Line total = (item price + option prices) x quantity;
  an option can be cheaper (kopi-O) but a line never goes below zero. `formatRM(1250_00)` → `RM 1,250.00`.
- **Menu** (`shop.ts`): stalls (open or closed), items on a stall with choice groups (`min`..`max` options, e.g. Sugar:
  exactly one; Add-ons: up to two), sold-out flag, tables. `validateShop` checks ids, names, prices and group limits.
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
- Next: Angular for the customer and stall screens, then a NestJS API with PostgreSQL.

## Run

```sh
npm ci
npm run format:check && npm run lint && npm run typecheck && npm test && npm run build
```

## Out of scope

Payments of any kind (no gateway, DuitNow, e-wallets or cards), delivery platforms, printers, customer accounts and
real customer data.

## License

MIT
