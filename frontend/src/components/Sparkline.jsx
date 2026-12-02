const WIDTH = 80;
const HEIGHT = 20;

/** Tiny line of recent run durations (seconds, oldest first). */
export default function Sparkline({ values, band = "green" }) {
  if (!values?.length) return "—";

  const max = Math.max(...values);
  const min = Math.min(...values);
  const step = values.length > 1 ? WIDTH / (values.length - 1) : 0;
  const y = (v) => (max === min ? HEIGHT / 2 : HEIGHT - 2 - ((v - min) / (max - min)) * (HEIGHT - 4));
  const points = values.map((v, i) => `${(i * step).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  return (
    <svg
      className={`sparkline health-${band}`}
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`Last ${values.length} run durations: ${values.map(v => `${v}s`).join(", ")}`}
    >
      <polyline pathLength="1" points={points} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
