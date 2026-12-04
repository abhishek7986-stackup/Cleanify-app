import type { Metadata, Viewport } from "next";
import { BookServiceWorker } from "./_ui/BookServiceWorker";

export const metadata: Metadata = {
  title: { default: "Book home cleaning in Hyderabad", template: "%s · Cleanify" },
  description:
    "Book water tank, sofa, carpet, kitchen, bathroom, solar panel, interlock, fan and light cleaning in Hyderabad. Pick a slot, pay online or after the job.",
  manifest: "/book/manifest.webmanifest",
  applicationName: "Cleanify",
  appleWebApp: { capable: true, title: "Cleanify", statusBarStyle: "black-translucent" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#0b3532",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

export default function BookLayout({ children }: LayoutProps<"/book">) {
  return (
    <>
      {children}
      <BookServiceWorker />
    </>
  );
}
