"use client";

import Link from "next/link";
import { useState } from "react";
import { Check } from "lucide-react";
import { bookDemoAction } from "@/lib/actions";
import { PublicShell, useCopy } from "@/components/marketing/chrome";

export function BookView({ mode = "demo" }: { mode?: "demo" | "contact" }) {
  return (
    <PublicShell>
      <BookBody mode={mode} />
    </PublicShell>
  );
}

function BookBody({ mode }: { mode: "demo" | "contact" }) {
  const { t } = useCopy();
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const contact = mode === "contact";

  async function onSubmit(formData: FormData) {
    const result = await bookDemoAction({
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      organisation: String(formData.get("organisation") ?? ""),
      sector: String(formData.get("sector") ?? ""),
      size: String(formData.get("size") ?? ""),
      note: String(formData.get("note") ?? ""),
    });
    if (!result.ok) setError(result.error ?? "Could not save that.");
    else setDone(true);
  }

  return (
      <main className="mx-auto grid max-w-6xl items-start gap-10 px-4 pb-28 pt-12 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="hero-in">
          <p className="kicker">{contact ? t("contact.kicker") : t("book.kicker")}</p>
          <h1 className="display mt-3 text-5xl sm:text-6xl">{done ? t("book.doneTitle") : contact ? t("contact.title") : t("book.title")}</h1>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-[var(--muted)]">{done ? t("book.doneBody") : contact ? t("contact.lead") : t("book.lead")}</p>
          {!done && (
            <ol className="mt-8 space-y-4">
              {[t("book.step1"), t("book.step2"), t("book.step3")].map((step, index) => (
                <li key={step} className="flex gap-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold" style={{ background: "color-mix(in oklab, var(--primary) 22%, transparent)" }}>0{index + 1}</span>
                  <span className="pt-1 text-sm leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
        {done ? (
          <div className="glass pop-in p-8 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full" style={{ background: "color-mix(in oklab, var(--primary) 24%, transparent)" }}>
              <Check />
            </div>
            <p className="mt-4 text-[var(--muted)]">{t("book.doneBody")}</p>
            <Link className="btn mt-6" href="/">{t("book.back")}</Link>
          </div>
        ) : (
          <form action={onSubmit} className="form-card hero-in delay-2 grid gap-4 p-6 sm:p-8">
            <label className="field-label">{t("book.name")}
              <input className="field" name="name" autoComplete="name" required aria-label={t("book.name")} />
            </label>
            <label className="field-label">{t("book.email")}
              <input className="field" name="email" type="email" autoComplete="email" required aria-label={t("book.email")} />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field-label">{t("book.org")}
                <input className="field" name="organisation" autoComplete="organization" required aria-label={t("book.org")} />
              </label>
              <label className="field-label">{t("book.sector")}
                <input className="field" name="sector" aria-label={t("book.sector")} />
              </label>
            </div>
            <label className="field-label">{t("book.size")}
              <select className="field" name="size" aria-label={t("book.size")} defaultValue="50-200">
                <option>1-50</option>
                <option>50-200</option>
                <option>200-1000</option>
                <option>1000+</option>
              </select>
            </label>
            <label className="field-label">{contact ? t("contact.note") : t("book.note")}
              <textarea className="field min-h-24" name="note" aria-label={t("book.note")} />
            </label>
            {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
            <button className="btn" type="submit">{contact ? t("contact.submit") : t("book.submit")}</button>
          </form>
        )}
      </main>
  );
}
