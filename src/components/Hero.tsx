import type { CSSProperties } from 'react';
import type { Block } from '../types';
import { CATEGORY_META } from '../types';
import { fmtMinutes, fmtTime, partOfDayGreeting, yearStatus } from '../utils';

const STARS: [number, number, number, number][] = [
  [70, 52, 1.1, 0.7],
  [150, 88, 0.8, 0.5],
  [236, 40, 1.2, 0.7],
  [312, 96, 0.9, 0.45],
  [392, 60, 1, 0.6],
  [470, 34, 1.3, 0.75],
  [540, 98, 0.8, 0.4],
  [600, 52, 1.1, 0.65],
  [668, 84, 0.8, 0.5],
  [724, 42, 1.1, 0.6],
  [930, 50, 1, 0.6],
  [1004, 84, 1.3, 0.7],
  [1072, 40, 0.8, 0.5],
  [1136, 92, 1.1, 0.6],
  [1180, 56, 0.8, 0.45],
  [880, 40, 0.7, 0.5],
  [200, 132, 0.7, 0.4],
  [760, 130, 0.7, 0.35],
  [990, 132, 0.8, 0.4],
  [420, 142, 0.7, 0.3],
];

function Landscape() {
  return (
    <svg className="hero-art" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="nl-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0e2133" />
          <stop offset="42%" stopColor="#1d3a55" />
          <stop offset="72%" stopColor="#4c566f" />
          <stop offset="100%" stopColor="#a9695f" />
        </linearGradient>
        <radialGradient id="nl-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f6c88e" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#e59b74" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#e59b74" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="nl-sun" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fbe3b6" />
          <stop offset="100%" stopColor="#eda36f" />
        </linearGradient>
        <linearGradient id="nl-hill-a" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#32526a" />
          <stop offset="100%" stopColor="#243c50" />
        </linearGradient>
        <linearGradient id="nl-hill-b" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#264358" />
          <stop offset="100%" stopColor="#1a3142" />
        </linearGradient>
        <linearGradient id="nl-hill-c" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1b3345" />
          <stop offset="100%" stopColor="#122636" />
        </linearGradient>
      </defs>

      <rect width="1200" height="420" fill="url(#nl-sky)" />
      {STARS.map(([x, y, r, o], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill="#f8ead4" opacity={o} />
      ))}

      <circle cx="880" cy="196" r="160" fill="url(#nl-glow)" />
      <circle cx="880" cy="196" r="54" fill="url(#nl-sun)" />

      <path
        fill="url(#nl-hill-a)"
        d="M0 302 C 150 258 300 292 450 300 C 600 308 720 268 880 288 C 1020 306 1110 282 1200 300 L1200 420 L0 420Z"
      />
      <path
        fill="url(#nl-hill-b)"
        d="M0 342 C 140 312 290 352 470 344 C 650 336 770 306 930 332 C 1040 350 1120 332 1200 342 L1200 420 L0 420Z"
      />
      <path
        fill="url(#nl-hill-c)"
        d="M0 384 C 180 362 330 390 530 386 C 730 382 890 358 1050 378 C 1120 388 1160 382 1200 384 L1200 420 L0 420Z"
      />
    </svg>
  );
}

function polar(angleRad: number, radius: number): [number, number] {
  return [120 + Math.cos(angleRad) * radius, 120 + Math.sin(angleRad) * radius];
}

function DayDial({ blocks, nowMin }: { blocks: Block[]; nowMin: number }) {
  const sorted = [...blocks].sort((a, b) => a.start - b.start);
  const active = sorted.find((b) => nowMin >= b.start && nowMin < b.start + b.duration);
  const next = sorted.find((b) => b.start > nowMin && b.id !== active?.id && b.start >= nowMin);

  let eyebrow = 'Today';
  let title = 'A quiet evening';
  let big = 'Rest';
  let small = 'Nothing else is planned.';

  if (active) {
    const end = active.start + active.duration;
    eyebrow = 'Happening now';
    title = active.title;
    big = fmtMinutes(end - nowMin);
    small = `until ${fmtTime(end)}`;
  } else if (next) {
    eyebrow = 'Next up';
    title = next.title;
    big = fmtMinutes(next.start - nowMin);
    small = `starts ${fmtTime(next.start)}`;
  }

  const nowAngle = (nowMin / 1440) * Math.PI * 2 - Math.PI / 2;
  const [nowX, nowY] = polar(nowAngle, 92);

  return (
    <div className="dial" aria-label="Day dial">
      <svg viewBox="0 0 240 240" aria-hidden="true">
        <circle cx="120" cy="120" r="104" fill="rgba(13,30,44,0.35)" />
        <circle cx="120" cy="120" r="92" fill="none" stroke="rgba(247,241,228,0.16)" strokeWidth="11" />

        {sorted.map((b) => {
          const len = Math.max((b.duration / 1440) * 360 - 2.4, 2);
          const startDeg = (b.start / 1440) * 360;
          return (
            <circle
              key={b.id}
              cx="120"
              cy="120"
              r="92"
              fill="none"
              pathLength={360}
              stroke={CATEGORY_META[b.cat].color}
              strokeWidth={11}
              strokeLinecap="round"
              strokeDasharray={`${len} ${360 - len}`}
              strokeDashoffset={-startDeg}
              transform="rotate(-90 120 120)"
            />
          );
        })}

        {Array.from({ length: 24 }, (_, h) => {
          const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
          const major = h % 6 === 0;
          const [x1, y1] = polar(a, major ? 100 : 102);
          const [x2, y2] = polar(a, 106);
          return (
            <line
              key={h}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={major ? 'rgba(247,241,228,0.55)' : 'rgba(247,241,228,0.22)'}
              strokeWidth={major ? 1.4 : 1}
              strokeLinecap="round"
            />
          );
        })}

        {[0, 6, 12, 18].map((h) => {
          const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
          const [x, y] = polar(a, 113);
          return (
            <text
              key={h}
              x={x}
              y={y}
              fill="rgba(247,241,228,0.6)"
              fontSize="8"
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily="Manrope, sans-serif"
              fontWeight={600}
            >
              {String(h).padStart(2, '0')}
            </text>
          );
        })}

        <circle cx={nowX} cy={nowY} r="11" fill="rgba(243,198,144,0.22)" />
        <circle cx={nowX} cy={nowY} r="6.2" fill="#f7f1e4" stroke="#132433" strokeWidth="2.4" />
      </svg>

      <div className="dial-center">
        <span className="dial-eyebrow">{eyebrow}</span>
        <span className="dial-title">{title}</span>
        <span className="dial-big">{big}</span>
        <span className="dial-small">{small}</span>
      </div>
    </div>
  );
}

interface HeroProps {
  now: Date;
  blocks: Block[];
  tasksDone: number;
  tasksTotal: number;
}

export function Hero({ now, blocks, tasksDone, tasksTotal }: HeroProps) {
  const [first, second] = partOfDayGreeting(now.getHours());
  const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const planned = blocks.reduce((sum, b) => sum + b.duration, 0);
  const dateLabel = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const style = { '--now': nowMin } as CSSProperties;

  return (
    <section className="hero" style={style} aria-label="Today at a glance">
      <Landscape />
      <div className="hero-inner">
        <div className="hero-copy">
          <p className="hero-eyebrow">
            <span className="live-dot" aria-hidden="true" />
            Live · {dateLabel}
          </p>
          <h1>
            {first} <em>{second}</em>
          </h1>
          <p className="hero-sub">
            A calm view of what matters today. One block at a time, one small step at a time.
          </p>
          <div className="hero-chips">
            <span className="chip-glass">{blocks.length} blocks</span>
            <span className="chip-glass">{fmtMinutes(planned)} planned</span>
            <span className="chip-glass">
              {tasksDone} of {tasksTotal} tasks done
            </span>
            <span className="chip-glass">{yearStatus(now)}</span>
          </div>
        </div>
        <DayDial blocks={blocks} nowMin={nowMin} />
      </div>
    </section>
  );
}
