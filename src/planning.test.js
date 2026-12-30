import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDemand, defaultPolicy, locations, planInventory, products } from './planning.js';

test('supported products, warehouses, and horizons produce finite forecasts and inventory scenarios', () => {
  for (const product of products) {
    for (const location of locations) {
      for (const horizon of [14, 28, 42]) {
        const demand = analyzeDemand(product, location, horizon);
        assert.equal(demand.projection.length, horizon);
        assert.equal(demand.baseline.length, horizon);
        assert.equal(demand.origins, 8);
        assert.ok(Number.isFinite(demand.modelScore.wape));
        assert.ok(demand.projection.every((point) => point.low <= point.high && point.low >= 0));
        const plan = planInventory(product, location, demand, defaultPolicy);
        assert.ok(Number.isFinite(plan.expectedCost));
        assert.ok(plan.risk >= 0 && plan.risk <= 1);
      }
    }
  }
});

test('receipts, sales, and outstanding orders reconcile and each receipt respects lead time', () => {
  const [product] = products;
  const [location] = locations;
  const demand = analyzeDemand(product, location, 28);
  const policy = { leadTime: 18, service: 97, shock: 25 };
  const plan = planInventory(product, location, demand, policy);
  const received = plan.trace.reduce((sum, day) => sum + day.receipt, 0);
  const ordered = plan.orders.reduce((sum, order) => sum + order.units, 0);
  assert.equal(plan.initial + received - plan.demand + plan.lost, plan.endingStock);
  assert.equal(ordered - received, plan.inbound);
  assert.ok(plan.trace.every((day) => day.stock >= 0 && day.short >= 0));
  assert.ok(plan.orders.every((order) => order.arrival - order.index === policy.leadTime));
  assert.deepEqual(plan, planInventory(product, location, demand, policy));
});

test('surprise demand affects stockouts without changing planned reorder thresholds', () => {
  const [product] = products;
  const [location] = locations;
  const demand = analyzeDemand(product, location, 28);
  const base = planInventory(product, location, demand, defaultPolicy);
  const surge = planInventory(product, location, demand, { ...defaultPolicy, shock: 50 });
  assert.equal(base.reorderPoint, surge.reorderPoint);
  assert.ok(surge.lost > base.lost);
  assert.ok(surge.risk > base.risk);
});
