import type { Metadata, Viewport } from "next";
import { Inter, Kantumruy_Pro } from "next/font/google";
import { LocaleProvider } from "@fixnear/ui/i18n";
import { ToastProvider } from "@fixnear/ui";
import { CommsProvider } from "@fixnear/comms";
import { getLocale } from "@/lib/locale";
import { CURRENT_CUSTOMER } from "@/lib/data";
import { JobDoneAlerts } from "@/components/job-done-alerts";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const khmer = Kantumruy_Pro({ subsets: ["khmer", "latin"], variable: "--font-khmer", display: "swap" });

export const metadata: Metadata = {
  title: { default: "FixNear KH", template: "%s · FixNear KH" },
  description: "Find nearby, verified technicians in Cambodia. Find Nearby. Fix Faster.",
  applicationName: "FixNear KH",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0F3D2E",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${inter.variable} ${khmer.variable}`}>
      <body>
        <LocaleProvider initialLocale={locale}>
          <ToastProvider>
            <CommsProvider>{children}</CommsProvider>
            <JobDoneAlerts customerId={CURRENT_CUSTOMER.id} />
          </ToastProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
