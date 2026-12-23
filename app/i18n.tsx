"use client";

import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";

export type Locale = "tg" | "ru" | "en";

const translations: Record<Exclude<Locale, "tg">, Record<string, string>> = {
  ru: {
    "Забон": "Язык", "Тоҷикӣ": "Таджикский", "Русский": "Русский", "Англисӣ": "Английский",
    "Навигатсия": "Навигация", "Кушодани меню": "Открыть меню", "Пӯшидани меню": "Закрыть меню", "Барномаҳо": "Приложения", "Феҳрист": "Каталог", "Нархнома": "Тарифы", "Видеоҳо": "Видео", "Постҳо": "Публикации", "Шабакаҳои иҷтимоӣ": "Социальные сети", "Амният": "Безопасность", "Панели админ": "Панель администратора",
    "Саҳифаи асосӣ": "Главная", "Бозгашт ба феҳрист": "Вернуться в каталог",
    "ФЕҲРИСТИ МАРКАЗОНИДА": "ЦЕНТРАЛИЗОВАННЫЙ КАТАЛОГ", "Муҳофизати рақамии ": "Надёжная ", "боэътимод.": "цифровая защита.", "Нармафзори муфидро пайдо кунед ва маълумоти онро дар як ҷо бинед.": "Находите полезные программы и смотрите информацию о них в одном месте.", "Дидани феҳрист": "Открыть каталог",
    "Омори феҳрист": "Статистика каталога", "барнома дар феҳрист": "приложений в каталоге", "интихоб аз ҷониби шумо": "выбор за вами", "Бехатарӣ аз интихоби шумо оғоз мешавад": "Безопасность начинается с вашего выбора",
    "ФЕҲРИСТИ НАРМАФЗОР": "КАТАЛОГ ПРОГРАММ", "Ҳама чиз дар ": "Всё ", "як ҷо.": "в одном месте.", "Барномаҳои боршудаи админро пайдо кунед ва мустақиман зеркашӣ намоед.": "Находите приложения администратора и скачивайте их напрямую.", "Ҷустуҷӯи барнома...": "Поиск приложений...", "Ҷустуҷӯи барнома": "Поиск приложения", "Барномаҳо бор шуда истодаанд…": "Загрузка приложений…", "Ҳоло барномаи боршуда нест.": "Загруженных приложений пока нет.", "Боргирии барнома": "Скачать приложение", "Барнома ёфт нашуд. Калимаи ҷустуҷӯро дигар кунед.": "Приложение не найдено. Измените поисковый запрос.",
    "НАШРИ АДМИН": "ОПУБЛИКОВАНО АДМИНИСТРАТОРОМ", "Видеоҳои ": "Последние ", "охирин.": "видео.", "Ҳамаи видеоҳо": "Все видео", "Видеоҳои нашршуда бор шуда истодаанд…": "Загрузка опубликованных видео…", "Ҳоло видеоҳои нашршуда нестанд.": "Опубликованных видео пока нет.",
    "Хабарҳо ва ": "Новости и ", "маълумот.": "информация.", "Постҳои нашршуда аз сервер гирифта мешаванд ва барои ҳамаи меҳмонон дастрасанд.": "Опубликованные публикации загружаются с сервера и доступны всем посетителям.", "Постҳои нашршуда бор шуда истодаанд…": "Загрузка опубликованных публикаций…", "Ҳоло постҳои нашршуда нестанд.": "Опубликованных публикаций пока нет.", "Боргирии файл: ": "Скачать файл: ",
    "АМНИЯТ АЗ ЭЪТИМОД ОҒОЗ МЕШАВАД": "БЕЗОПАСНОСТЬ НАЧИНАЕТСЯ С ДОВЕРИЯ", "Маълумоти худро ": "Управляйте своими данными ", "бодиққат": "внимательно", " идора кунед.": ".", "Файлҳои EXE аз ҷониби админ бор мешаванд, аммо сайт онҳоро аз вирус санҷида ё иҷро намекунад. Пеш аз кушодан манбаи файлро санҷед.": "EXE-файлы загружает администратор, но сайт не проверяет их на вирусы и не запускает. Перед открытием проверьте источник файла.", "Феҳристи нармафзори муфид": "Каталог полезных программ",
    "Рӯйхати видеоҳоро бор кардан нашуд.": "Не удалось загрузить список видео.", "Видеоҳо бор шуда истодаанд…": "Загрузка видео…", "Ҳоло видеои нашршуда нест.": "Опубликованных видео пока нет.", "Ҷустуҷӯи видео аз рӯи ном...": "Поиск видео по названию...", "Ҷустуҷӯи видео аз рӯи ном": "Поиск видео по названию", "Видео ёфт нашуд. Номи дигарро ҷустуҷӯ кунед.": "Видео не найдено. Попробуйте другое название.", "КИТОБХОНАИ МУЛТИМЕДИА": "МУЛЬТИМЕДИЙНАЯ БИБЛИОТЕКА", "Ҳамаи ": "Все ", "видеоҳо.": "видео.", "Видеоҳои нашршуда бо тартиби навтарин аввал нишон дода мешаванд.": "Опубликованные видео отображаются от новых к старым.", "Видеоҳои нашршудаи MAHMADALI SECURITY ULTIMATE": "Опубликованные видео MAHMADALI SECURITY ULTIMATE", "Браузери шумо намоиши видеоро дастгирӣ намекунад.": "Ваш браузер не поддерживает воспроизведение видео.",
    "Феҳристи барномаҳоро бор кардан нашуд.": "Не удалось загрузить каталог приложений.", "Постҳои нашршударо хондан нашуд.": "Не удалось загрузить опубликованные публикации.", "Видеоҳои нашршударо хондан нашуд.": "Не удалось загрузить опубликованные видео.", "Сервер дастрас нест.": "Сервер недоступен.", "Файли барнома барои зеркашӣ.": "Файл приложения для скачивания.",
    "ANDROID & APPLE": "ANDROID И APPLE", "Барномаҳо ": "Приложения ", "барои дастгоҳҳои шумо.": "для ваших устройств.", "Барномаҳои ": "Мобильные ", "мобилӣ.": "приложения.", "Барномаҳои нашршуда бо версия ва андоза нишон дода мешаванд.": "У опубликованных приложений отображаются версия и размер.", "Ҷустуҷӯи барномаҳо": "Поиск приложений", "Филтр аз рӯи платформа": "Фильтр по платформе", "Ҳама": "Все", "Ҳоло барномаи нашршуда нест.": "Опубликованных приложений пока нет.", "Барнома ёфт нашуд. Филтр ё ҷустуҷӯро дигар кунед.": "Приложение не найдено. Измените фильтр или запрос.", "Дидани ": "Показать ещё ", " барномаи дигар": " приложений", "Тавсиф ҳоло илова нашудааст.": "Описание пока не добавлено.", "Версия ": "Версия ", "Скриншотҳои ": "Скриншоты ", "AAB барои Google Play · APK дастрас нест": "AAB для Google Play · APK недоступен", "Coming Soon": "Скоро", "Барномаҳои Android ва iOS": "Приложения Android и iOS",
  },
  en: {
    "Забон": "Language", "Тоҷикӣ": "Tajik", "Русский": "Russian", "Англисӣ": "English",
    "Навигатсия": "Navigation", "Кушодани меню": "Open menu", "Пӯшидани меню": "Close menu", "Барномаҳо": "Apps", "Феҳрист": "Catalog", "Нархнома": "Pricing", "Видеоҳо": "Videos", "Постҳо": "Posts", "Шабакаҳои иҷтимоӣ": "Social media", "Амният": "Security", "Панели админ": "Admin panel",
    "Саҳифаи асосӣ": "Home", "Бозгашт ба феҳрист": "Back to catalog",
    "ФЕҲРИСТИ МАРКАЗОНИДА": "CENTRALIZED DIRECTORY", "Муҳофизати рақамии ": "Reliable ", "боэътимод.": "digital protection.", "Нармафзори муфидро пайдо кунед ва маълумоти онро дар як ҷо бинед.": "Find useful software and view its information in one place.", "Дидани феҳрист": "Browse catalog",
    "Омори феҳрист": "Catalog statistics", "барнома дар феҳрист": "apps in the catalog", "интихоб аз ҷониби шумо": "your choice", "Бехатарӣ аз интихоби шумо оғоз мешавад": "Security starts with your choice",
    "ФЕҲРИСТИ НАРМАФЗОР": "SOFTWARE DIRECTORY", "Ҳама чиз дар ": "Everything in ", "як ҷо.": "one place.", "Барномаҳои боршудаи админро пайдо кунед ва мустақиман зеркашӣ намоед.": "Find administrator-uploaded software and download it directly.", "Ҷустуҷӯи барнома...": "Search apps...", "Ҷустуҷӯи барнома": "Search app", "Барномаҳо бор шуда истодаанд…": "Loading apps…", "Ҳоло барномаи боршуда нест.": "No apps have been uploaded yet.", "Боргирии барнома": "Download app", "Барнома ёфт нашуд. Калимаи ҷустуҷӯро дигар кунед.": "No app found. Try a different search term.",
    "НАШРИ АДМИН": "ADMIN PUBLICATION", "Видеоҳои ": "Latest ", "охирин.": "videos.", "Ҳамаи видеоҳо": "All videos", "Видеоҳои нашршуда бор шуда истодаанд…": "Loading published videos…", "Ҳоло видеоҳои нашршуда нестанд.": "No videos have been published yet.",
    "Хабарҳо ва ": "News and ", "маълумот.": "updates.", "Постҳои нашршуда аз сервер гирифта мешаванд ва барои ҳамаи меҳмонон дастрасанд.": "Published posts are served from the server and available to all visitors.", "Постҳои нашршуда бор шуда истодаанд…": "Loading published posts…", "Ҳоло постҳои нашршуда нестанд.": "No posts have been published yet.", "Боргирии файл: ": "Download file: ",
    "АМНИЯТ АЗ ЭЪТИМОД ОҒОЗ МЕШАВАД": "SECURITY STARTS WITH TRUST", "Маълумоти худро ": "Manage your data ", "бодиққат": "carefully", " идора кунед.": ".", "Файлҳои EXE аз ҷониби админ бор мешаванд, аммо сайт онҳоро аз вирус санҷида ё иҷро намекунад. Пеш аз кушодан манбаи файлро санҷед.": "EXE files are uploaded by an admin, but this site does not scan them for viruses or execute them. Check the source before opening.", "Феҳристи нармафзори муфид": "Useful software directory",
    "Рӯйхати видеоҳоро бор кардан нашуд.": "Could not load the video list.", "Видеоҳо бор шуда истодаанд…": "Loading videos…", "Ҳоло видеои нашршуда нест.": "No published videos yet.", "Ҷустуҷӯи видео аз рӯи ном...": "Search videos by title...", "Ҷустуҷӯи видео аз рӯи ном": "Search videos by title", "Видео ёфт нашуд. Номи дигарро ҷустуҷӯ кунед.": "No video found. Try another title.", "КИТОБХОНАИ МУЛТИМЕДИА": "MEDIA LIBRARY", "Ҳамаи ": "All ", "видеоҳо.": "videos.", "Видеоҳои нашршуда бо тартиби навтарин аввал нишон дода мешаванд.": "Published videos are shown newest first.", "Видеоҳои нашршудаи MAHMADALI SECURITY ULTIMATE": "Published videos by MAHMADALI SECURITY ULTIMATE", "Браузери шумо намоиши видеоро дастгирӣ намекунад.": "Your browser does not support video playback.",
    "Феҳристи барномаҳоро бор кардан нашуд.": "Could not load the app catalog.", "Постҳои нашршударо хондан нашуд.": "Could not load published posts.", "Видеоҳои нашршударо хондан нашуд.": "Could not load published videos.", "Сервер дастрас нест.": "Server is unavailable.", "Файли барнома барои зеркашӣ.": "Application file for download.",
    "ANDROID & APPLE": "ANDROID & APPLE", "Барномаҳо ": "Apps ", "барои дастгоҳҳои шумо.": "for your devices.", "Барномаҳои ": "Mobile ", "мобилӣ.": "apps.", "Барномаҳои нашршуда бо версия ва андоза нишон дода мешаванд.": "Published apps include version and file size.", "Ҷустуҷӯи барномаҳо": "Search apps", "Филтр аз рӯи платформа": "Filter by platform", "Ҳама": "All", "Ҳоло барномаи нашршуда нест.": "No apps published yet.", "Барнома ёфт нашуд. Филтр ё ҷустуҷӯро дигар кунед.": "No app found. Change the filter or search term.", "Дидани ": "View ", " барномаи дигар": " more apps", "Тавсиф ҳоло илова нашудааст.": "No description has been added yet.", "Версия ": "Version ", "Скриншотҳои ": "Screenshots for ", "AAB барои Google Play · APK дастрас нест": "AAB for Google Play · APK unavailable", "Coming Soon": "Coming soon", "Барномаҳои Android ва iOS": "Android and iOS apps",
  },
};

type LanguageContextValue = { locale: Locale; setLocale: (locale: Locale) => void };
const LanguageContext = createContext<LanguageContextValue | null>(null);
const languageListeners = new Set<() => void>();
let fallbackLocale: Locale = "tg";

function readLocale(): Locale {
  try {
    const saved = window.localStorage.getItem("msu-language");
    if (saved === "tg" || saved === "ru" || saved === "en") fallbackLocale = saved;
    return fallbackLocale;
  } catch {
    return fallbackLocale;
  }
}

function subscribeToLocale(listener: () => void) {
  languageListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    languageListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function translate(locale: Locale, text: string) {
  return locale === "tg" ? text : translations[locale][text] ?? text;
}

export function formatDate(locale: Locale, value: Date | string, options?: Intl.DateTimeFormatOptions) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const localeTag = locale === "tg" ? "tg-TJ" : locale === "ru" ? "ru-RU" : "en-US";
  return new Intl.DateTimeFormat(localeTag, options).format(date);
}

export function formatFileSize(locale: Locale, bytes: number) {
  const localeTag = locale === "tg" ? "tg-TJ" : locale === "ru" ? "ru-RU" : "en-US";
  const units = locale === "en" ? ["B", "KB", "MB", "GB"] : ["Б", "КБ", "МБ", "ГБ"];
  const unitIndex = bytes >= 1024 ** 3 ? 3 : bytes >= 1024 ** 2 ? 2 : bytes >= 1024 ? 1 : 0;
  const value = bytes / 1024 ** unitIndex;
  const formatted = new Intl.NumberFormat(localeTag, { maximumFractionDigits: unitIndex === 0 ? 0 : 1 }).format(value);
  return `${formatted} ${units[unitIndex]}`;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore<Locale>(subscribeToLocale, readLocale, () => "tg");

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  function setLocale(nextLocale: Locale) {
    fallbackLocale = nextLocale;
    try {
      window.localStorage.setItem("msu-language", nextLocale);
    } catch {
      // Keep the current selection for this page when browser storage is unavailable.
    }
    languageListeners.forEach((listener) => listener());
  }

  return <LanguageContext.Provider value={{ locale, setLocale }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used inside LanguageProvider");
  return context;
}

export function LanguageSwitcher() {
  const { locale, setLocale } = useLanguage();
  return (
    <label className="site-language-picker">
      <span className="sr-only">{translate(locale, "Забон")}</span>
      <select aria-label={translate(locale, "Забон")} value={locale} onChange={(event) => setLocale(event.target.value as Locale)}>
        <option value="tg">Тоҷикӣ</option>
        <option value="ru">Русский</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}
