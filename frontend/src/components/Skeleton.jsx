// Loading placeholders in the shape of the content they stand in for, so the
// layout doesn't jump when data arrives. The pulse is decorative; screen
// readers hear the visually hidden status text instead.

export function Skeleton({ width = "100%", height = 16, className = "" }) {
  return <span className={`skeleton ${className}`} style={{ width, height }} aria-hidden="true" />;
}

function Status({ label }) {
  return <span className="visually-hidden">{label}</span>;
}

export function TableSkeleton({ label, rows = 5, cols = 4 }) {
  return (
    <div className="skeleton-table" role="status">
      <Status label={label} />
      {Array.from({ length: rows }, (_, r) => (
        <div className="skeleton-row" key={r}>
          {Array.from({ length: cols }, (_, c) => (
            <Skeleton key={c} width={c === 0 ? "38%" : `${14 + ((r + c) % 3) * 6}%`} height={14} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ChartSkeleton({ label, height = 240 }) {
  return (
    <div className="skeleton-chart" role="status" style={{ height }}>
      <Status label={label} />
      <Skeleton height="100%" />
    </div>
  );
}

export function CardsSkeleton({ label, count = 4 }) {
  return (
    <div className="summary-cards" role="status">
      <Status label={label} />
      {Array.from({ length: count }, (_, i) => (
        <div className="summary-card" key={i} aria-hidden="true">
          <Skeleton width="55%" height={12} />
          <Skeleton width="30%" height={28} className="skeleton-gap" />
        </div>
      ))}
    </div>
  );
}
