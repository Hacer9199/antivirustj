import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "./i18n";

export const metadata: Metadata = {
  title: "MAHMADALI SECURITY ULTIMATE | Феҳристи нармафзор",
  description: "Феҳристи нармафзор ва маълумоти муфид оид ба амнияти рақамӣ аз MAHMADALI SECURITY ULTIMATE.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tg">
      <body><LanguageProvider>{children}</LanguageProvider></body>
    </html>
  );
}
