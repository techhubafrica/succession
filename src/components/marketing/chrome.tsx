"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useScroll, useSpring } from "framer-motion";
import { ArrowRight, ChevronDown, Mail, MapPin, Menu, MessageCircle, Moon, Phone, Search, ShieldCheck, Sparkles, Sun, X } from "lucide-react";
import { PublicAskAegis } from "@/components/marketing/public-guide";
import { SocialLinkBadge } from "@/components/marketing/social-icons";
import { translate, type Locale } from "@/lib/i18n";
import { SECTOR_GROUPS, searchSectors } from "@/lib/sectors";
import {
  DEFAULT_PUBLIC_CONTACT,
  DEFAULT_PUBLIC_CONTENT,
  DEFAULT_SOCIAL_LINKS,
  telHrefFor,
  type PublicContactInfo,
  type PublicSiteContent,
  type SocialLink,
} from "@/lib/social";
import { ThemeScope } from "@/components/theme";
import { LanguageSwitch } from "@/components/language-switch";

export function useColorMode() {
  const [mode, setMode] = useState<"dark" | "light">("light");
  useEffect(() => {
    const saved = window.localStorage.getItem("aegis-mode");
    if (saved === "dark" || saved === "light") setMode(saved);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.mode = mode;
    document.documentElement.classList.toggle("dark", mode === "dark");
    document.documentElement.style.colorScheme = mode;
  }, [mode]);
  function toggle() {
    setMode((current) => {
      const next = current === "dark" ? "light" : "dark";
      window.localStorage.setItem("aegis-mode", next);
      return next;
    });
  }
  return { mode, toggle };
}

export function useLocale() {
  const [locale, setLocale] = useState<Locale>("en");
  useEffect(() => {
    const saved = window.localStorage.getItem("aegis-locale");
    if (saved === "fr" || saved === "en" || saved === "es" || saved === "pt" || saved === "de" || saved === "ar" || saved === "sw" || saved === "ha" || saved === "yo" || saved === "zh") {
      setLocale(saved);
      document.documentElement.lang = saved;
      document.documentElement.dir = saved === "ar" ? "rtl" : "ltr";
    }
  }, []);
  function update(next: Locale) {
    setLocale(next);
    window.localStorage.setItem("aegis-locale", next);
    document.documentElement.lang = next;
    document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
  }
  return { locale, setLocale: update, t: (key: string) => translate(locale, key) };
}

export function PublicShell({ children }: { children: ReactNode }) {
  const copy = useLocale();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cookie, setCookie] = useState(false);
  const [chat, setChat] = useState(false);
  const [menu, setMenu] = useState<null | "product" | "industries" | "resources">(null);
  const [siteInfo, setSiteInfo] = useState<{
    contact: PublicContactInfo;
    socialLinks: SocialLink[];
    content: PublicSiteContent;
    showPlansOnPublicSite: boolean;
  }>({
    contact: DEFAULT_PUBLIC_CONTACT,
    socialLinks: DEFAULT_SOCIAL_LINKS,
    content: DEFAULT_PUBLIC_CONTENT,
    showPlansOnPublicSite: true,
  });
  const { mode, toggle } = useColorMode();

  useEffect(() => {
    let active = true;
    fetch("/api/public/site-info", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!active || !payload) return;
        if (payload.contact && Array.isArray(payload.socialLinks)) {
          setSiteInfo({
            contact: payload.contact,
            socialLinks: payload.socialLinks,
            content: payload.content ? { ...DEFAULT_PUBLIC_CONTENT, ...payload.content } : DEFAULT_PUBLIC_CONTENT,
            showPlansOnPublicSite: payload.showPlansOnPublicSite !== false,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!window.localStorage.getItem("aegis-cookie")) setCookie(true);
  }, []);
  useEffect(() => {
    if (!menu) return;
    function close(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest(".site-bar, .mega, .nav-drop")) return;
      setMenu(null);
    }
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menu]);

  const product = [
    { href: "/features", title: copy.t("nav.product"), body: "Succession, performance, leave, and Brand Studio in one picture." },
    { href: "/ai", title: copy.t("nav.ai"), body: "AutoPilot drafts coverage and readiness notes. People decide." },
    { href: "/security", title: copy.t("nav.security"), body: "Scoped roles, hash-chained audit trail, and isolated tenancy." },
  ];
  const showPricing = siteInfo.showPlansOnPublicSite !== false;
  const resources = [
    ...(showPricing
      ? [{ href: "/pricing", title: copy.t("nav.pricing"), body: "Transparent plans for trials, growing institutions, and enterprises." }]
      : []),
    { href: "/contact", title: "Contact", body: "Speak directly with the implementation team." },
    { href: "/book", title: copy.t("nav.demo"), body: "Walk through a live workspace configured for your sector." },
  ];

  const footer = [
    [
      copy.t("footer.product"),
      [
        ["/features", copy.t("footer.features")],
        ["/ai", copy.t("footer.autopilot")],
        ...(showPricing ? [["/pricing", copy.t("footer.pricing")]] : []),
        ["/security", copy.t("footer.security")],
      ],
    ],
    [copy.t("footer.company"), [["/contact", copy.t("footer.contact")], ["/book", copy.t("footer.book")], ["/legal/privacy", copy.t("footer.privacy")], ["/legal/terms", copy.t("footer.terms")]]],
    [copy.t("footer.workspace"), [["/login", copy.t("footer.signin")], ["/register", copy.t("footer.trial")], ["/industries/banking", copy.t("footer.banking")], ["/industries/schools", copy.t("footer.schools")]]],
  ] as const;

  return (
    <ThemeScope slug="generic" mode={mode} brand={{ primary: "#D76909", accent: "#0E7A40", secondary: "#094F2A" }}>
      <PublicSiteInfoContext.Provider value={siteInfo}>
      <LocaleContext.Provider value={copy}>
        <div className="noise" aria-hidden />

        {siteInfo.content.announcementEnabled && siteInfo.content.announcementText.trim() && (
          <div
            className="relative z-40 px-4 py-2 text-center text-xs font-semibold text-white sm:text-sm"
            style={{ background: "linear-gradient(90deg, #094F2A 0%, #0E7A40 52%, #D76909 100%)" }}
          >
            {siteInfo.content.announcementText}
          </div>
        )}

        <header className="site-header">
          <div className="site-bar">
            <motion.div className="nav-progress" style={{ scaleX }} />
            <Link href="/" className="flex shrink-0 items-center gap-2 font-bold sm:gap-2.5">
              <ShieldMark className="h-8 w-8 sm:h-9 sm:w-9" />
              <div className="leading-none">
                <span className="display block text-sm sm:text-base font-bold leading-tight">{siteInfo.content.brandTitle}</span>
                <span className="hidden text-[0.58rem] font-semibold uppercase tracking-[0.18em] text-[#0E7A40] dark:text-[#4ADE80] sm:block">{siteInfo.content.brandSubtitle}</span>
              </div>
            </Link>

            <nav className="site-nav-pill relative ml-4 hidden lg:flex">
              <button
                type="button"
                className={menu === "product" ? "site-link on inline-flex items-center gap-1" : "site-link inline-flex items-center gap-1"}
                aria-expanded={menu === "product"}
                onClick={() => setMenu((value) => (value === "product" ? null : "product"))}
              >
                {copy.t("nav.product")} <ChevronDown size={14} className={menu === "product" ? "chev on" : "chev"} />
              </button>
              <button
                type="button"
                className={menu === "industries" ? "site-link on inline-flex items-center gap-1" : "site-link inline-flex items-center gap-1"}
                aria-expanded={menu === "industries"}
                onClick={() => setMenu((value) => (value === "industries" ? null : "industries"))}
              >
                {copy.t("nav.industries")} <ChevronDown size={14} className={menu === "industries" ? "chev on" : "chev"} />
              </button>
              {showPricing && <Link className="site-link" href="/pricing">{copy.t("nav.pricing")}</Link>}
              <Link className="site-link" href="/security">{copy.t("nav.security")}</Link>
              <button
                type="button"
                className={menu === "resources" ? "site-link on inline-flex items-center gap-1" : "site-link inline-flex items-center gap-1"}
                aria-expanded={menu === "resources"}
                onClick={() => setMenu((value) => (value === "resources" ? null : "resources"))}
              >
                {copy.t("nav.resources")} <ChevronDown size={14} className={menu === "resources" ? "chev on" : "chev"} />
              </button>

              <AnimatePresence>
                {menu === "product" && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="nav-drop left-0 w-72">
                    {product.map((item) => (
                      <Link key={item.href} href={item.href} className="nav-item" onClick={() => setMenu(null)}>
                        <strong>{item.title}</strong>
                        <span>{item.body}</span>
                      </Link>
                    ))}
                  </motion.div>
                )}
                {menu === "resources" && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="nav-drop left-56 w-72">
                    {resources.map((item) => (
                      <Link key={item.href} href={item.href} className="nav-item" onClick={() => setMenu(null)}>
                        <strong>{item.title}</strong>
                        <span>{item.body}</span>
                      </Link>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </nav>

            <div className="site-actions ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <LanguageSwitch locale={copy.locale} label={copy.t("lang.label")} onChange={copy.setLocale} />
              <button type="button" className="icon-btn grid" aria-label="Colour mode" onClick={toggle}>
                {mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              </button>
              <Link
                href="/login"
                className="btn ghost slim hidden !border-[#0E7A40]/30 !text-[#0E7A40] hover:!bg-[#0E7A40] hover:!text-white dark:!text-[#4ADE80] sm:inline-flex"
              >
                {copy.t("nav.login")}
              </Link>
              <Link
                href="/register"
                className="btn slim hidden !text-white lg:inline-flex"
                style={{ background: "linear-gradient(135deg, #D76909 0%, #EA9121 100%)" }}
              >
                {copy.t("nav.trial")} <ArrowRight size={14} />
              </Link>
              <button type="button" className="icon-btn grid lg:hidden" aria-label="Menu" onClick={() => setOpen((value) => !value)}>
                {open ? <X size={16} /> : <Menu size={16} />}
              </button>
            </div>
          </div>

          <AnimatePresence>
            {menu === "industries" && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mega">
                <div className="glass grid gap-6 p-5 md:grid-cols-[260px_1fr] md:p-6">
                  <div className="flex flex-col justify-between gap-4 border-b border-[var(--line)] pb-4 md:border-b-0 md:border-r md:pb-0 md:pr-5">
                    <div>
                      <p className="kicker">Industry packs</p>
                      <p className="mt-1.5 text-base font-semibold">Find your working sector</p>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                        Every institution gets sector-native terminology, approval chains, and customizable branding from day one.
                      </p>
                      <div className="relative mt-3.5">
                        <Search size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                        <input
                          className="field pl-9 py-2.5 text-sm"
                          placeholder="Bank, school, hospital, mine…"
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                          aria-label="Search sectors"
                        />
                      </div>
                    </div>
                    <Link href="/register" onClick={() => setMenu(null)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)] hover:underline">
                      Custom sector setup <ArrowRight size={13} />
                    </Link>
                  </div>
                  <div className="grid max-h-72 gap-2.5 overflow-auto sm:grid-cols-2 lg:grid-cols-3">
                    {(query ? searchSectors(query) : SECTOR_GROUPS.map((group) => searchSectors(group)[0]).filter(Boolean)).slice(0, 12).map((sector) => (
                      <Link key={sector.slug} href={`/industries/${sector.slug}`} className="nav-item border border-[var(--line)]" onClick={() => setMenu(null)}>
                        <span className="text-[0.68rem] uppercase tracking-[0.12em]">{sector.group}</span>
                        <strong className="mt-0.5">{sector.name}</strong>
                      </Link>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {open && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mega lg:hidden">
                <div className="glass flex max-h-[78dvh] flex-col gap-1 overflow-y-auto p-3.5">
                  {[...product, ...resources].map((item) => (
                    <Link key={item.href} href={item.href} className="nav-item !py-2.5" onClick={() => setOpen(false)}>
                      <strong>{item.title}</strong>
                      <span>{item.body}</span>
                    </Link>
                  ))}
                  <button type="button" className="nav-item !py-2.5 text-left" onClick={() => { setOpen(false); setMenu("industries"); }}>
                    <strong>{copy.t("nav.industries")}</strong>
                    <span>Explore all sector packs</span>
                  </button>
                  <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[var(--line)] pt-3">
                    <Link href="/login" className="btn ghost slim w-full justify-center" onClick={() => setOpen(false)}>{copy.t("nav.login")}</Link>
                    <Link href="/register" className="btn slim w-full justify-center" onClick={() => setOpen(false)}>{copy.t("nav.trial")}</Link>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        {children}

        <footer className="site-footer">
          <div className="pub-wrap py-16">
            <div className="grid gap-12 border-b border-[var(--line)] pb-12 lg:grid-cols-[1.1fr_1.9fr]">
              <div>
                <Link href="/" className="inline-flex items-center gap-3">
                  <ShieldMark className="h-11 w-11" />
                  <div>
                    <p className="display text-xl leading-tight sm:text-2xl">{siteInfo.content.brandTitle}</p>
                    <p className="mt-1 text-[0.65rem] font-bold uppercase tracking-[0.2em] text-[#0E7A40] dark:text-[#4ADE80]">Powered by {siteInfo.content.brandSubtitle}</p>
                  </div>
                </Link>
                <p className="mt-4 max-w-sm text-sm leading-relaxed text-[var(--muted)]">{siteInfo.content.footerTagline || copy.t("footer.rights")}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--muted)]">
                    <ShieldCheck size={13} className="text-[var(--accent)]" /> Human-in-the-loop AI
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--muted)]">
                    <Sparkles size={13} className="text-[var(--primary)]" /> Multi-sector Ready
                  </span>
                </div>
                {siteInfo.socialLinks.length > 0 && (
                  <div className="mt-6">
                    <p className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-[var(--muted)]">Connect with us</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {siteInfo.socialLinks.map((item) => (
                        <SocialLinkBadge
                          key={item.id}
                          url={item.url}
                          label={item.label}
                          platform={item.platform}
                          variant="icon"
                        />
                      ))}
                    </div>
                  </div>
                )}
                <div className="mt-6 flex flex-wrap gap-2.5">
                  <Link className="btn slim" href="/register">{copy.t("nav.trial")} <ArrowRight size={14} /></Link>
                  <Link className="btn ghost slim" href="/book">{copy.t("nav.demo")}</Link>
                </div>
              </div>

              <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
                {footer.map(([title, items]) => (
                  <div key={title}>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--ink)]">{title}</p>
                    <div className="mt-4 flex flex-col gap-2.5 text-sm">
                      {items.map(([href, label]) => (
                        <Link key={href} className="footer-link w-fit" href={href}>{label}</Link>
                      ))}
                    </div>
                  </div>
                ))}

                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--ink)]">Contact</p>
                  <div className="mt-4 flex flex-col gap-2.5 text-sm text-[var(--muted)]">
                    {siteInfo.contact.phones.map((phone) => (
                      <a
                        key={phone}
                        href={telHrefFor(phone)}
                        className="footer-link inline-flex w-fit items-center gap-2"
                      >
                        <Phone size={14} className="shrink-0 text-[var(--primary)]" />
                        <span>{phone}</span>
                      </a>
                    ))}
                    {siteInfo.contact.email && (
                      <a
                        href={`mailto:${siteInfo.contact.email}`}
                        className="footer-link inline-flex w-fit items-center gap-2 break-all"
                      >
                        <Mail size={14} className="shrink-0 text-[var(--primary)]" />
                        <span>{siteInfo.contact.email}</span>
                      </a>
                    )}
                    {siteInfo.contact.address && (
                      <div className="inline-flex items-start gap-2 leading-relaxed">
                        <MapPin size={14} className="mt-1 shrink-0 text-[var(--primary)]" />
                        <span>{siteInfo.contact.address}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--muted)]">
              <p>© {new Date().getFullYear()} Workforce Development &amp; Continuity · TechHubAfrica. All rights reserved.</p>
              <div className="flex flex-wrap items-center gap-5">
                <Link href="/security" className="footer-link">Security Posture</Link>
                <Link href="/legal/privacy" className="footer-link">{copy.t("footer.privacy")}</Link>
                <Link href="/legal/terms" className="footer-link">{copy.t("footer.terms")}</Link>
              </div>
            </div>
          </div>
        </footer>

        {cookie && (
          <div className="cookie-bar glass">
            <p className="text-sm">{copy.t("cookie.body")}</p>
            <button type="button" className="btn slim shrink-0" onClick={() => { window.localStorage.setItem("aegis-cookie", "1"); setCookie(false); }}>{copy.t("cookie.accept")}</button>
          </div>
        )}
        <button type="button" className={cookie ? "ask-launch up" : "ask-launch"} onClick={() => setChat((value) => !value)}>
          <MessageCircle size={18} />
          {copy.t("ask.title")}
        </button>
        <AnimatePresence>
          {chat && (
            <motion.div initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }} transition={{ type: "spring", stiffness: 380, damping: 28 }} className={cookie ? "ask-panel glass up" : "ask-panel glass"}>
              <Guide onClose={() => setChat(false)} />
            </motion.div>
          )}
        </AnimatePresence>
      </LocaleContext.Provider>
      </PublicSiteInfoContext.Provider>
    </ThemeScope>
  );
}

type Copy = ReturnType<typeof useLocale>;
const LocaleContext = createContext<Copy | null>(null);
export function useCopy() {
  const value = useContext(LocaleContext);
  if (!value) throw new Error("Missing locale");
  return value;
}

const PublicSiteInfoContext = createContext<{
  contact: PublicContactInfo;
  socialLinks: SocialLink[];
  content: PublicSiteContent;
  showPlansOnPublicSite: boolean;
}>({
  contact: DEFAULT_PUBLIC_CONTACT,
  socialLinks: DEFAULT_SOCIAL_LINKS,
  content: DEFAULT_PUBLIC_CONTENT,
  showPlansOnPublicSite: true,
});

export function usePublicSiteInfo() {
  return useContext(PublicSiteInfoContext);
}

function Guide({ onClose }: { onClose: () => void }) {
  const { t, locale } = useCopy();
  const { contact } = usePublicSiteInfo();
  return (
    <PublicAskAegis
      locale={locale}
      kicker={t("ask.kicker")}
      title={t("ask.title")}
      contact={contact}
      onClose={onClose}
    />
  );
}

export const SYSTEM_LOGO = "/brand/techhubafrica-icon.jpg?v=4";

export function ShieldMark({ className }: { className?: string }) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={SYSTEM_LOGO}
      alt="Workforce Development & Continuity logo"
      className={`rounded-xl object-cover shadow-sm ring-1 ring-black/10 ${className ?? "h-8 w-8"}`}
    />
  );
}
