"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useScroll, useSpring } from "framer-motion";
import { ChevronDown, Menu, MessageCircle, Moon, Sun, X } from "lucide-react";
import { AssistantPanel } from "@/components/assistant/panel";
import { translate, type Locale } from "@/lib/i18n";
import { SECTOR_GROUPS, searchSectors } from "@/lib/sectors";
import { ThemeScope } from "@/components/theme";
import { LanguageSwitch } from "@/components/language-switch";

export function useColorMode() {
  const [mode, setMode] = useState<"dark" | "light">("light");
  useEffect(() => {
    const saved = window.localStorage.getItem("aegis-mode");
    if (saved === "dark" || saved === "light") setMode(saved);
  }, []);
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
    if (saved === "fr" || saved === "en" || saved === "es" || saved === "pt" || saved === "de" || saved === "ar" || saved === "sw" || saved === "ha" || saved === "yo" || saved === "zh") setLocale(saved);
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
  const [booting, setBooting] = useState(true);
  const [menu, setMenu] = useState<null | "product" | "industries" | "resources">(null);
  const { mode, toggle } = useColorMode();

  useEffect(() => {
    const seen = window.sessionStorage.getItem("aegis-boot");
    if (seen) setBooting(false);
    else {
      const timer = window.setTimeout(() => {
        setBooting(false);
        window.sessionStorage.setItem("aegis-boot", "1");
      }, 1100);
      return () => window.clearTimeout(timer);
    }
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
    { href: "/features", title: copy.t("nav.product"), body: "Succession, performance and leave in one picture." },
    { href: "/ai", title: copy.t("nav.ai"), body: "AutoPilot drafts. A person still decides." },
    { href: "/security", title: copy.t("nav.security"), body: "Sessions, audit chain and locked accounts." },
  ];
  const resources = [
    { href: "/pricing", title: copy.t("nav.pricing"), body: "Trial, Growth and Enterprise." },
    { href: "/contact", title: "Contact", body: "Write to the team." },
    { href: "/book", title: copy.t("nav.demo"), body: "See the workspace on your sector." },
  ];

  const footer = [
    [copy.t("footer.product"), [["/features", copy.t("footer.features")], ["/ai", copy.t("footer.autopilot")], ["/pricing", copy.t("footer.pricing")], ["/security", copy.t("footer.security")]]],
    [copy.t("footer.company"), [["/contact", copy.t("footer.contact")], ["/book", copy.t("footer.book")], ["/legal/privacy", copy.t("footer.privacy")], ["/legal/terms", copy.t("footer.terms")]]],
    [copy.t("footer.workspace"), [["/login", copy.t("footer.signin")], ["/register", copy.t("footer.trial")], ["/industries/banking", copy.t("footer.banking")], ["/industries/schools", copy.t("footer.schools")]]],
  ] as const;

  return (
    <ThemeScope slug="generic" mode={mode} brand={{ primary: "#D76909", accent: "#1F8A4C", secondary: "#172620" }}>
      <LocaleContext.Provider value={copy}>
        <div className="noise" aria-hidden />
        <AnimatePresence>
          {booting && (
            <motion.div className="fixed inset-0 z-[90] grid place-items-center bg-[var(--bg)]" exit={{ opacity: 0 }} transition={{ duration: 0.45 }}>
              <div className="text-center">
                <ShieldMark className="shield-draw mx-auto h-16 w-16" />
                <p className="display mt-4 text-4xl">Aegis</p>
                <p className="mt-2 text-sm text-[var(--muted)]">{copy.locale === "fr" ? "Ouverture du coffre…" : "Opening the vault…"}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="site-header">
          <div className="site-bar">
            <motion.div className="nav-progress" style={{ scaleX }} />
            <Link href="/" className="flex items-center gap-2 font-bold">
              <ShieldMark className="h-8 w-8" />
              <span className="display text-2xl">Aegis</span>
            </Link>
            <nav className="relative ml-4 hidden items-center gap-4 text-sm lg:flex">
              <button type="button" className={menu === "product" ? "site-link on inline-flex items-center gap-1" : "site-link inline-flex items-center gap-1"} aria-expanded={menu === "product"} onClick={() => setMenu((value) => (value === "product" ? null : "product"))}>
                {copy.t("nav.product")} <ChevronDown size={14} className={menu === "product" ? "chev on" : "chev"} />
              </button>
              <button type="button" className={menu === "industries" ? "site-link on inline-flex items-center gap-1" : "site-link inline-flex items-center gap-1"} aria-expanded={menu === "industries"} onClick={() => setMenu((value) => (value === "industries" ? null : "industries"))}>
                {copy.t("nav.industries")} <ChevronDown size={14} className={menu === "industries" ? "chev on" : "chev"} />
              </button>
              <Link className="site-link" href="/security">{copy.t("nav.security")}</Link>
              <button type="button" className={menu === "resources" ? "site-link on inline-flex items-center gap-1" : "site-link inline-flex items-center gap-1"} aria-expanded={menu === "resources"} onClick={() => setMenu((value) => (value === "resources" ? null : "resources"))}>
                {copy.t("nav.resources")} <ChevronDown size={14} className={menu === "resources" ? "chev on" : "chev"} />
              </button>
              <AnimatePresence>
                {menu === "product" && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="nav-drop left-0">
                    {product.map((item) => (
                      <Link key={item.href} href={item.href} className="nav-item" onClick={() => setMenu(null)}>
                        <strong>{item.title}</strong>
                        <span>{item.body}</span>
                      </Link>
                    ))}
                  </motion.div>
                )}
                {menu === "resources" && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="nav-drop left-48">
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
            <div className="site-actions ml-auto flex items-center gap-1.5 sm:gap-2">
              <LanguageSwitch locale={copy.locale} label={copy.t("lang.label")} onChange={copy.setLocale} />
              <button type="button" className="icon-btn grid" aria-label="Colour mode" onClick={toggle}>{mode === "dark" ? <Moon size={16} /> : <Sun size={16} />}</button>
              <Link href="/login" className="btn slim nav-login">{copy.t("nav.login")}</Link>
              <Link href="/book" className="btn slim hidden md:inline-flex">{copy.t("nav.demo")}</Link>
              <button type="button" className="icon-btn grid lg:hidden" aria-label="Menu" onClick={() => setOpen((value) => !value)}>{open ? <X size={16} /> : <Menu size={16} />}</button>
            </div>
          </div>
          <AnimatePresence>
            {menu === "industries" && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mega">
                <div className="form-card grid gap-4 p-4 md:grid-cols-[220px_1fr]">
                  <div>
                    <p className="text-sm font-semibold">Find a sector</p>
                    <p className="mt-1 text-xs text-[var(--muted)]">Colours stay orange, white and green. The words change with the pack.</p>
                    <input className="field mt-3" placeholder="Type a sector: bank, mine, church…" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search sectors" />
                  </div>
                  <div className="grid max-h-72 gap-3 overflow-auto sm:grid-cols-2 lg:grid-cols-3">
                    {(query ? searchSectors(query) : SECTOR_GROUPS.map((group) => searchSectors(group)[0]).filter(Boolean)).slice(0, 12).map((sector) => (
                      <Link key={sector.slug} href={`/industries/${sector.slug}`} className="nav-item border border-[var(--line)]" onClick={() => setMenu(null)}>
                        <span>{sector.group}</span>
                        <strong>{sector.name}</strong>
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
                <div className="form-card flex flex-col gap-2 p-4">
                  {[...product, ...resources].map((item) => <Link key={item.href} href={item.href} className="nav-item" onClick={() => setOpen(false)}><strong>{item.title}</strong><span>{item.body}</span></Link>)}
                  <button type="button" className="nav-item text-left" onClick={() => { setOpen(false); setMenu("industries"); }}><strong>{copy.t("nav.industries")}</strong></button>
                  <Link href="/login" className="nav-item" onClick={() => setOpen(false)}><strong>{copy.t("nav.login")}</strong></Link>
                  <Link href="/register" className="nav-item" onClick={() => setOpen(false)}><strong>{copy.t("nav.trial")}</strong></Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {children}
        <footer className="site-footer">
          <div className="mx-auto w-full px-6 py-14 lg:px-10">
            <div className="flex flex-wrap items-end justify-between gap-6 border-b border-[var(--line)] pb-10">
              <div>
                <div className="flex items-center gap-3">
                  <ShieldMark className="h-10 w-10" />
                  <p className="display text-4xl">Aegis</p>
                </div>
                <p className="mt-3 max-w-sm text-sm text-[var(--muted)]">{copy.t("footer.rights")}</p>
              </div>
              <Link className="btn" href="/book">{copy.t("nav.demo")}</Link>
            </div>
            <div className="grid gap-8 pt-10 sm:grid-cols-3">
              {footer.map(([title, items]) => (
                <div key={title}>
                  <p className="text-sm font-semibold">{title}</p>
                  <div className="mt-3 flex flex-col gap-2 text-sm">
                    {items.map(([href, label]) => <Link key={href} className="footer-link" href={href}>{label}</Link>)}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-10 text-xs text-[var(--muted)]">© {new Date().getFullYear()} Aegis</p>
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

function Guide({ onClose }: { onClose: () => void }) {
  const { t, locale } = useCopy();
  const prompts = locale === "fr" ? ["congé", "relève", "IA", "prix"] : ["leave", "succession", "AI", "price"];
  function reply(question: string) {
    const q = question.toLowerCase();
    const answers = [
      { keys: ["succession", "relève", "releve", "successor", "bench"], en: "Aegis maps critical chairs, a 9-box and readiness: ready now, 1–2 years, 3–5 years. People approve every slate.", fr: "Aegis cartographie les postes critiques, une 9-box et la maturité : prêt maintenant, 1–2 ans, 3–5 ans. Les personnes valident chaque liste." },
      { keys: ["leave", "congé", "conges", "absence"], en: "Leave follows the chain your institution publishes. Sick leave under three days can stop at the supervisor. You always see who holds the request.", fr: "Le congé suit la chaîne publiée par l'institution. Un congé maladie de moins de trois jours peut s'arrêter au superviseur. Vous voyez toujours qui tient la demande." },
      { keys: ["price", "prix", "tarif", "pricing", "cost"], en: "Trial, Growth and Enterprise. The trial includes the sample Meridian Bank workspace.", fr: "Essai, Growth et Enterprise. L'essai inclut l'espace d'exemple Meridian Bank." },
      { keys: ["ai", "ia", "autopilot", "assist"], en: "AutoPilot drafts coverage and successor notes. It cannot decline leave or decide a promotion. Ask it again inside the workspace and it answers from your own balances and chairs.", fr: "AutoPilot rédige la couverture et les notes de relève. Il ne peut ni refuser un congé ni décider une promotion." },
      { keys: ["colour", "color", "orange", "brand", "logo"], en: "Orange and white lead. Green marks what is healthy. Each institution can still publish its own logo, primary, accent and corner radius from Brand studio.", fr: "L'orange et le blanc dominent. Le vert marque ce qui est sain. Chaque institution publie son logo et ses couleurs dans le studio de marque." },
    ];
    const hit = answers.find((item) => item.keys.some((key) => q.includes(key)));
    return hit ? hit[locale === "fr" ? "fr" : "en"] : t("ask.empty");
  }
  return (
    <AssistantPanel
      kicker={t("ask.kicker")}
      title={t("ask.title")}
      hint={t("ask.hint")}
      prompts={prompts}
      reply={reply}
      onClose={onClose}
    />
  );
}

export function ShieldMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <path d="M32 6 54 15v17c0 14-9 22.5-22 26C19 54.5 10 46 10 32V15L32 6Z" fill="none" stroke="var(--primary)" strokeWidth="3" />
      <path d="M23 33.5 30 40l13-15" fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
