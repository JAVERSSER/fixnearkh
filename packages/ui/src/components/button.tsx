import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../lib/cn";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "mint";
export type ButtonSize = "sm" | "md" | "lg";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-brand text-white shadow-xs enabled:hover:bg-brand-hover",
  secondary: "bg-brand-deep text-white shadow-xs enabled:hover:bg-brand-deep/90",
  outline: "border border-line-strong bg-surface text-ink enabled:hover:bg-sunken",
  ghost: "text-ink-muted enabled:hover:bg-sunken enabled:hover:text-ink",
  danger: "bg-danger text-white shadow-xs enabled:hover:bg-danger/90",
  mint: "bg-mint text-brand-deep enabled:hover:bg-mint/80",
};

const linkHover: Record<ButtonVariant, string> = {
  primary: "[&:not(button)]:hover:bg-brand-hover",
  secondary: "[&:not(button)]:hover:bg-brand-deep/90",
  outline: "[&:not(button)]:hover:bg-sunken",
  ghost: "[&:not(button)]:hover:bg-sunken [&:not(button)]:hover:text-ink",
  danger: "[&:not(button)]:hover:bg-danger/90",
  mint: "[&:not(button)]:hover:bg-mint/80",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 rounded-md px-3 text-xs",
  md: "h-10 gap-2 rounded-[10px] px-4 text-sm",
  lg: "h-12 gap-2 rounded-xl px-5 text-[15px]",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
  ref?: Ref<HTMLButtonElement>;
};

/**
 * Shared disabled look for every button-like control: dimmed, flat, no hover,
 * no press animation and a "not-allowed" cursor. Works on <button disabled>
 * and on links/elements marked aria-disabled="true".
 */
export const disabledClasses =
  "disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:active:scale-100 aria-disabled:pointer-events-none aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:shadow-none";

/**
 * Class string for links styled as buttons (e.g. next/link).
 * Pass `disabled` to dim it; also set `aria-disabled` and drop the href/onClick on the element.
 */
export function buttonClasses({ variant = "primary", size = "md", fullWidth, disabled }: Pick<ButtonProps, "variant" | "size" | "fullWidth" | "disabled"> = {}) {
  return cn(
    "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-[background-color,color,box-shadow,transform,opacity] enabled:active:scale-[0.98] [&:not(button)]:active:scale-[0.98]",
    disabledClasses,
    // Links have no :enabled state, so give them the hover directly.
    linkHover[variant],
    variants[variant],
    sizes[size],
    fullWidth && "w-full",
    disabled && "pointer-events-none cursor-not-allowed opacity-50 shadow-none",
  );
}

export function Button({ variant, size, loading, leftIcon, rightIcon, fullWidth, className, children, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={cn(buttonClasses({ variant, size, fullWidth }), loading && "disabled:cursor-wait", className)} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </button>
  );
}
