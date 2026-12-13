"use client";

import {
  Children,
  isValidElement,
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../lib/cn";

type FieldShellProps = { label?: string; hint?: string; error?: string; id: string; required?: boolean; children: ReactNode; className?: string };

function FieldShell({ label, hint, error, id, required, children, className }: FieldShellProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <label htmlFor={id} className="text-[13px] font-medium text-ink">
          {label}
          {required && <span className="ml-0.5 text-danger" aria-hidden>*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-ink-subtle">{hint}</p>
      ) : null}
    </div>
  );
}

const control =
  "w-full rounded-[10px] border bg-surface text-sm text-ink placeholder:text-ink-subtle transition-[border-color,box-shadow] focus:outline-none focus:ring-3 focus:ring-mint/70 disabled:bg-sunken disabled:text-ink-subtle";
const stateCls = (error?: string) => (error ? "border-danger focus:border-danger" : "border-line-strong focus:border-brand");
const describedBy = (id: string, error?: string, hint?: string) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

type Common = { label?: string; hint?: string; error?: string; wrapperClassName?: string };

export function Input({ label, hint, error, wrapperClassName, className, id: idProp, leftIcon, ref, ...rest }: InputHTMLAttributes<HTMLInputElement> & Common & { leftIcon?: ReactNode; ref?: Ref<HTMLInputElement> }) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <FieldShell label={label} hint={hint} error={error} id={id} required={rest.required} className={wrapperClassName}>
      <div className="relative">
        {leftIcon && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-subtle [&_svg]:size-4">{leftIcon}</span>}
        <input ref={ref} id={id} aria-invalid={!!error || undefined} aria-describedby={describedBy(id, error, hint)} className={cn(control, stateCls(error), "h-10 px-3", leftIcon && "pl-9", className)} {...rest} />
      </div>
    </FieldShell>
  );
}

type SelectOption = { value: string; label: ReactNode; disabled?: boolean };

/** Reads `<option>` children (incl. fragments / arrays) into plain data. */
function readOptions(children: ReactNode): SelectOption[] {
  const out: SelectOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const props = child.props as { value?: string | number; children?: ReactNode; disabled?: boolean };
    if (child.type === "option") out.push({ value: String(props.value ?? ""), label: props.children, disabled: props.disabled });
    else if (props.children) out.push(...readOptions(props.children));
  });
  return out;
}

type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "size" | "value" | "defaultValue"> &
  Common & {
    value?: string | number;
    defaultValue?: string | number;
    placeholder?: string;
    /** `sm` = compact 32px trigger (toolbars), `md` = 40px form field. */
    size?: "sm" | "md";
    ref?: Ref<HTMLButtonElement>;
  };

/**
 * Custom dropdown with the same API as a native `<select>`:
 * pass `<option>` children, read `e.target.value` in `onChange`.
 */
export function Select({ label, hint, error, wrapperClassName, className, id: idProp, children, ref, value, defaultValue, onChange, disabled, required, name, placeholder, size = "md", "aria-label": ariaLabel }: SelectProps) {
  const auto = useId();
  const id = idProp ?? auto;
  const listId = `${id}-list`;
  const options = useMemo(() => readOptions(children), [children]);

  const [inner, setInner] = useState(String(defaultValue ?? ""));
  const current = value !== undefined ? String(value) : inner;
  const selected = options.find((o) => o.value === current);

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const typed = useRef({ text: "", at: 0 });
  /** Only keyboard moves scroll the list; hover must not, or the list jumps under the pointer. */
  const scrollToActive = useRef(false);

  const setTriggerRef = (el: HTMLButtonElement | null) => {
    triggerRef.current = el;
    if (typeof ref === "function") ref(el);
    else if (ref) (ref as { current: HTMLButtonElement | null }).current = el;
  };

  const place = useCallback(() => {
    const r = triggerRef.current?.getBoundingClientRect();
    if (!r) return;
    const gap = 6;
    const below = window.innerHeight - r.bottom - gap - 8;
    const above = r.top - gap - 8;
    const up = below < 200 && above > below;
    setPos({
      left: r.left,
      width: Math.max(r.width, 160),
      ...(up ? { bottom: window.innerHeight - r.top + gap } : { top: r.bottom + gap }),
      maxHeight: Math.min(288, up ? above : below),
    });
  }, []);

  const enabledIdx = (from: number, step: 1 | -1) => {
    for (let i = from, n = 0; n < options.length; i = (i + step + options.length) % options.length, n++) {
      if (!options[i]?.disabled) return i;
    }
    return -1;
  };

  const openList = () => {
    if (disabled) return;
    place();
    const idx = options.findIndex((o) => o.value === current);
    setActive(idx >= 0 ? idx : enabledIdx(0, 1));
    scrollToActive.current = true;
    setOpen(true);
  };
  const closeList = (focus = true) => {
    setOpen(false);
    if (focus) triggerRef.current?.focus();
  };

  const choose = (opt: SelectOption) => {
    if (opt.disabled) return;
    if (value === undefined) setInner(opt.value);
    if (opt.value !== current) {
      onChange?.({ target: { value: opt.value, name }, currentTarget: { value: opt.value, name } } as unknown as ChangeEvent<HTMLSelectElement>);
    }
    closeList();
  };

  // Close on outside click, keep position on page scroll/resize (at most once a frame).
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; place(); });
    };
    const onScroll = (e: Event) => {
      // Scrolling the list itself doesn't move it.
      if (listRef.current?.contains(e.target as Node)) return;
      schedule();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !listRef.current?.contains(t)) closeList(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [open, place]);

  // Keep the highlighted option in view when it was moved by keyboard.
  useEffect(() => {
    if (!open || active < 0 || !scrollToActive.current) return;
    scrollToActive.current = false;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const hover = useCallback((i: number) => setActive(i), []);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    if (e.key !== "Enter" && e.key !== " ") scrollToActive.current = true;
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); setActive((i) => enabledIdx((i + 1) % options.length, 1)); break;
      case "ArrowUp": e.preventDefault(); setActive((i) => enabledIdx((i - 1 + options.length) % options.length, -1)); break;
      case "Home": e.preventDefault(); setActive(enabledIdx(0, 1)); break;
      case "End": e.preventDefault(); setActive(enabledIdx(options.length - 1, -1)); break;
      case "Enter":
      case " ": e.preventDefault(); if (options[active]) choose(options[active]); break;
      case "Escape": e.preventDefault(); closeList(); break;
      case "Tab": closeList(false); break;
      default:
        if (e.key.length === 1) {
          const now = Date.now();
          typed.current = { text: (now - typed.current.at > 600 ? "" : typed.current.text) + e.key.toLowerCase(), at: now };
          const hit = options.findIndex((o) => !o.disabled && typeof o.label === "string" && o.label.toLowerCase().startsWith(typed.current.text));
          if (hit >= 0) setActive(hit);
        }
    }
  };

  const sm = size === "sm";
  // Rows are memoised: give them a stable handle to the latest `choose`.
  const chooseRef = useRef(choose);
  chooseRef.current = choose;

  return (
    <FieldShell label={label} hint={hint} error={error} id={id} required={required} className={wrapperClassName}>
      <div className="relative">
        <button
          ref={setTriggerRef}
          id={id}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && active >= 0 ? `${id}-opt-${active}` : undefined}
          aria-label={ariaLabel}
          aria-invalid={!!error || undefined}
          aria-required={required || undefined}
          aria-describedby={describedBy(id, error, hint)}
          disabled={disabled}
          onClick={() => (open ? closeList(false) : openList())}
          onKeyDown={onKeyDown}
          className={cn(
            control,
            stateCls(error),
            "flex items-center gap-2 text-left enabled:cursor-pointer enabled:hover:border-brand/60 disabled:cursor-not-allowed",
            sm ? "h-8 rounded-lg pl-2.5 pr-8 text-xs font-medium" : "h-10 pl-3 pr-9",
            open && "border-brand ring-3 ring-mint/70",
            className,
          )}
        >
          <span className={cn("min-w-0 flex-1 truncate", !selected?.label && "text-ink-subtle")}>
            {selected?.label ?? placeholder ?? "Select…"}
          </span>
        </button>
        <ChevronDown
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink-subtle transition-transform duration-200",
            sm ? "right-2.5 size-3.5" : "right-3 size-4",
            open && "rotate-180 text-brand",
          )}
        />
        {name && <input type="hidden" name={name} value={current} />}
      </div>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && pos && (
              <motion.ul
                ref={listRef}
                id={listId}
                role="listbox"
                aria-labelledby={id}
                initial={{ opacity: 0, y: pos.top !== undefined ? -4 : 4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: pos.top !== undefined ? -4 : 4, scale: 0.98 }}
                transition={{ duration: 0.14, ease: "easeOut" }}
                style={{ position: "fixed", left: pos.left, top: pos.top, bottom: pos.bottom, minWidth: pos.width, maxHeight: pos.maxHeight, transformOrigin: pos.top !== undefined ? "top" : "bottom" }}
                className="z-[1000] touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-1 shadow-float"
              >
                {options.map((o, i) => (
                  <SelectRow
                    key={`${o.value}-${i}`}
                    id={`${id}-opt-${i}`}
                    index={i}
                    option={o}
                    selected={o.value === current}
                    active={i === active}
                    sm={sm}
                    onHover={hover}
                    onChooseRef={chooseRef}
                  />
                ))}
              </motion.ul>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </FieldShell>
  );
}

/** One dropdown row; memoised so hovering only re-renders the two rows that change. */
const SelectRow = memo(function SelectRow({ id, index, option: o, selected, active, sm, onHover, onChooseRef }: {
  id: string;
  index: number;
  option: SelectOption;
  selected: boolean;
  active: boolean;
  sm: boolean;
  onHover: (i: number) => void;
  onChooseRef: { current: (o: SelectOption) => void };
}) {
  return (
    <li
      id={id}
      data-index={index}
      role="option"
      aria-selected={selected}
      aria-disabled={o.disabled || undefined}
      onPointerEnter={() => !o.disabled && !active && onHover(index)}
      onClick={() => onChooseRef.current(o)}
      className={cn(
        "flex select-none items-center gap-2 rounded-lg py-2 pl-2.5 pr-2 text-ink",
        sm ? "text-xs" : "text-sm",
        o.disabled ? "cursor-default text-ink-subtle" : "cursor-pointer",
        active && !o.disabled && "bg-mint-soft",
        selected && "font-semibold text-brand",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{o.label}</span>
      <Check aria-hidden className={cn("size-4 shrink-0 text-brand", !selected && "invisible")} />
    </li>
  );
});

export function Textarea({ label, hint, error, wrapperClassName, className, id: idProp, ref, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & Common & { ref?: Ref<HTMLTextAreaElement> }) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <FieldShell label={label} hint={hint} error={error} id={id} required={rest.required} className={wrapperClassName}>
      <textarea ref={ref} id={id} rows={4} aria-invalid={!!error || undefined} aria-describedby={describedBy(id, error, hint)} className={cn(control, stateCls(error), "resize-y px-3 py-2.5", className)} {...rest} />
    </FieldShell>
  );
}
