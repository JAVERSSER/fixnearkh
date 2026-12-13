import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "../lib/cn";
import { disabledClasses } from "./button";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Required: icon-only buttons need an accessible name. */
  label: string;
  icon: ReactNode;
  variant?: "ghost" | "outline" | "solid" | "floating";
  size?: "sm" | "md" | "lg";
  ref?: Ref<HTMLButtonElement>;
};

const variants = {
  ghost: "text-ink-muted enabled:hover:bg-sunken enabled:hover:text-ink",
  outline: "border border-line bg-surface text-ink enabled:hover:bg-sunken",
  solid: "bg-brand text-white enabled:hover:bg-brand-hover",
  floating: "border border-line bg-surface text-ink shadow-float enabled:hover:bg-sunken",
};
const sizes = { sm: "size-8 rounded-md [&_svg]:size-4", md: "size-10 rounded-[10px] [&_svg]:size-[18px]", lg: "size-12 rounded-xl [&_svg]:size-5" };

export function IconButton({ label, icon, variant = "ghost", size = "md", className, type = "button", ...rest }: Props) {
  return (
    <button type={type} aria-label={label} title={label} className={cn("inline-flex shrink-0 items-center justify-center transition-[background-color,color,opacity,transform] enabled:active:scale-95", disabledClasses, variants[variant], sizes[size], className)} {...rest}>
      {icon}
    </button>
  );
}
