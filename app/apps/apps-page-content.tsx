"use client";

import AppDirectory from "./app-directory";
import PublicHeader from "../public-header";
import { translate, useLanguage } from "../i18n";

export default function AppsPageContent() {
  const { locale } = useLanguage();
  const t = (text: string) => translate(locale, text);
  return (
    <main className="public-shell">
      <PublicHeader page="apps" />
      <AppDirectory />
      <footer className="public-footer"><span>© 2026 MAHMADALI SECURITY ULTIMATE</span><span>{t("Барномаҳои Android ва iOS")}</span></footer>
    </main>
  );
}
