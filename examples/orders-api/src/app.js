'use strict';

const http = require('node:http');
const { orderTotal } = require('./orders');
const { createStore } = require('./store');

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** GET /orders, GET /orders/:id, GET /orders/:id/total. */
function createApp(store) {
  return http.createServer((req, res) => {
    const match = /^\/orders(?:\/([\w-]+))?(\/total)?$/.exec(new URL(req.url, 'http://localhost').pathname);
    if (req.method !== 'GET' || !match) return send(res, 404, { error: 'not found' });
    const [, id, total] = match;
    if (!id) return send(res, 200, { orders: store.list() });
    const order = store.get(id);
    if (!order) return send(res, 404, { error: `order ${id} not found` });
    if (!total) return send(res, 200, order);
    try {
      return send(res, 200, { id, total: orderTotal(order) });
    } catch (error) {
      return send(res, 422, { error: error.message });
    }
  });
}

if (require.main === module) {
  const store = createStore([
    { id: 'A-1', items: [{ sku: 'book', unitPrice: 2000, quantity: 1 }], coupon: { type: 'percent', value: 10 } },
  ]);
  const port = Number(process.env.PORT ?? 3000);
  createApp(store).listen(port, () => process.stdout.write(`orders-api on http://localhost:${port}\n`));
}

module.exports = { createApp };
