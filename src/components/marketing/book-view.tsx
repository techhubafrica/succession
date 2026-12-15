"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Clock, Mail, MapPin, Phone, ShieldCheck, Sparkles } from "lucide-react";
import { bookDemoAction } from "@/lib/actions";
import { PublicShell, useCopy, usePublicSiteInfo } from "@/components/marketing/chrome";
import { SocialIcon, socialBrandColor } from "@/components/marketing/social-icons";
import { detectSocialPlatform, telHrefFor } from "@/lib/social";

export function BookView({ mode = "demo" }: { mode?: "demo" | "contact" }) {
  return (
    <PublicShell>
      <BookBody mode={mode} />
    </PublicShell>
  );
}

function BookBody({ mode }: { mode: "demo" | "contact" }) {
  const { t } = useCopy();
  const { contact: siteContact, socialLinks } = usePublicSiteInfo();
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const contact = mode === "contact";

  async function onSubmit(formData: FormData) {
    setPending(true);
    setError("");
    const result = await bookDemoAction({
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      organisation: String(formData.get("organisation") ?? ""),
      sector: String(formData.get("sector") ?? ""),
      size: String(formData.get("size") ?? ""),
      note: String(formData.get("note") ?? ""),
    });
    setPending(false);
    if (!result.ok) setError(result.error ?? "Could not save that.");
    else setDone(true);
  }

  return (
    <main className="relative overflow-hidden pb-24 pt-12 lg:pb-28 lg:pt-16">
      <div className="grid-fade pointer-events-none absolute inset-0 opacity-70" />
      <div className="orb pointer-events-none absolute -left-20 -top-12 opacity-60" />
      <div className="orb gold pointer-events-none absolute opacity-55" />

      <div className="pub-wrap relative">
        <div className="grid items-start gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14">
          <div className="hero-in">
            <p className="pub-pill">
              <span className="live-dot" /> {contact ? t("contact.kicker") : t("book.kicker")}
            </p>
            <h1 className="display mt-5 text-5xl sm:text-6xl">
              {done ? t("book.doneTitle") : contact ? t("contact.title") : t("book.title")}
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-[var(--muted)] sm:text-lg">
              {done ? t("book.doneBody") : contact ? t("contact.lead") : t("book.lead")}
            </p>

            {!done && (
              <>
                <ol className="mt-8 space-y-4">
                  {[t("book.step1"), t("book.step2"), t("book.step3")].map((step, index) => (
                    <li key={step} className="pub-card flex items-start gap-4 p-4">
                      <span className="display grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[color-mix(in_oklab,var(--primary)_16%,var(--surface))] text-sm font-bold text-[var(--primary)]">
                        0{index + 1}
                      </span>
                      <span className="pt-1 text-sm leading-relaxed">{step}</span>
                    </li>
                  ))}
                </ol>

                <div className="mt-6 grid gap-3 sm:grid-cols-3">
                  {[
                    { icon: Clock, label: "30-min live session" },
                    { icon: Sparkles, label: "Your sector pack" },
                    { icon: ShieldCheck, label: "No slide decks" },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-xs font-semibold text-[var(--muted)]">
                      <item.icon size={14} className="shrink-0 text-[var(--primary)]" />
                      <span>{item.label}</span>
                    </div>
                  ))}
                </div>

                {/* Direct Contact Details & Social Media */}
                <div className="pub-card mt-6 space-y-4 p-5">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
                    Direct Contact
                  </p>
                  <div className="space-y-2.5 text-sm">
                    {siteContact.phones.map((phone) => (
                      <a
                        key={phone}
                        href={telHrefFor(phone)}
                        className="flex items-center gap-2.5 font-medium text-[var(--ink)] transition hover:text-[var(--primary)]"
                      >
                        <Phone size={15} className="shrink-0 text-[var(--primary)]" />
                        <span>{phone}</span>
                      </a>
                    ))}
                    {siteContact.email && (
                      <a
                        href={`mailto:${siteContact.email}`}
                        className="flex items-center gap-2.5 font-medium text-[var(--ink)] transition hover:text-[var(--primary)]"
                      >
                        <Mail size={15} className="shrink-0 text-[var(--primary)]" />
                        <span className="break-all">{siteContact.email}</span>
                      </a>
                    )}
                    {siteContact.address && (
                      <div className="flex items-start gap-2.5 text-[var(--muted)]">
                        <MapPin size={15} className="mt-0.5 shrink-0 text-[var(--primary)]" />
                        <span>{siteContact.address}</span>
                      </div>
                    )}
                  </div>

                  {socialLinks.length > 0 && (
                    <div className="border-t border-[var(--line)] pt-4">
                      <p className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-[var(--muted)]">
                        Social Media
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                        {socialLinks.map((item) => {
                          const meta = detectSocialPlatform(item.url);
                          const color = socialBrandColor(item.platform ?? meta.id, item.url);
                          const label = item.label || meta.name;
                          return (
                            <a
                              key={item.id}
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={label}
                              title={label}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md"
                              style={{ background: color }}
                            >
                              <SocialIcon platform={item.platform ?? meta.id} url={item.url} size={18} />
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {done ? (
            <div className="pub-card pop-in p-10 text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[color-mix(in_oklab,var(--accent)_18%,var(--surface))] text-[var(--accent)]">
                <Check size={28} />
              </div>
              <h2 className="display mt-5 text-3xl">{t("book.doneTitle")}</h2>
              <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--muted)]">{t("book.doneBody")}</p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <Link className="btn" href="/">{t("book.back")}</Link>
                <Link className="btn ghost" href="/register">Start free trial</Link>
              </div>
            </div>
          ) : (
            <form action={onSubmit} className="pub-card hero-in delay-2 grid gap-4 p-6 sm:p-9">
              <div className="mb-1 flex items-center justify-between gap-2 border-b border-[var(--line)] pb-4">
                <div>
                  <p className="text-base font-bold">{contact ? "Send a message" : "Schedule your walkthrough"}</p>
                  <p className="text-xs text-[var(--muted)]">We reply with a configured workspace link for your sector.</p>
                </div>
                <span className="pub-icon-badge !h-10 !w-10">
                  <Mail size={18} />
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="field-label">
                  {t("book.name")}
                  <input className="field" name="name" autoComplete="name" required placeholder="Your full name" aria-label={t("book.name")} />
                </label>
                <label className="field-label">
                  {t("book.email")}
                  <input className="field" name="email" type="email" autoComplete="email" required placeholder="you@institution.org" aria-label={t("book.email")} />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="field-label">
                  {t("book.org")}
                  <input className="field" name="organisation" autoComplete="organization" required placeholder="Institution name" aria-label={t("book.org")} />
                </label>
                <label className="field-label">
                  {t("book.sector")}
                  <input className="field" name="sector" placeholder="Banking, University, Hospital…" aria-label={t("book.sector")} />
                </label>
              </div>

              <label className="field-label">
                {t("book.size")}
                <select className="field" name="size" aria-label={t("book.size")} defaultValue="50-200">
                  <option value="1-50">1–50 people</option>
                  <option value="50-200">50–200 people</option>
                  <option value="200-1000">200–1,000 people</option>
                  <option value="1000+">1,000+ people</option>
                </select>
              </label>

              <label className="field-label">
                {contact ? t("contact.note") : t("book.note")}
                <textarea className="field min-h-28" name="note" placeholder="Tell us about your team, critical roles, or rollout timeline…" aria-label={t("book.note")} />
              </label>

              {error && <p className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3.5 py-2 text-sm text-[var(--danger)]">{error}</p>}

              <button className="btn mt-2 w-full py-3.5" type="submit" disabled={pending}>
                {pending ? "Sending…" : contact ? t("contact.submit") : t("book.submit")} <ArrowRight size={16} />
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
