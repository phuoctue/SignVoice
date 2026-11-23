const layouts = {
  browse: { grid: "lib-grid", count: 8 },
  topics: { grid: "hub-grid", count: 3 },
  collections: { grid: "hub-grid collection-grid", count: 3 },
} as const;

const slots = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];

export function ListSkeleton({ variant, label = "Đang tải…" }: { variant: keyof typeof layouts; label?: string }) {
  const { grid, count } = layouts[variant];
  return <>
    {label && <span className="sr-only" role="status">{label}</span>}
    <div className={`${grid} library-skeleton`} data-variant={variant} data-columns="3"
      data-testid={variant === "browse" ? "library-skeleton" : undefined} aria-hidden="true">
      {slots.slice(0, count).map((slot) => (
        <div className="library-skeleton-card" key={slot}>
          <span className="library-skeleton-media" />
          <span className="library-skeleton-lines" />
        </div>
      ))}
    </div>
  </>;
}
