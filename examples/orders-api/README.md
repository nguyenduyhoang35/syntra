# orders-api: sample project

A small HTTP API for orders, with no dependencies, for trying Syntra on code that is not yours. It has
one known bug: a percent coupon subtracts its value in cents instead of a percentage
(`applyCoupon(2000, { type: 'percent', value: 10 })` returns 1990, not 1800).

| | |
|---|---|
| `src/orders.js` | subtotal, coupon, total |
| `src/store.js` | in-memory orders |
| `src/app.js` | `GET /orders`, `/orders/:id`, `/orders/:id/total` |
| `test/` | 4 tests with `node --test`; none covers the percent coupon |

Needs Node.js 20 or later. `npm test`, `npm run build` and `npm start` (port 3000) need no install.

## Try it

Copy it out of the repository so Syntra installs into its own git repository:

```bash
cp -R examples/orders-api ~/orders-api && cd ~/orders-api
git init -q && git add -A && git commit -qm sample
syntra init --adapter claude-code --yes
git add -A && git commit -qm "add syntra"
```

Then follow [Your first project](../../docs/getting-started/FIRST-PROJECT.md).

## Per-test reports for the regression gates

`gate.regression-proof` and `gate.no-regression` compare individual tests, so they need a per-test
report. With Node.js 20.11 or later, create `.syntra/gates.json`:

```json
{
  "gates": {
    "gate.regression-proof": {
      "command": "node --test --test-reporter=junit --test-reporter-destination=.syntra/reports/junit.xml",
      "artifact": ".syntra/reports/junit.xml"
    },
    "gate.no-regression": {
      "command": "node --test --test-reporter=junit --test-reporter-destination=.syntra/reports/junit.xml",
      "artifact": ".syntra/reports/junit.xml"
    }
  }
}
```

Without it, those two gates report `NOT_VERIFIED` and print what to add.

The steps in the guide are run on every change to Syntra by `tests/e2e/sample-workflows.test.ts`.
