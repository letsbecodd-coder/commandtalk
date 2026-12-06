export interface Segment {
  value: number;
  className: string;
  label: string;
}

/** 목표 대비 누적 막대. segments 합계가 max를 넘으면 100%에서 잘라요. */
export default function ProgressBar({
  segments,
  max,
}: {
  segments: Segment[];
  max: number;
}) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const pct = max > 0 ? Math.min(100, (total / max) * 100) : 0;

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className="relative h-3 w-full overflow-hidden rounded-full border border-line bg-void"
    >
      <div className="flex h-full" style={{ width: `${pct}%` }}>
        {segments.map((seg) =>
          seg.value > 0 && total > 0 ? (
            <div
              key={seg.label}
              title={seg.label}
              className={`h-full ${seg.className} transition-[width] duration-500`}
              style={{ width: `${(seg.value / total) * 100}%` }}
            />
          ) : null,
        )}
      </div>
      {/* 25% 단위 눈금 */}
      {[25, 50, 75].map((t) => (
        <span
          key={t}
          className="absolute top-0 h-full w-px bg-line-strong/70"
          style={{ left: `${t}%` }}
        />
      ))}
    </div>
  );
}
