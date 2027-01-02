"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useWorkspace } from "@/components/workspace/state";

export type RowMenuItem =
  | {
      label: string;
      icon?: ReactNode;
      danger?: boolean;
      onClick: () => void;
      href?: never;
    }
  | {
      label: string;
      icon?: ReactNode;
      danger?: boolean;
      href: string;
      onClick?: never;
    };

type MenuCoords = {
  top: number;
  left: number;
  width: number;
};

export function RowActionMenu({
  label,
  trigger,
  items,
  triggerClassName = "grid h-8 w-8 place-items-center rounded-lg text-[var(--ink)] transition hover:bg-[#0E7A40]/10",
  menuWidth = 188,
}: {
  label: string;
  trigger: ReactNode;
  items: RowMenuItem[];
  triggerClassName?: string;
  menuWidth?: number;
}) {
  const { mode } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const estimatedHeight = menuRef.current?.offsetHeight || items.length * 40 + 16;
    const gap = 6;
    const pad = 12;

    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estimatedHeight + gap && rect.top > estimatedHeight + gap;

    let left = rect.right - menuWidth;
    if (left < pad) left = Math.max(pad, rect.left);
    if (left + menuWidth > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - pad - menuWidth);
    }

    const top = openUp
      ? Math.max(pad, rect.top - estimatedHeight - gap)
      : Math.min(window.innerHeight - pad - estimatedHeight, rect.bottom + gap);

    setCoords({ top, left, width: menuWidth });
  }, [items.length, menuWidth]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      const target = event.target as Node | null;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onReposition() {
      updatePosition();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open, updatePosition]);

  const isDark = mode === "dark";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        {trigger}
      </button>

      {mounted &&
        open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              zIndex: 150,
              background: isDark ? "#0F271B" : "#FFFFFF",
              color: isDark ? "#F1F8F4" : "#10241A",
              border: isDark ? "1px solid rgba(110, 231, 183, 0.22)" : "1px solid #CFE3D7",
              boxShadow: isDark
                ? "0 20px 48px rgba(0, 0, 0, 0.55)"
                : "0 18px 42px -10px rgba(9, 79, 42, 0.22), 0 4px 12px rgba(15, 23, 42, 0.08)",
            }}
            className="rounded-2xl p-1.5"
            onClick={(event) => event.stopPropagation()}
          >
            {items.map((item) => {
              const itemClasses = `flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[0.83rem] font-semibold transition ${
                item.danger
                  ? isDark
                    ? "text-[#F87171] hover:bg-red-500/15"
                    : "text-[#DC2626] hover:bg-red-50"
                  : isDark
                    ? "text-[#ECFDF5] hover:bg-[#0E7A40]/25"
                    : "text-[#10241A] hover:bg-[#EAF6EF] hover:text-[#094F2A]"
              }`;

              if ("href" in item && item.href) {
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    role="menuitem"
                    className={itemClasses}
                    onClick={() => setOpen(false)}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </Link>
                );
              }

              return (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  className={itemClasses}
                  onClick={() => {
                    setOpen(false);
                    item.onClick?.();
                  }}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
