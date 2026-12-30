export const products = [
  { id: 'A104', name: 'Studio Headphones', category: 'Audio', base: 112, growth: 0.21, spread: 18, cost: 48, stock: 1250 },
  { id: 'P208', name: 'Travel Power Bank', category: 'Power', base: 76, growth: 0.15, spread: 15, cost: 19, stock: 710 },
  { id: 'D312', name: 'USB-C Dock', category: 'Accessories', base: 47, growth: 0.12, spread: 10, cost: 39, stock: 480 },
  { id: 'S416', name: 'Pocket Speaker', category: 'Audio', base: 65, growth: -0.08, spread: 23, cost: 27, stock: 430 },
  { id: 'C520', name: 'Braided Cable', category: 'Accessories', base: 159, growth: 0.25, spread: 27, cost: 7, stock: 1400 },
];

export const locations = [
  { id: 'east', name: 'East distribution center', factor: 1 },
  { id: 'west', name: 'West distribution center', factor: 0.78 },
  { id: 'central', name: 'Central distribution center', factor: 0.56 },
];

export const historyLength = 196;
export const startDate = Date.UTC(2026, 5, 29);
const week = [0.91, 0.95, 1.01, 1.04, 1.17, 1.22, 0.79];
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const quantile = (sorted, p) => {
  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index);
  return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
};

export function dateAt(index) {
  return new Date(startDate + index * 86_400_000);
}

export function makeHistory(product, location) {
  let seed = Number(product.id.slice(1)) * 8191 + locations.indexOf(location) * 301;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({ length: historyLength }, (_, day) => {
    const noise = (random() + random() + random() - 1.5) * product.spread * 2;
    const promo = [53, 54, 110, 111, 151, 152, 179].includes(day) ? product.base * 0.24 : 0;
    const demand = (product.base + product.growth * day) * week[day % 7] + promo + noise;
    return Math.max(0, Math.round(demand * location.factor));
  });
}

function forecast(history, horizon) {
  // Fit an intercept for each weekday and a shared time slope by removing weekday means.
  const offset = Math.max(0, history.length - 84);
  const groups = Array.from({ length: 7 }, () => []);
  for (let day = offset; day < history.length; day++) {
    groups[day % 7].push({ day, demand: history[day] });
  }
  const centers = groups.map((group) => ({
    day: mean(group.map((row) => row.day)),
    demand: mean(group.map((row) => row.demand)),
  }));
  let numerator = 0;
  let denominator = 0;
  groups.forEach((group, weekday) => {
    for (const row of group) {
      const time = row.day - centers[weekday].day;
      numerator += time * (row.demand - centers[weekday].demand);
      denominator += time * time;
    }
  });
  const trend = denominator ? numerator / denominator : 0;
  return Array.from({ length: horizon }, (_, step) => {
    const day = history.length + step;
    const center = centers[day % 7];
    return Math.max(0, center.demand + trend * (day - center.day));
  });
}

function seasonalNaive(history, horizon) {
  const lastWeek = history.slice(-7);
  return Array.from({ length: horizon }, (_, step) => lastWeek[step % 7]);
}

function score(observations, field) {
  const actual = observations.reduce((sum, row) => sum + row.actual, 0);
  const error = observations.reduce((sum, row) => sum + row[field] - row.actual, 0);
  const absoluteError = observations.reduce((sum, row) => sum + Math.abs(row[field] - row.actual), 0);
  return { wape: absoluteError / actual, bias: error / actual };
}

export function analyzeDemand(product, location, horizon) {
  const history = makeHistory(product, location);
  const observations = [];
  const errorsByWeek = Array.from({ length: Math.ceil(horizon / 7) }, () => []);
  for (let origin = history.length - horizon - 49; origin <= history.length - horizon; origin += 7) {
    const training = history.slice(0, origin);
    const fitted = forecast(training, horizon);
    const baseline = seasonalNaive(training, horizon);
    fitted.forEach((model, step) => {
      const actual = history[origin + step];
      observations.push({ actual, model, baseline: baseline[step] });
      errorsByWeek[Math.floor(step / 7)].push(actual - model);
    });
  }
  const ranges = errorsByWeek.map((errors) => {
    errors.sort((a, b) => a - b);
    return [quantile(errors, 0.1), quantile(errors, 0.5), quantile(errors, 0.9)];
  });
  const projection = forecast(history, horizon).map((point, step) => {
    const [low, median, high] = ranges[Math.floor(step / 7)];
    return {
      day: history.length + step,
      low: Math.max(0, point + low),
      expected: point,
      median: Math.max(0, point + median),
      high: Math.max(0, point + high),
    };
  });
  const baseline = seasonalNaive(history, horizon);
  return {
    history, projection, baseline, modelScore: score(observations, 'model'),
    baselineScore: score(observations, 'baseline'), errorsByWeek, origins: 8,
  };
}

function normalQuantile(probability) {
  const tail = Math.sqrt(-2 * Math.log(1 - probability));
  return tail - (2.515517 + 0.802853 * tail + 0.010328 * tail ** 2)
    / (1 + 1.432788 * tail + 0.189269 * tail ** 2 + 0.001308 * tail ** 3);
}

export const defaultPolicy = { leadTime: 7, service: 95, shock: 0 };
export const policyCosts = { holding: 0.0007, ordering: 45, lostMargin: 0.4 };

function runInventory(daily, product, settings, captureTrace = false) {
  const { initial, reorderPoint, orderUpTo, leadTime } = settings;
  let stock = initial;
  let lost = 0;
  let total = 0;
  let stockDays = 0;
  let stockoutDays = 0;
  let cost = 0;
  const trace = [];
  const orders = [];
  const receipts = Array(daily.length + leadTime).fill(0);
  let inbound = 0;

  daily.forEach((units, index) => {
    const receipt = receipts[index];
    stock += receipt;
    inbound -= receipt;
    const position = stock + inbound;
    let ordered = 0;
    if (position <= reorderPoint) {
      ordered = orderUpTo - position;
      const arrival = index + leadTime;
      if (captureTrace) orders.push({ index, arrival, units: ordered });
      receipts[arrival] += ordered;
      inbound += ordered;
      cost += policyCosts.ordering;
    }
    const short = Math.max(0, units - stock);
    total += units;
    lost += short;
    stockoutDays += Number(short > 0);
    stock = Math.max(0, stock - units);
    stockDays += stock;
    cost += stock * product.cost * policyCosts.holding + short * product.cost * policyCosts.lostMargin;
    if (captureTrace) trace.push({ day: historyLength + index, stock, receipt, ordered, short, units });
  });
  return {
    trace, orders, cost, demand: total, endingStock: stock, inbound,
    fill: total ? (total - lost) / total : 1, lost, averageStock: stockDays / daily.length,
    stockoutDays,
  };
}

export const sampleCount = 200;

export function planInventory(product, location, demand, policy) {
  const initial = Math.round(product.stock * location.factor);
  const forecastUnits = demand.projection.map((row) => row.expected);
  const shock = 1 + policy.shock / 100;
  const daily = forecastUnits.map((units) => Math.round(units * shock));
  const residuals = demand.projection.map((row) => (row.high - row.low) / 2.563);
  const reserve = Math.ceil(normalQuantile(policy.service / 100) * mean(residuals)
    * Math.sqrt(policy.leadTime + 1));
  const average = mean(forecastUnits);
  const reorderPoint = Math.ceil(average * (policy.leadTime + 1)) + reserve;
  const orderUpTo = reorderPoint + Math.ceil(average * 7);
  const settings = { initial, reorderPoint, orderUpTo, leadTime: policy.leadTime };
  const plan = runInventory(daily, product, settings, true);

  // Use identical residual draws across policies so that differences reflect the settings.
  let seed = 271828;
  const samples = Array.from({ length: sampleCount }, () => {
    const path = forecastUnits.map((units, day) => {
      const pool = demand.errorsByWeek[Math.floor(day / 7)];
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = pool[Math.floor(seed / 4294967296 * pool.length)];
      return Math.max(0, Math.round(units * shock + noise));
    });
    return runInventory(path, product, settings);
  });

  const costs = samples.map((sample) => sample.cost).sort((a, b) => a - b);
  return {
    ...plan, initial, reserve, orderUpTo, reorderPoint,
    risk: samples.filter((sample) => sample.stockoutDays > 0).length / sampleCount,
    averageFill: mean(samples.map((sample) => sample.fill)),
    expectedCost: mean(costs),
    costRange: [quantile(costs, 0.1), quantile(costs, 0.9)],
  };
}
