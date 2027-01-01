import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Block } from '../types';
import { CATEGORY_META } from '../types';
import { usePlanner } from '../store';
import { clamp, fmtMinutes, fmtTime, pad2 } from '../utils';

const RANGE_START = 6 * 60;
const RANGE_END = 23 * 60;
const RANGE = RANGE_END - RANGE_START;
const SNAP = 15;

const HOURS = Array.from({ length: 18 }, (_, i) => i + 6);

function snapStart(mins: number, duration: number): number {
  const snapped = Math.round((mins - RANGE_START) / SNAP) * SNAP + RANGE_START;
  return clamp(snapped, RANGE_START, RANGE_END - duration);
}

interface DragInfo {
  id: string;
  origStart: number;
  currentStart: number;
  x: number;
  width: number;
  duration: number;
}

interface TimelineProps {
  blocks: Block[];
  nowMin: number;
}

export function Timeline({ blocks, nowMin }: TimelineProps) {
  const { update } = usePlanner();
  const trackRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragInfo = useRef<DragInfo | null>(null);
  const [drag, setDrag] = useState<{ id: string; start: number } | null>(null);

  const sorted = [...blocks].sort((a, b) => a.start - b.start);

  // Open the timeline near the current time so today feels in view.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ratio = clamp((nowMin - RANGE_START) / RANGE, 0, 1);
    el.scrollLeft = Math.max(0, ratio * el.scrollWidth - el.clientWidth * 0.32);
    // Only on first show; later drags and clock ticks must not move the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDown = (e: ReactPointerEvent<HTMLDivElement>, b: Block) => {
    const track = trackRef.current;
    if (!track) return;
    e.preventDefault();
    const rect = track.getBoundingClientRect();
    dragInfo.current = {
      id: b.id,
      origStart: b.start,
      currentStart: b.start,
      x: e.clientX,
      width: rect.width,
      duration: b.duration,
    };
    setDrag({ id: b.id, start: b.start });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragInfo.current;
    if (!d) return;
    const deltaMin = ((e.clientX - d.x) / d.width) * RANGE;
    d.currentStart = snapStart(d.origStart + deltaMin, d.duration);
    setDrag({ id: d.id, start: d.currentStart });
  };

  const handleUp = () => {
    const d = dragInfo.current;
    if (!d) return;
    const nextStart = d.currentStart;
    dragInfo.current = null;
    setDrag(null);
    if (nextStart !== d.origStart) {
      update((s) => ({
        ...s,
        blocks: s.blocks.map((b) => (b.id === d.id ? { ...b, start: nextStart } : b)),
      }));
    }
  };

  const handleCancel = () => {
    dragInfo.current = null;
    setDrag(null);
  };

  const planned = blocks.reduce((sum, b) => sum + b.duration, 0);
  const doneTotal = blocks
    .filter((b) => b.start + b.duration <= nowMin)
    .reduce((sum, b) => sum + b.duration, 0);
  const ahead = blocks.filter((b) => b.start + b.duration > nowMin).length;

  const busy = HOURS.map((h, index) => {
    const hs = h * 60;
    const he = hs + 60;
    let total = 0;
    let dominant: Block | null = null;
    let dominantOverlap = 0;
    for (const b of blocks) {
      const overlap = Math.max(0, Math.min(b.start + b.duration, he) - Math.max(b.start, hs));
      if (overlap > 0) {
        total += overlap;
        if (overlap > dominantOverlap) {
          dominantOverlap = overlap;
          dominant = b;
        }
      }
    }
    return {
      hour: h,
      minutes: Math.min(60, total),
      color: dominant ? CATEGORY_META[(dominant as Block).cat].color : null,
      isNow: nowMin >= hs && nowMin < he && index >= 0,
    };
  });

  const nowLeft = clamp(((nowMin - RANGE_START) / RANGE) * 100, 0, 100);
  const showNow = nowMin >= RANGE_START && nowMin <= RANGE_END;

  return (
    <section className="card timeline-card">
      <header className="card-head">
        <div className="card-head-left">
          <span className="icon-badge">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <rect x="3.5" y="5" width="17" height="15" rx="3" />
              <path d="M3.5 10h17M8 3v4M16 3v4" />
            </svg>
          </span>
          <div>
            <p className="eyebrow">Your day</p>
            <h2 className="card-title">The rhythm of today</h2>
            <p className="card-sub">
              {blocks.length} blocks · {fmtMinutes(planned)} planned · {ahead} still ahead
            </p>
          </div>
        </div>
        <span className="soft-pill">
          <span className="grip" aria-hidden="true">⋮⋮</span> Drag to move · scroll sideways
        </span>
      </header>

      <div className="tl-scroll" ref={scrollRef}>
        <div className="tl-inner">
          <div className="tl-ruler" aria-hidden="true">
            {HOURS.map((h) => (
              <span key={h} style={{ left: `${((h * 60 - RANGE_START) / RANGE) * 100}%` }}>
                {pad2(h)}:00
              </span>
            ))}
          </div>

          <div className="tl-track" ref={trackRef}>
            {HOURS.map((h) => (
              <span
                key={h}
                className="tl-grid-line"
                style={{ left: `${((h * 60 - RANGE_START) / RANGE) * 100}%` }}
                aria-hidden="true"
              />
            ))}

            {showNow && (
              <span className="tl-now" style={{ left: `${nowLeft}%` }} aria-hidden="true">
                <i />
              </span>
            )}

            {sorted.map((b) => {
              const start = drag && drag.id === b.id ? drag.start : b.start;
              const left = ((start - RANGE_START) / RANGE) * 100;
              const width = (b.duration / RANGE) * 100;
              const meta = CATEGORY_META[b.cat];
              const tiny = width < 5;
              const dragging = drag?.id === b.id;
              return (
                <div
                  key={b.id}
                  className={`tl-block ${dragging ? 'dragging' : ''} ${tiny ? 'tiny' : ''}`}
                  style={{ left: `${left}%`, width: `${width}%`, background: meta.color }}
                  onPointerDown={(e) => handleDown(e, b)}
                  onPointerMove={handleMove}
                  onPointerUp={handleUp}
                  onPointerCancel={handleCancel}
                  role="button"
                  tabIndex={0}
                  aria-label={`${b.title}, ${fmtTime(start)} to ${fmtTime(start + b.duration)}. Drag to move.`}
                  title={`${b.title} · ${fmtTime(start)}–${fmtTime(start + b.duration)}`}
                >
                  <span className="tl-block-title">{b.title}</span>
                  {!tiny && (
                    <span className="tl-block-time">
                      {fmtTime(start)}–{fmtTime(start + b.duration)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="busy">
        <div className="busy-head">
          <span>Busy hours</span>
          <span className="busy-hint">Bar colour matches the block</span>
        </div>
        <div className="busy-bars" aria-hidden="true">
          {busy.map((b) => (
            <span
              key={b.hour}
              className={`busy-bar ${b.minutes > 0 ? 'on' : ''} ${b.isNow ? 'now' : ''}`}
              style={
                b.minutes > 0
                  ? {
                      height: `${Math.max(14, (b.minutes / 60) * 100)}%`,
                      background: b.color
                        ? `linear-gradient(180deg, color-mix(in srgb, ${b.color} 72%, #fff), ${b.color})`
                        : undefined,
                    }
                  : undefined
              }
            />
          ))}
        </div>
        <div className="busy-labels" aria-hidden="true">
          {HOURS.map((h, i) => (
            <span key={h}>{i % 3 === 0 ? pad2(h) : ''}</span>
          ))}
        </div>
      </div>

      <dl className="tl-stats">
        <div>
          <dt>Planned</dt>
          <dd>{fmtMinutes(planned)}</dd>
        </div>
        <div>
          <dt>Open time</dt>
          <dd>{fmtMinutes(Math.max(0, RANGE - planned))}</dd>
        </div>
        <div>
          <dt>Done so far</dt>
          <dd>{fmtMinutes(doneTotal)}</dd>
        </div>
        <div>
          <dt>Still ahead</dt>
          <dd>{ahead} blocks</dd>
        </div>
      </dl>
    </section>
  );
}
