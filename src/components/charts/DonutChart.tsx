export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  slices: DonutSlice[];
  centerLabel: string;
  centerValue: string;
  ariaLabel: string;
}

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function DonutChart({ slices, centerLabel, centerValue, ariaLabel }: DonutChartProps) {
  const visible = slices.filter((slice) => slice.value > 0);
  const total = visible.reduce((sum, slice) => sum + slice.value, 0);
  const gap = visible.length > 6 ? 0.7 : 1.3;
  let offset = 0;

  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[200px]"
      role="img"
      aria-label={ariaLabel}
    >
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
        <circle
          cx="50"
          cy="50"
          r={RADIUS}
          fill="none"
          stroke="rgba(29, 18, 54, 0.10)"
          strokeWidth="10.5"
        />
        {visible.map((slice) => {
          const dash = total > 0 ? (slice.value / total) * CIRCUMFERENCE : 0;
          const segment = visible.length > 1 ? Math.max(0.5, dash - gap) : dash;
          const dashOffset = -offset;
          offset += dash;
          return (
            <circle
              key={slice.key}
              cx="50"
              cy="50"
              r={RADIUS}
              fill="none"
              stroke={slice.color}
              strokeWidth="10.5"
              strokeDasharray={`${segment} ${Math.max(0, CIRCUMFERENCE - segment)}`}
              strokeDashoffset={dashOffset}
              className="donut-segment"
            />
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-[10px] text-muted">{centerLabel}</span>
        <span
          className={
            centerValue.length > 10
              ? "money mt-1 max-w-[112px] text-sm leading-none font-semibold text-ink"
              : "money mt-1 max-w-[112px] text-lg leading-none font-semibold text-ink"
          }
        >
          {centerValue}
        </span>
      </div>
    </div>
  );
}
