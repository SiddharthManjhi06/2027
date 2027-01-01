import type { ReactNode } from 'react';
import { clamp } from '../utils';

interface RingProps {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  className?: string;
  children?: ReactNode;
}

export function Ring({
  value,
  size = 64,
  stroke = 7,
  color = 'var(--accent)',
  track = 'var(--line)',
  className = '',
  children,
}: RingProps) {
  const v = clamp(value, 0, 100);
  return (
    <div className={`ring ${className}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
        <circle cx="50" cy="50" r="44" fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx="50"
          cy="50"
          r="44"
          fill="none"
          pathLength={100}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${Math.max(v, 0.01)} ${100 - Math.max(v, 0.01)}`}
          transform="rotate(-90 50 50)"
          style={{ transition: 'stroke-dasharray 0.5s cubic-bezier(0.2, 0.7, 0.2, 1)' }}
        />
      </svg>
      {children ? <div className="ring-center">{children}</div> : null}
    </div>
  );
}
