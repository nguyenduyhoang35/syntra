'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { createStore } = require('../src/store');

async function get(server, path) {
  const { port } = server.address();
  const res = await fetch(`http://127.0.0.1:${port}${path}`);
  return { status: res.status, body: await res.json() };
}

test('serves an order and its total, and 404 for an unknown one', async (t) => {
  const store = createStore([{ id: 'A-1', items: [{ sku: 'book', unitPrice: 2000, quantity: 1 }] }]);
  const server = createApp(store).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));

  assert.deepEqual(await get(server, '/orders/A-1/total'), { status: 200, body: { id: 'A-1', total: 2000 } });
  assert.equal((await get(server, '/orders/nope')).status, 404);
});
