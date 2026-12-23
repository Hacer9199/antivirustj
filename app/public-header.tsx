"use client";

import Link from "next/link";
import { useState } from "react";
import { LanguageSwitcher, translate, useLanguage } from "./i18n";

type PublicPage = "home" | "apps" | "videos";

const navigationByPage = {
  home: [
    { href: "/apps", label: "Барномаҳо" },
    { href: "#library", label: "Феҳрист" },
    { href: "#pricing", label: "Нархнома" },
    { href: "/videos", label: "Видеоҳо" },
    { href: "#posts", label: "Постҳо" },
    { href: "#social-media", label: "Шабакаҳои иҷтимоӣ" },
    { href: "#safety", label: "Амният" },
    { href: "/admin", label: "Панели админ", admin: true },
  ],
  apps: [
    { href: "/", label: "Саҳифаи асосӣ" },
    { href: "/videos", label: "Видеоҳо" },
    { href: "/admin", label: "Панели админ", admin: true },
  ],
  videos: [
    { href: "/", label: "Саҳифаи асосӣ" },
    { href: "/#library", label: "Феҳрист" },
    { href: "/admin", label: "Панели админ", admin: true },
  ],
} satisfies Record<PublicPage, { href: string; label: string; admin?: boolean }[]>;

export default function PublicHeader({ page }: { page: PublicPage }) {
  const { locale } = useLanguage();
  const t = (text: string) => translate(locale, text);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="public-topbar">
      <Link className="public-brand" href="/" aria-label={`MAHMADALI SECURITY ULTIMATE — ${t("Саҳифаи асосӣ")}`}>
        <span className="public-brand-mark" aria-hidden="true" />
        <span>MAHMADALI <span>SECURITY ULTIMATE</span></span>
      </Link>
      <button
        className="public-menu-toggle"
        type="button"
        aria-label={t(menuOpen ? "Пӯшидани меню" : "Кушодани меню")}
        aria-expanded={menuOpen}
        aria-controls="public-site-navigation"
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span />
        <span />
        <span />
      </button>
      <nav className={`public-nav${menuOpen ? " is-open" : ""}`} id="public-site-navigation" aria-label={t("Навигатсия")}>
        {navigationByPage[page].map(({ href, label, admin }) => (
          <Link
            className={admin ? "public-admin-link" : undefined}
            href={href}
            key={href}
            onClick={() => setMenuOpen(false)}
          >
            {t(label)}{admin && <span aria-hidden="true"> ↗</span>}
          </Link>
        ))}
        <LanguageSwitcher />
      </nav>
    </header>
  );
}
