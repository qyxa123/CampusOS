import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Campus Compass — Your campus, in focus",
  description: "A student-built campus information prototype. Find your balance between learning and life."
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
