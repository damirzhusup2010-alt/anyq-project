import { Navigation } from "../components/Navbar";
import type { Metadata } from "next";
import { Andika, PT_Sans, PT_Serif } from "next/font/google";
import "./globals.css";

const andika = Andika({
  weight: ["400", "700"],
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  variable: "--font-reading",
});
const sans = PT_Sans({
  weight: ["400", "700"],
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  variable: "--font-sans",
});
const serif = PT_Serif({
  weight: ["400", "700"],
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  variable: "--font-serif",
});
export const metadata: Metadata = {
  title: "ANYQ · Мастерская заданий",
  description: "Адаптация учебных заданий на русском и казахском языках",
};
export default function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body className={sans.variable + " " + andika.variable + " " + serif.variable}>
        <Navigation>{children}</Navigation>
      </body>
    </html>
  );
}
