'use strict';

/** In-memory order store; a real service would use a database. */
function createStore(initial = []) {
  const orders = new Map(initial.map((order) => [order.id, order]));
  return {
    get: (id) => orders.get(id) ?? null,
    list: () => [...orders.values()],
    add(order) {
      if (orders.has(order.id)) throw new Error(`Order ${order.id} already exists`);
      orders.set(order.id, order);
      return order;
    },
  };
}

module.exports = { createStore };
