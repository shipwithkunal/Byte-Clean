import React from 'react';

interface HealthGaugeProps {
  score: number;
  label: string;
}

export const HealthGauge: React.FC<HealthGaugeProps> = ({ score, label }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const size = 136;
  const stroke = 9;
  const radius = (size - stroke) / 2 - 8;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = (clamped / 100) * circumference;

  const ticks = Array.from({ length: 24 }, (_, idx) => {
    const angle = (idx / 24) * 2 * Math.PI;
    const r1 = radius + 11;
    const r2 = radius + 14;
    return {
      x1: cx + r1 * Math.cos(angle),
      y1: cy + r1 * Math.sin(angle),
      x2: cx + r2 * Math.cos(angle),
      y2: cy + r2 * Math.sin(angle)
    };
  });

  const dotColor = clamped >= 85 ? '#4ade80' : clamped >= 65 ? '#fbbf24' : '#f87171';

  return (
    <div className="hero-right">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`Health score ${clamped} out of 100`}>
        <defs>
          <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#a78bfa" />
            <stop offset="100%" stopColor="#ddd6fe" />
          </linearGradient>
        </defs>

        {ticks.map((t, i) => (
          <line
            key={i}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        ))}

        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="rgba(255,255,255,0.05)"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth={stroke}
        />

        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="url(#gaugeGrad)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${progress} ${circumference}`}
          transform={`rotate(-90 ${cx} ${cy})`}
          style={{ transition: 'stroke-dasharray 0.55s ease' }}
        />

        <text
          x={cx}
          y={cy - 2}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#ffffff"
          fontSize="34"
          fontWeight="700"
        >
          {clamped}
        </text>
        <text
          x={cx}
          y={cy + 23}
          textAnchor="middle"
          fill="rgba(255,255,255,0.72)"
          fontSize="9.5"
          fontWeight="600"
          letterSpacing="1.2"
        >
          OUT OF 100
        </text>
      </svg>

      <div className="health-pill">
        <span className="dot" style={{ background: dotColor }} />
        <span>System health: {label}</span>
      </div>
    </div>
  );
};
