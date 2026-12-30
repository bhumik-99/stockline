import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowDownToLine, ArrowRight, ChevronDown, CircleHelp, Clock3,
  Layers3, Package, RotateCcw, SlidersHorizontal, TrendingUp, Truck, Wallet,
} from 'lucide-react';
import { Chart } from './Chart.jsx';
import {
  analyzeDemand, dateAt, defaultPolicy, historyLength, locations, planInventory,
  policyCosts, products, sampleCount,
} from './planning.js';
import './style.css';

const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const percentage = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dayLabel = (day) => dateFormat.format(dateAt(day));
const horizonFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const signed = (value) => `${value > 0 ? '+' : ''}${value}`;
const rounded = (value) => Math.round(value * 10) / 10;

function Select({ title, value, onChange, options }) {
  return (
    <label className="select">
      <span>{title}</span>
      <div>
        <select value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </div>
    </label>
  );
}

function Metric({ label, value, note, Icon, tone = '' }) {
  return (
    <div className="metric">
      <div className="metric-top"><span>{label}</span><div className={`metric-icon ${tone}`}><Icon size={17} /></div></div>
      <strong>{value}</strong>
      <p>{note}</p>
    </div>
  );
}

function Slider({ label, name, min, max, value, unit, help, onChange }) {
  return (
    <label className="slider">
      <div><span>{label}</span><output htmlFor={name}>{name === 'shock' ? signed(value) : value}{unit}</output></div>
      <input id={name} type="range" min={min} max={max} value={value}
        aria-describedby={`${name}-help`}
        aria-valuetext={`${value}${unit}`}
        onChange={(event) => onChange(name, Number(event.target.value))}
        style={{ '--fill': `${(value - min) / (max - min) * 100}%` }} />
      <small id={`${name}-help`}>{help}</small>
    </label>
  );
}

function downloadCsv(product, location, policy, demand, current, reference) {
  const header = [
    'date', 'sku', 'location', 'lead_days', 'service_target_percent', 'demand_shock_percent',
    'forecast_units', 'forecast_p10', 'forecast_p90', 'scenario_demand_units', 'closing_stock',
    'received_units', 'ordered_units', 'lost_units', 'default_policy_closing_stock', 'default_policy_lost_units',
  ];
  const rows = current.trace.map((row, index) => {
    const point = demand.projection[index];
    return [
      dateAt(row.day).toISOString().slice(0, 10), product.id, location.id, policy.leadTime, policy.service,
      policy.shock, Math.round(point.expected), Math.round(point.low), Math.round(point.high),
      row.units, row.stock, row.receipt, row.ordered, row.short, reference.trace[index].stock,
      reference.trace[index].short,
    ];
  });
  const csv = [header, ...rows].map((row) => row.join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `stockline-${product.id}-${location.id}-${current.trace.length}d.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function App() {
  const [productId, setProduct] = useState(products[0].id);
  const [locationId, setLocation] = useState(locations[0].id);
  const [horizon, setHorizon] = useState(28);
  const [mode, setMode] = useState('inventory');
  const [showBaseline, setShowBaseline] = useState(false);
  const [policy, setPolicy] = useState(defaultPolicy);
  const product = products.find(({ id }) => id === productId);
  const location = locations.find(({ id }) => id === locationId);
  const demand = useMemo(() => analyzeDemand(product, location, horizon), [product, location, horizon]);
  const current = useMemo(() => planInventory(product, location, demand, policy), [product, location, demand, policy]);
  const reference = useMemo(() => planInventory(product, location, demand, {
    ...defaultPolicy, shock: policy.shock,
  }), [product, location, demand, policy.shock]);
  const isStock = mode === 'inventory';
  const firstOrder = current.orders[0];
  const variance = rounded((current.risk - reference.risk) * 100);
  const wapeChange = rounded((demand.baselineScore.wape - demand.modelScore.wape) * 100);

  function setParameter(name, value) {
    setPolicy((previous) => ({ ...previous, [name]: value }));
  }

  return (
    <>
      <header className="topbar">
        <div className="shell topbar-inner">
          <a className="brand" href="./"><div className="brand-icon"><Layers3 size={22} strokeWidth={2.5} /></div>Stockline</a>
          <nav aria-label="Workspace">
            <a href="#workspace" className="nav-active">Planning workspace</a>
            <a href="#methodology">Methodology</a>
          </nav>
          <span className="demo"><i /> Synthetic demo data</span>
        </div>
      </header>
      <main className="shell" id="workspace">
        <section className="intro">
          <div className="intro-art" aria-hidden="true"><i /><i /><i /><i /><i /><b /></div>
          <div className="intro-copy">
            <h1>Inventory planning</h1>
            <p>Forecast demand, stress-test replenishment, and see the cost of every decision.</p>
          </div>
          <button className="export" onClick={() => downloadCsv(product, location, policy, demand, current, reference)}>
            <ArrowDownToLine size={16} /> Export scenario
          </button>
        </section>

        <section className="filters" aria-label="Planning scope">
          <Select title="Product" value={productId} onChange={setProduct}
            options={products.map((item) => [item.id, `${item.id} · ${item.name}`])} />
          <Select title="Warehouse" value={locationId} onChange={setLocation}
            options={locations.map((item) => [item.id, item.name])} />
          <Select title="Planning horizon" value={horizon} onChange={(value) => setHorizon(Number(value))}
            options={[14, 28, 42].map((days) => [days, `Next ${days} days`])} />
          <div className="window"><Clock3 size={15} /> {horizonFormat.formatRange(dateAt(historyLength), dateAt(historyLength + horizon - 1))}</div>
        </section>

        <section className="metrics" aria-label="Scenario results">
          <Metric label="Scenario demand" value={integer.format(current.demand)}
            note={`Units across ${horizon} days`} Icon={Package} />
          <Metric label="Stockout probability" value={percentage.format(current.risk)}
            note={`${signed(variance)} pp vs. default policy`} Icon={Activity} tone={current.risk >= 0.5 ? 'warning' : 'accent'} />
          <Metric label="Expected fill rate" value={percentage.format(current.averageFill)}
            note="Share of demand fulfilled" Icon={TrendingUp} tone="green" />
          <Metric label="Expected policy cost" value={money.format(current.expectedCost)}
            note={`80% range · ${money.format(current.costRange[0])}–${money.format(current.costRange[1])}`} Icon={Wallet} tone="accent" />
        </section>

        <section className="workbench" aria-label="Scenario workspace">
          <article className="panel chart-panel">
            <div className="panel-head">
              <div><h2>{isStock ? 'Inventory projection' : 'Demand forecast'}</h2>
                <p>{isStock ? 'End-of-day stock in the selected scenario' : 'Daily units with an 80% prediction band'}</p>
              </div>
              <div className="segment" aria-label="Chart view">
                <button aria-pressed={isStock} onClick={() => setMode('inventory')}>Inventory</button>
                <button aria-pressed={!isStock} onClick={() => setMode('demand')}>Demand</button>
              </div>
            </div>
            <div className="legend">
              <span><i />{isStock ? 'Projected stock' : 'Trend forecast'}</span>
              {isStock ? <span><i className="short-dot" />Stockout day</span> : <>
                <span><i className="actual-line" />Actuals</span><span><i className="band-dot" />P10–P90</span>
              </>}
              {showBaseline && <span><i className="baseline-line" />{isStock ? 'Default policy' : 'Seasonal baseline'}</span>}
              <label><input type="checkbox" checked={showBaseline} onChange={(event) => setShowBaseline(event.target.checked)} />
                {isStock ? 'Compare default' : 'Compare seasonal baseline'}
              </label>
            </div>
            <Chart key={mode} demand={demand} plan={current} baseline={reference} mode={mode} showBaseline={showBaseline} />
            <div className="chart-footer">
              {isStock ? <>
                <span>Starting stock <strong>{integer.format(current.initial)}</strong></span>
                <span>Reorder point <strong>{integer.format(current.reorderPoint)}</strong></span>
                <span>Safety stock <strong>{integer.format(current.reserve)}</strong></span>
              </> : <>
                <span>Model WAPE <strong>{percentage.format(demand.modelScore.wape)}</strong></span>
                <span>Baseline WAPE <strong>{percentage.format(demand.baselineScore.wape)}</strong></span>
                <span>Gain vs. baseline <strong>{signed(wapeChange)} pp</strong></span>
              </>}
            </div>
          </article>

          <aside className="panel controls">
            <div className="panel-head">
              <div className="controls-title"><div className="control-icon"><SlidersHorizontal size={18} /></div><h2>Scenario controls</h2></div>
              <button className="reset" onClick={() => setPolicy(defaultPolicy)} aria-label="Reset scenario to defaults" title="Reset scenario">
                <RotateCcw size={16} />
              </button>
            </div>
            <Slider label="Supplier lead time" name="leadTime" min={1} max={21} value={policy.leadTime}
              unit=" days" help="Time from order to warehouse receipt." onChange={setParameter} />
            <Slider label="Target service level" name="service" min={80} max={99} value={policy.service}
              unit="%" help="Sets the replenishment safety buffer." onChange={setParameter} />
            <Slider label="Demand shock" name="shock" min={-30} max={50} value={policy.shock}
              unit="%" help="Unexpected change versus the forecast." onChange={setParameter} />
            <div className="presets" aria-label="Scenario presets">
              <button aria-pressed={policy.shock === 10} onClick={() => setParameter('shock', 10)}>Demand +10%</button>
              <button aria-pressed={policy.leadTime === 14} onClick={() => setParameter('leadTime', 14)}>14-day lead</button>
            </div>
          </aside>
        </section>

        <section className="details" aria-label="Replenishment details">
          <article className="panel ledger">
            <div className="panel-head">
              <div><h2>Replenishment schedule</h2><p>Purchase orders in the point forecast scenario</p></div>
              <span className="badge">{current.orders.length} {current.orders.length === 1 ? 'order' : 'orders'}</span>
            </div>
            {firstOrder ? <div className="table-wrap"><table>
              <thead><tr><th scope="col">Order date</th><th scope="col">Expected receipt</th><th scope="col">Units</th><th scope="col">Receipt status</th></tr></thead>
              <tbody>{current.orders.map((order) => (
                <tr key={order.index}>
                  <td>{dayLabel(historyLength + order.index)}</td>
                  <td>{dayLabel(historyLength + order.arrival)}</td>
                  <td>{integer.format(order.units)}</td>
                  <td><span className={`badge ${order.arrival < horizon ? 'arrives' : ''}`}>{order.arrival < horizon ? 'Within horizon' : 'After horizon'}</span></td>
                </tr>
              ))}</tbody>
            </table></div> : <p className="empty">No replenishment orders are triggered in this window.</p>}
          </article>
          <article className="panel brief">
            <div className="panel-head"><div className="controls-title"><div className="control-icon"><Truck size={18} /></div><h2>Inventory summary</h2></div></div>
            <dl>
              <div><dt>Missed units</dt><dd>{integer.format(current.lost)}</dd></div>
              <div><dt>Stockout days</dt><dd>{current.stockoutDays} / {horizon}</dd></div>
              <div><dt>Ending on hand</dt><dd>{integer.format(current.endingStock)}</dd></div>
              <div><dt>Inbound after horizon</dt><dd>{integer.format(current.inbound)}</dd></div>
            </dl>
            <p><ArrowRight size={15} /> {firstOrder ? `First order: ${integer.format(firstOrder.units)} units on ${dayLabel(historyLength + firstOrder.index)}` : 'No purchase order is triggered in this window.'}</p>
          </article>
        </section>

        <details className="panel methodology" id="methodology">
          <summary><CircleHelp size={17} /> How the forecast and simulation work</summary>
          <div>
            <p>The demand model fits weekday effects and a shared linear trend on the latest 84 days. The seasonal baseline repeats the last observed week. Weighted absolute percentage error (WAPE) divides total absolute error by total actual demand over {demand.origins} rolling historical cutoffs. The forecast band uses the 10th and 90th percentiles of errors for each lead week.</p>
            <p>Stock arrives before the day’s demand. The policy reviews stock plus inbound units daily, then orders up to the target when inventory position reaches the reorder point. The demand shock changes realized sales demand while replenishment thresholds remain based on the forecast. Missed demand is treated as lost sales.</p>
            <p>Stockout probability is the share of {sampleCount} simulated paths with at least one stockout. Each path resamples daily historical errors independently within the corresponding lead week. Policy comparisons use the same demand paths, with a {defaultPolicy.leadTime}-day lead time and {defaultPolicy.service}% service target for the default. Charts and the order schedule use the point scenario.</p>
            <p>Policy cost includes {money.format(policyCosts.ordering)} per order, {percentage.format(policyCosts.lostMargin)} of unit cost per missed sale, and {policyCosts.holding * 100}% of unit cost per unit held each day. The costs and retail data are illustrative.</p>
          </div>
        </details>
        <footer><span>Stockline</span><span>Demand forecasting &amp; inventory simulation</span></footer>
      </main>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
