import { clsx, type ClassValue } from "clsx";

/** Join class names. Components put overridable classes last. */
export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}
