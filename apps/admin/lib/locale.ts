import { cookies } from "next/headers";
import type { Locale } from "@fixnear/core";
import { LOCALE_COOKIE } from "@fixnear/ui/i18n";

export async function getLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return value === "km" ? "km" : "en";
}
