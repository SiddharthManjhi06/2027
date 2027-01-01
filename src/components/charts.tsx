import { useId, useMemo, useState, type CSSProperties } from 'react';

/* ------------------------------------------------------------------ */
/* Version 4 charts: real data only, responsive SVG, hover details.    */
/* ------------------------------------------------------------------ */

export interface ChartPoint {
  label: string;
  value: number;
  detail?: string;
}

interface AreaChartProps {
  points: ChartPoint[];
  height?: number;
  color?: string; // any CSS colour; gradients derive from it
  unit?: string;
  ariaLabel: string;
  compare?: number[]; // optional dashed line of the same length (for example a target)
  compareLabel?: string;
}

function smoothPath(coords: { x: number; y: number }[]): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  let d = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export function AreaChart({ points, height = 200, color = 'var(--accent)', unit = '', ariaLabel, compare, compareLabel }: AreaChartProps) {
  const id = useId().replace(/:/g, '');
  const [active, setActive] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const padL = 34;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const max = Math.max(1, ...points.map((p) => p.value), ...(compare ?? [0]));
  const step = points.length > 1 ? innerW / (points.length - 1) : 0;
  const coords = points.map((p, i) => ({
    x: padL + (points.length === 1 ? innerW / 2 : i * step),
    y: padT + innerH - (p.value / max) * innerH,
  }));
  const line = smoothPath(coords);
  const area = coords.length > 0 ? `${line} L ${coords[coords.length - 1].x} ${padT + innerH} L ${coords[0].x} ${padT + innerH} Z` : '';
  const ticks = [0, 0.5, 1].map((t) => ({ y: padT + innerH - t * innerH, value: Math.round(max * t) }));
  const activePoint = active != null ? points[active] : null;
  const activeCoord = active != null ? coords[active] : null;
  const compareCoords = compare && compare.length === points.length ? compare.map((v, i) => ({ x: padL + (points.length === 1 ? innerW / 2 : i * step), y: padT + innerH - (v / max) * innerH })) : null;

  return (
    <div className="v4-chart" style={{ '--chart-color': color } as CSSProperties}>
      <svg viewBox={`0 0 ${W} ${H}`} className="v4-chart-svg" role="img" aria-label={ariaLabel} preserveAspectRatio="none" onMouseLeave={() => setActive(null)}>
        <defs>
          <linearGradient id={`grad-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.42" />
            <stop offset="55%" stopColor={color} stopOpacity="0.14" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`stroke-${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--v4-cyan, #3dd6d0)" />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
          <filter id={`glow-${id}`} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={t.y} y2={t.y} stroke="var(--line)" strokeDasharray="2 5" strokeWidth="1" />
            <text x={padL - 8} y={t.y + 4} textAnchor="end" className="v4-chart-tick">
              {t.value}
            </text>
          </g>
        ))}

        {area && <path d={area} fill={`url(#grad-${id})`} className="v4-chart-area" />}
        {compareCoords && <path d={smoothPath(compareCoords)} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="4 5" opacity="0.7" />}
        {line && <path d={line} fill="none" stroke={`url(#stroke-${id})`} strokeWidth="2.6" strokeLinecap="round" className="v4-chart-line" pathLength={1} />}

        {coords.map((c, i) => (
          <g key={i}>
            {points.length <= 40 && <circle cx={c.x} cy={c.y} r={points[i].value > 0 ? 2.6 : 1.4} fill={points[i].value > 0 ? color : 'var(--line-strong)'} className="v4-chart-dot" />}
            <rect
              x={c.x - Math.max(6, step / 2)}
              y={padT}
              width={Math.max(12, step)}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              tabIndex={0}
              aria-label={`${points[i].label}: ${points[i].value}${unit ? ` ${unit}` : ''}`}
            />
          </g>
        ))}

        {activeCoord && (
          <g className="v4-chart-active">
            <line x1={activeCoord.x} x2={activeCoord.x} y1={padT} y2={padT + innerH} stroke={color} strokeOpacity="0.5" strokeWidth="1" />
            <circle cx={activeCoord.x} cy={activeCoord.y} r="5.5" fill={color} filter={`url(#glow-${id})`} />
            <circle cx={activeCoord.x} cy={activeCoord.y} r="2.4" fill="var(--surface)" />
          </g>
        )}

        {points.map((p, i) => {
          const showLabel = points.length <= 8 || i === 0 || i === points.length - 1 || i % Math.ceil(points.length / 6) === 0;
          if (!showLabel) return null;
          return (
            <text key={i} x={coords[i].x} y={H - 8} textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'} className="v4-chart-tick">
              {p.label}
            </text>
          );
        })}
        {compareLabel && compareCoords && (
          <text x={W - padR} y={padT + 4} textAnchor="end" className="v4-chart-tick">
            - - {compareLabel}
          </text>
        )}
      </svg>
      {activePoint && activeCoord && (
        <div
          className="v4-chart-tip"
          style={{ left: `${(activeCoord.x / W) * 100}%`, top: `${Math.max(0, (activeCoord.y / H) * 100 - 4)}%` }}
          role="status"
        >
          <strong>
            {activePoint.value}
            {unit ? ` ${unit}` : ''}
          </strong>
          <span>{activePoint.detail ?? activePoint.label}</span>
        </div>
      )}
    </div>
  );
}

export interface RadarAxis {
  label: string;
  value: number; // 0..10
  target?: number; // 0..10
  color?: string;
  detail?: string;
}

/** Life-balance wheel. Values are 0..10. Hover or focus an axis to read the exact numbers. */
export function RadarChart({ axes, max = 10, ariaLabel }: { axes: RadarAxis[]; max?: number; ariaLabel: string }) {
  const id = useId().replace(/:/g, '');
  const [active, setActive] = useState<number | null>(null);
  const size = 320;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 112;
  const n = Math.max(3, axes.length);
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const point = (i: number, value: number) => {
    const r = (Math.max(0, Math.min(max, value)) / max) * radius;
    return { x: cx + Math.cos(angle(i)) * r, y: cy + Math.sin(angle(i)) * r };
  };
  const poly = (values: number[]) => values.map((v, i) => point(i, v)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const rings = useMemo(() => [0.25, 0.5, 0.75, 1].map((f) => f * max), [max]);

  return (
    <div className="v4-radar">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={ariaLabel} className="v4-radar-svg">
        <defs>
          <linearGradient id={`radar-fill-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--v4-cyan, #3dd6d0)" stopOpacity="0.42" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.34" />
          </linearGradient>
          <radialGradient id={`radar-glow-${id}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.25" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx={cx} cy={cy} r={radius + 12} fill={`url(#radar-glow-${id})`} />
        {rings.map((r, i) => (
          <polygon
            key={i}
            points={axes.map((_, j) => point(j, r)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke="var(--line)"
            strokeWidth="1"
          />
        ))}
        {axes.map((a, i) => {
          const outer = point(i, max);
          const label = { x: cx + Math.cos(angle(i)) * (radius + 28), y: cy + Math.sin(angle(i)) * (radius + 28) };
          const anchor = Math.abs(Math.cos(angle(i))) < 0.25 ? 'middle' : Math.cos(angle(i)) > 0 ? 'start' : 'end';
          return (
            <g key={i}>
              <line x1={cx} y1={cy} x2={outer.x} y2={outer.y} stroke="var(--line)" strokeWidth="1" />
              <text x={label.x} y={label.y + 4} textAnchor={anchor} className={`v4-radar-label ${active === i ? 'on' : ''}`}>
                {a.label}
              </text>
              <circle
                cx={outer.x}
                cy={outer.y}
                r="10"
                fill="transparent"
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                tabIndex={0}
                aria-label={`${a.label}: ${a.value} of ${max}${a.target != null ? `, target ${a.target}` : ''}`}
              />
            </g>
          );
        })}
        {axes.some((a) => a.target != null) && (
          <polygon
            points={poly(axes.map((a) => a.target ?? a.value))}
            fill="none"
            stroke="var(--v4-violet, #8b7cf6)"
            strokeWidth="1.6"
            strokeDasharray="5 4"
            className="v4-radar-target"
          />
        )}
        <polygon points={poly(axes.map((a) => a.value))} fill={`url(#radar-fill-${id})`} stroke="var(--accent)" strokeWidth="2.2" className="v4-radar-shape" />
        {axes.map((a, i) => {
          const p = point(i, a.value);
          return (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r={active === i ? 6 : 4}
              fill={a.color ?? 'var(--accent)'}
              stroke="var(--surface)"
              strokeWidth="2"
              className="v4-radar-dot"
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
            />
          );
        })}
      </svg>
      <div className="v4-radar-read" role="status" aria-live="polite">
        {active != null && axes[active] ? (
          <>
            <strong>{axes[active].label}</strong>
            <span>
              Now {axes[active].value} / {max}
              {axes[active].target != null ? ` · Target ${axes[active].target}` : ''}
            </span>
            {axes[active].detail && <span>{axes[active].detail}</span>}
          </>
        ) : (
          <span>Hover or focus a point to read the numbers. Dashed line = your targets.</span>
        )}
      </div>
    </div>
  );
}

/** Dimensional progress bar with a soft 3D highlight. Value is 0..100. */
export function Bar3D({ value, color = 'var(--accent)', label }: { value: number; color?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="v4-bar3d" role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label} style={{ '--bar-color': color } as CSSProperties}>
      <i style={{ width: `${v}%` }} />
    </div>
  );
}
