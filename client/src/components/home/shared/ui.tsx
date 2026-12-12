import type { ReactNode } from "react";

export function AppButton({
  children,
  onClick,
  variant = "secondary",
  className = "",
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "quiet" | "danger";
  className?: string;
  type?: "button" | "submit";
}) {
  const style =
    variant === "primary"
      ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700"
      : variant === "danger"
        ? "bg-rose-50 text-rose-700 hover:bg-rose-100"
        : variant === "quiet"
          ? "bg-transparent text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50";

  return (
    <button
      type={type}
      onClick={onClick}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${style} ${className}`}
    >
      {children}
    </button>
  );
}

export function PageHeading({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        {eyebrow && (
          <p className="mb-1.5 text-[10px] font-bold tracking-[0.16em] text-indigo-600 uppercase">
            {eyebrow}
          </p>
        )}
        <h2 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[28px]">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-slate-500">
            {subtitle}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}
