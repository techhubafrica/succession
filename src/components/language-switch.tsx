"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Globe } from "lucide-react";
import type { Locale } from "@/lib/i18n";

const OPTIONS: { id: Locale; label: string; short: string }[] = [
  { id: "en", label: "English", short: "EN" },
  { id: "fr", label: "Français", short: "FR" },
  { id: "es", label: "Español", short: "ES" },
  { id: "pt", label: "Português", short: "PT" },
  { id: "de", label: "Deutsch", short: "DE" },
  { id: "ar", label: "العربية", short: "AR" },
  { id: "sw", label: "Kiswahili", short: "SW" },
  { id: "ha", label: "Hausa", short: "HA" },
  { id: "yo", label: "Yorùbá", short: "YO" },
  { id: "zh", label: "中文", short: "ZH" },
];

export function LanguageSwitch({
  locale,
  onChange,
  label = "Language",
}: {
  locale: Locale;
  onChange: (locale: Locale) => void;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState({ top: 0, right: 0 });
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const host = useRef<HTMLElement | null>(null);

  function place() {
    host.current = (root.current?.closest(".studio, [data-mode]") as HTMLElement | null) ?? document.body;
    const rect = root.current?.getBoundingClientRect();
    if (!rect) return;
    const menuWidth = 208;
    const maxRight = Math.max(12, window.innerWidth - menuWidth - 12);
    const right = Math.max(12, Math.min(window.innerWidth - rect.right, maxRight));
    setBox({ top: Math.min(rect.bottom + 8, window.innerHeight - 180), right });
  }

  useEffect(() => {
    if (!open) return;
    function onDoc(event: PointerEvent) {
      const node = event.target as Node;
      if (root.current?.contains(node) || menu.current?.contains(node)) return;
      setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  const current = OPTIONS.find((item) => item.id === locale) ?? OPTIONS[0];

  return (
    <div className="lang" ref={root} data-lang-menu="true">
      <button
        type="button"
        className="lang-btn"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (!open) place();
          setOpen((value) => !value);
        }}
      >
        <Globe size={15} />
        <span>{current.short}</span>
        <ChevronDown size={14} className={open ? "lang-chev on" : "lang-chev"} />
      </button>
      {open && host.current && createPortal(
        <ul
          ref={menu}
          data-lang-menu="true"
          className="lang-menu lang-menu-fixed max-h-[65dvh] overflow-y-auto"
          role="listbox"
          aria-label={label}
          style={{ top: box.top, right: box.right, zIndex: 9999 }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {OPTIONS.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                role="option"
                aria-selected={item.id === locale}
                className={item.id === locale ? "lang-option on" : "lang-option"}
                onClick={() => {
                  onChange(item.id);
                  setOpen(false);
                }}
              >
                <span>{item.label}</span>
                <span className="lang-short">{item.short}</span>
                {item.id === locale && <Check size={14} />}
              </button>
            </li>
          ))}
        </ul>,
        host.current,
      )}
    </div>
  );
}
