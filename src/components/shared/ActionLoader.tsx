"use client";

export function ActionLoader({
  label,
  rows = 3,
}: {
  label: string;
  rows?: number;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="border border-[#0284C7] bg-white p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="font-mono-num text-xs font-medium text-[#0284C7]">
          {label}
        </span>
        <span className="h-2 w-16 animate-pulse bg-[#E0F2FE]" />
      </div>
      <div className="space-y-2">
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="h-3 animate-pulse bg-slate-200"
            style={{ width: `${92 - idx * 14}%` }}
          />
        ))}
      </div>
    </div>
  );
}
