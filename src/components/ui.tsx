import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "danger" | "quiet";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-turf text-turf-ink hover:bg-turf-hover disabled:bg-turf/40",
  secondary: "bg-pitch-700 text-chalk border border-line hover:border-turf disabled:opacity-50",
  danger: "bg-transparent text-card border border-card/50 hover:bg-card hover:text-turf-ink disabled:opacity-50",
  quiet: "text-turf underline-offset-4 hover:underline disabled:opacity-50",
};

export function Button({
  variant = "primary",
  small = false,
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean }) {
  const size = variant === "quiet" ? "" : small ? "px-3 py-1.5 text-sm rounded-lg" : "px-4 py-2.5 rounded-xl";
  return (
    <button
      type={type}
      className={`font-bold transition-colors disabled:cursor-not-allowed ${size} ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

export function Field({
  label,
  id,
  hint,
  className = "",
  ...input
}: InputHTMLAttributes<HTMLInputElement> & { label: string; id: string; hint?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-bold">
        {label}
      </label>
      <input
        id={id}
        name={input.name ?? id}
        className="w-full rounded-xl border border-line-strong bg-pitch-800 px-3 py-2.5 text-chalk placeholder:text-chalk/40 focus:border-turf focus:outline-none"
        {...input}
      />
      {hint && <p className="mt-1 text-xs text-chalk-2">{hint}</p>}
    </div>
  );
}

export function Notice({ tone, children }: { tone: "error" | "success" | "info"; children: ReactNode }) {
  const styles = {
    error: "border-card/50 bg-card/10 text-card",
    success: "border-turf/40 bg-turf/10 text-turf",
    info: "border-line bg-glass text-chalk",
  }[tone];
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-3 py-2 text-sm ${styles}`}>
      {children}
    </p>
  );
}
