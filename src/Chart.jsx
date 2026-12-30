import React, { useEffect, useRef, useState } from 'react';
import { dateAt, historyLength } from './planning.js';

const number = new Intl.NumberFormat('en-US');
const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function Chart({ demand, plan, baseline, mode, showBaseline }) {
  const canvas = useRef(null);
  const [size, setSize] = useState({ width: 600, height: 260 });
  const [active, setActive] = useState(null);
  const isStock = mode === 'inventory';
  const historical = isStock ? [] : demand.history.slice(-21).map((units, index) => ({
    day: historyLength - 21 + index, units,
  }));
  const future = isStock ? plan.trace : demand.projection;
  const rows = [...historical, ...future];
  const index = active === null ? null : Math.min(active, rows.length - 1);
  const selected = index === null ? null : rows[index];
  const padding = { left: 44, right: 16, top: 15, bottom: 29 };
  const width = size.width - padding.left - padding.right;
  const height = size.height - padding.top - padding.bottom;
  const values = isStock
    ? [...plan.trace.map((row) => row.stock), ...(showBaseline ? baseline.trace.map((row) => row.stock) : [])]
    : [...historical.map((row) => row.units), ...future.map((row) => row.high), ...(showBaseline ? demand.baseline : [])];
  const peak = Math.max(1, ...values);
  const step = peak > 700 ? 250 : peak > 220 ? 100 : 50;
  const ceiling = Math.ceil(peak / (step * 4)) * step * 4;
  const x = (i) => padding.left + i / (rows.length - 1) * width;
  const y = (units) => padding.top + (1 - units / ceiling) * height;

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const ctx = canvas.current.getContext('2d');
    const palette = getComputedStyle(canvas.current);
    const color = (name) => palette.getPropertyValue(`--${name}`).trim();
    const scale = window.devicePixelRatio || 1;
    canvas.current.width = Math.round(size.width * scale);
    canvas.current.height = Math.round(size.height * scale);
    ctx.scale(scale, scale);
    ctx.font = '11px system-ui';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    function line(points, color, dash = [], lineWidth = 2.5) {
      ctx.beginPath();
      points.forEach(([pointX, pointY], i) => i ? ctx.lineTo(pointX, pointY) : ctx.moveTo(pointX, pointY));
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (let tick = 0; tick <= 4; tick++) {
      const value = ceiling * tick / 4;
      line([[padding.left, y(value)], [padding.left + width, y(value)]], color('divider'), [], 1);
      ctx.fillStyle = color('muted');
      ctx.textAlign = 'right';
      ctx.fillText(number.format(value), padding.left - 8, y(value));
    }

    const labelCount = Math.min(7, Math.max(3, Math.floor(width / 78)));
    for (let tick = 0; tick < labelCount; tick++) {
      const labelIndex = Math.round(tick * (rows.length - 1) / (labelCount - 1));
      ctx.textAlign = tick === 0 ? 'left' : tick === labelCount - 1 ? 'right' : 'center';
      ctx.fillText(date.format(dateAt(rows[labelIndex].day)), x(labelIndex), size.height - 10);
    }

    if (isStock) {
      const stops = ctx.createLinearGradient(0, padding.top, 0, y(0));
      stops.addColorStop(0, color('chart-fill-top'));
      stops.addColorStop(1, color('chart-fill-bottom'));
      const points = future.map((row, i) => [x(i), y(row.stock)]);
      ctx.beginPath();
      ctx.moveTo(x(0), y(0));
      points.forEach(([pointX, pointY]) => ctx.lineTo(pointX, pointY));
      ctx.lineTo(x(future.length - 1), y(0));
      ctx.closePath();
      ctx.fillStyle = stops;
      ctx.fill();
      if (showBaseline) line(baseline.trace.map((row, i) => [x(i), y(row.stock)]), color('chart-base'), [5, 5], 1.6);
      line(points, color('accent'));
      future.forEach((row, i) => {
        if (row.short > 0) {
          ctx.beginPath();
          ctx.arc(x(i), y(0), 3.5, 0, Math.PI * 2);
          ctx.fillStyle = color('chart-risk');
          ctx.fill();
        }
      });
    } else {
      const offset = historical.length;
      ctx.beginPath();
      future.forEach((row, i) => i ? ctx.lineTo(x(offset + i), y(row.high)) : ctx.moveTo(x(offset + i), y(row.high)));
      [...future].reverse().forEach((row, i) => ctx.lineTo(x(rows.length - 1 - i), y(row.low)));
      ctx.closePath();
      ctx.fillStyle = color('chart-band');
      ctx.fill();
      line([[x(offset), padding.top], [x(offset), y(0)]], color('chart-cursor'), [4, 4], 1);
      line(historical.map((row, i) => [x(i), y(row.units)]), color('chart-actual'));
      line(future.map((row, i) => [x(offset + i), y(row.expected)]), color('accent'));
      if (showBaseline) line(demand.baseline.map((value, i) => [x(offset + i), y(value)]), color('chart-base'), [5, 5], 1.6);
    }

    if (index !== null) {
      line([[x(index), padding.top], [x(index), y(0)]], color('chart-cursor'), [4, 4], 1);
      ctx.beginPath();
      ctx.arc(x(index), y(selected.stock ?? selected.expected ?? selected.units), 4, 0, Math.PI * 2);
      ctx.fillStyle = color('accent');
      ctx.fill();
    }
  });

  function updatePointer(event) {
    const relative = (event.clientX - event.currentTarget.getBoundingClientRect().left - padding.left) / width;
    setActive(Math.max(0, Math.min(rows.length - 1, Math.round(relative * (rows.length - 1)))));
  }

  function updateKeyboard(event) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const direction = event.key === 'ArrowLeft' ? -1 : 1;
      setActive(Math.max(0, Math.min(rows.length - 1, (index ?? 0) + direction)));
    }
  }

  function describe(row) {
    if (isStock) return `${number.format(row.stock)} on hand · ${number.format(row.units)} demand · ${number.format(row.short)} missed`;
    if (row.expected === undefined) return `${number.format(row.units)} actual units`;
    return `${number.format(Math.round(row.expected))} forecast · ${Math.round(row.low)}–${Math.round(row.high)} range`;
  }

  return (
    <div className="chart">
      <canvas ref={canvas} tabIndex={0}
        aria-label={isStock ? 'Projected end-of-day inventory. Use arrow keys to inspect days.' : 'Historical and forecast daily demand. Use arrow keys to inspect days.'}
        onPointerMove={updatePointer} onPointerLeave={() => setActive(null)}
        onKeyDown={updateKeyboard} onFocus={() => setActive(0)} onBlur={() => setActive(null)} />
      {selected && <div className="chart-tooltip" role="status">
        <strong>{date.format(dateAt(selected.day))}</strong> <span>{describe(selected)}</span>
      </div>}
    </div>
  );
}
