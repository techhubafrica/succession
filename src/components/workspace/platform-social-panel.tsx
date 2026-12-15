"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  Share2,
  Trash2,
} from "lucide-react";
import { SocialIcon, socialBrandColor } from "@/components/marketing/social-icons";
import { platformConfigAction } from "@/lib/suite-actions";
import { resolvePlatformConfig } from "@/lib/suite";
import {
  DEFAULT_PUBLIC_CONTACT,
  DEFAULT_SOCIAL_LINKS,
  detectSocialPlatform,
  normalizeSocialUrl,
  type SocialLink,
} from "@/lib/social";
import { useWorkspace } from "@/components/workspace/state";
import type { Snapshot } from "@/lib/types";

type Runner = (pending: Promise<{ ok: boolean; error?: string; snapshot?: Snapshot }>) => Promise<boolean>;

export function PlatformSocialPanel({ canConfig, onRun }: { canConfig: boolean; onRun: Runner }) {
  const { data } = useWorkspace();
  const cfg = useMemo(() => resolvePlatformConfig(data.platformConfig), [data.platformConfig]);

  const [phones, setPhones] = useState<string[]>(cfg.publicContact.phones);
  const [email, setEmail] = useState(cfg.publicContact.email);
  const [address, setAddress] = useState(cfg.publicContact.address);
  const [links, setLinks] = useState<SocialLink[]>(cfg.socialLinks);

  const [newUrl, setNewUrl] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setPhones(cfg.publicContact.phones);
    setEmail(cfg.publicContact.email);
    setAddress(cfg.publicContact.address);
    setLinks(cfg.socialLinks);
  }, [cfg.publicContact, cfg.socialLinks]);

  const detectedPreview = useMemo(() => {
    const normalized = normalizeSocialUrl(newUrl);
    if (!normalized) return null;
    return {
      url: normalized,
      meta: detectSocialPlatform(normalized),
    };
  }, [newUrl]);

  function addSocialLink() {
    const url = normalizeSocialUrl(newUrl);
    if (!url) {
      setFeedback({ tone: "err", text: "Paste a valid social media link (for example https://www.instagram.com/yourpage)." });
      return;
    }
    const meta = detectSocialPlatform(url);
    const next: SocialLink = {
      id: `soc-${meta.id}-${Date.now()}`,
      url,
      label: newLabel.trim() || meta.name,
      platform: meta.id,
      enabled: true,
    };
    setLinks((prev) => [...prev, next]);
    setNewUrl("");
    setNewLabel("");
    setFeedback(null);
  }

  function removeLink(id: string) {
    setLinks((prev) => prev.filter((item) => item.id !== id));
  }

  function toggleLink(id: string) {
    setLinks((prev) => prev.map((item) => (item.id === id ? { ...item, enabled: item.enabled === false } : item)));
  }

  function moveLink(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= links.length) return;
    setLinks((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }

  function addPhone() {
    const trimmed = newPhone.trim();
    if (!trimmed) return;
    setPhones((prev) => [...prev, trimmed]);
    setNewPhone("");
  }

  function updatePhone(index: number, val: string) {
    setPhones((prev) => prev.map((item, i) => (i === index ? val : item)));
  }

  function removePhone(index: number) {
    setPhones((prev) => prev.filter((_, i) => i !== index));
  }

  function restoreDefaults() {
    setPhones([...DEFAULT_PUBLIC_CONTACT.phones]);
    setEmail(DEFAULT_PUBLIC_CONTACT.email);
    setAddress(DEFAULT_PUBLIC_CONTACT.address);
    setLinks(DEFAULT_SOCIAL_LINKS.map((item) => ({ ...item })));
    setFeedback({ tone: "ok", text: "Loaded TechHub Africa default contact & social links. Click Save to publish." });
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    if (!canConfig || saving) return;
    const cleanPhones = phones.map((p) => p.trim()).filter(Boolean);
    if (!cleanPhones.length) {
      setFeedback({ tone: "err", text: "Keep at least one contact phone number." });
      return;
    }
    if (!email.trim()) {
      setFeedback({ tone: "err", text: "Enter a public contact email address." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    const ok = await onRun(
      platformConfigAction({
        supportEmail: email.trim(),
        publicContact: {
          phones: cleanPhones,
          email: email.trim(),
          address: address.trim(),
        },
        socialLinks: links,
      }),
    );
    setSaving(false);
    if (ok) {
      setFeedback({ tone: "ok", text: "Public contact details and social media platforms are now live across all public pages." });
    }
  }

  const activePreviewLinks = links.filter((item) => item.enabled !== false);

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* Public Contact Information */}
      <section className="panel space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--ink)]">Public Contact Information</h2>
            <p className="text-xs text-[var(--muted)]">
              Displayed in the website footer, Contact page, and Book a Walkthrough page.
            </p>
          </div>
          {canConfig && (
            <button type="button" className="btn ghost slim" onClick={restoreDefaults}>
              <RotateCcw size={13} /> Restore TechHub Defaults
            </button>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="field-label">
            <span className="inline-flex items-center gap-1.5">
              <Mail size={13} className="text-[var(--primary)]" /> Public Contact Email
            </span>
            <input
              className="field"
              type="email"
              required
              disabled={!canConfig}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <label className="field-label">
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={13} className="text-[var(--primary)]" /> Office Address
            </span>
            <input
              className="field"
              required
              disabled={!canConfig}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
        </div>

        <div className="space-y-2.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
            <Phone size={13} className="text-[var(--primary)]" /> Contact Phone Numbers
          </p>
          <div className="space-y-2">
            {phones.map((phone, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  className="field flex-1"
                  disabled={!canConfig}
                  value={phone}
                  onChange={(e) => updatePhone(index, e.target.value)}
                  placeholder="+233 550 425 321"
                />
                {canConfig && phones.length > 1 && (
                  <button
                    type="button"
                    className="btn ghost slim text-[var(--danger)]"
                    aria-label="Remove phone number"
                    onClick={() => removePhone(index)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {canConfig && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                className="field flex-1"
                placeholder="Add another phone number (e.g., +233 ...)"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addPhone();
                  }
                }}
              />
              <button type="button" className="btn ghost slim shrink-0" onClick={addPhone}>
                <Plus size={14} /> Add Phone
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Social Media Links with Automatic Icon Detection */}
      <section className="panel space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Share2 size={15} className="text-[var(--primary)]" />
              <h2 className="text-base font-bold text-[var(--ink)]">Social Media Platforms</h2>
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Paste any social media URL — the system automatically detects the platform (WhatsApp, Facebook, LinkedIn, YouTube, Instagram, X, TikTok, Telegram, GitHub, etc.) and displays its official clickable icon.
            </p>
          </div>
          <span className="pill ok">{activePreviewLinks.length} Active</span>
        </div>

        {/* Add New Social Media Platform */}
        {canConfig && (
          <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3.5">
            <div className="grid gap-3 sm:grid-cols-12">
              <label className="field-label sm:col-span-7">
                Social Media Profile / Channel URL
                <input
                  className="field"
                  placeholder="https://www.instagram.com/yourhandle or https://x.com/yourhandle"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addSocialLink();
                    }
                  }}
                />
              </label>
              <label className="field-label sm:col-span-3">
                Custom Label (optional)
                <input
                  className="field"
                  placeholder={detectedPreview ? detectedPreview.meta.name : "Auto-detected"}
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                />
              </label>
              <div className="flex items-end sm:col-span-2">
                <button type="button" className="btn w-full justify-center" onClick={addSocialLink}>
                  <Plus size={14} /> Add
                </button>
              </div>
            </div>

            {detectedPreview && (
              <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs">
                <span
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white"
                  style={{ background: detectedPreview.meta.color }}
                >
                  <SocialIcon platform={detectedPreview.meta.id} size={14} />
                </span>
                <span className="font-semibold text-[var(--ink)]">
                  Detected: {detectedPreview.meta.name}
                </span>
                <span className="truncate text-[var(--muted)]">{detectedPreview.url}</span>
              </div>
            )}
          </div>
        )}

        {/* Configured Social Media List */}
        {links.length === 0 ? (
          <p className="rounded-xl border border-[var(--line)] px-4 py-6 text-center text-xs text-[var(--muted)]">
            No social media platforms added yet. Paste a link above to add one.
          </p>
        ) : (
          <div className="space-y-2.5">
            {links.map((item, index) => {
              const meta = detectSocialPlatform(item.url);
              const color = socialBrandColor(item.platform ?? meta.id, item.url);
              const enabled = item.enabled !== false;
              return (
                <div
                  key={item.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 transition ${
                    enabled ? "" : "opacity-55"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white shadow-sm"
                      style={{ background: color }}
                    >
                      <SocialIcon platform={item.platform ?? meta.id} url={item.url} size={17} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[var(--ink)]">
                        {item.label || meta.name}
                      </p>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full items-center gap-1 truncate text-xs text-[var(--primary)] hover:underline"
                      >
                        <span className="truncate">{item.url}</span>
                        <ExternalLink size={11} className="shrink-0" />
                      </a>
                    </div>
                  </div>

                  {canConfig && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        className="btn ghost slim"
                        disabled={index === 0}
                        aria-label="Move up"
                        onClick={() => moveLink(index, -1)}
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn ghost slim"
                        disabled={index === links.length - 1}
                        aria-label="Move down"
                        onClick={() => moveLink(index, 1)}
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className={`btn slim ${enabled ? "ghost" : ""}`}
                        onClick={() => toggleLink(item.id)}
                      >
                        {enabled ? "Visible" : "Hidden"}
                      </button>
                      <button
                        type="button"
                        className="btn ghost slim text-[var(--danger)]"
                        aria-label={`Remove ${item.label || meta.name}`}
                        onClick={() => removeLink(item.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Live Visitor Preview */}
        <div className="rounded-2xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_55%,var(--surface))] p-3.5">
          <p className="mb-2.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
            Live Public Footer Icon Preview
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            {activePreviewLinks.map((item) => {
              const meta = detectSocialPlatform(item.url);
              const color = socialBrandColor(item.platform ?? meta.id, item.url);
              return (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={item.label || meta.name}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm transition hover:scale-105"
                  style={{ background: color }}
                >
                  <SocialIcon platform={item.platform ?? meta.id} url={item.url} size={18} />
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm ${
            feedback.tone === "ok"
              ? "border-[var(--success)]/30 bg-[var(--success)]/10 text-[var(--success)]"
              : "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]"
          }`}
        >
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {canConfig && (
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="submit" className="btn" disabled={saving}>
            <Check size={15} /> {saving ? "Publishing..." : "Save Public Contact & Social Links"}
          </button>
        </div>
      )}
    </form>
  );
}
