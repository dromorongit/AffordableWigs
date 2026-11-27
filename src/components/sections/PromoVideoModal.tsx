"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useCart } from "@/context/CartContext";

// Christmas promo video popup (home page only).
//
// To remove it after the sale:
//   1. delete this file
//   2. delete the <PromoVideoModal /> line in src/app/page.tsx
//   3. delete public/videos/xmaspromo.mp4
//   4. (optional) drop the "/videos/" entry in src/middleware.ts
const VIDEO_SRC = "/videos/xmaspromo.mp4";
const STORAGE_KEY = "xmasPromoClosedAt";
const RESHOW_MS = 3 * 60 * 1000;
const SCROLL_TRIGGER_PX = 300;

function readClosedAt(): number | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function writeClosedAt(timestamp: number) {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(timestamp));
  } catch {
    // Storage unavailable (private mode, disabled cookies) - in-memory only.
  }
}

export function PromoVideoModal() {
  const [isOpen, setIsOpen] = useState(false);
  const { isCartOpen } = useCart();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const reopenTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armScrollTrigger = useRef<(() => void) | null>(null);
  const openRef = useRef(false);
  const cartOpenRef = useRef(isCartOpen);

  useEffect(() => {
    cartOpenRef.current = isCartOpen;
  }, [isCartOpen]);

  const clearReopenTimer = useCallback(() => {
    if (reopenTimer.current) {
      clearTimeout(reopenTimer.current);
      reopenTimer.current = null;
    }
  }, []);

  const open = useCallback(() => {
    if (openRef.current || cartOpenRef.current) return;
    openRef.current = true;
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    videoRef.current?.pause();
    openRef.current = false;
    setIsOpen(false);
    writeClosedAt(Date.now());
    clearReopenTimer();
    // Still on the page: re-arm the scroll trigger after the cooldown.
    reopenTimer.current = setTimeout(() => {
      armScrollTrigger.current?.();
    }, RESHOW_MS);
  }, [clearReopenTimer]);

  // Scroll trigger + cooldown restore from localStorage.
  useEffect(() => {
    const checkScroll = () => {
      if (openRef.current) return;
      if (window.scrollY > SCROLL_TRIGGER_PX) {
        window.removeEventListener("scroll", checkScroll);
        open();
      }
    };

    armScrollTrigger.current = () => {
      if (openRef.current) return;
      window.addEventListener("scroll", checkScroll, { passive: true });
      checkScroll();
    };

    const closedAt = readClosedAt();
    if (closedAt === null) {
      armScrollTrigger.current();
    } else {
      const remaining = RESHOW_MS - (Date.now() - closedAt);
      if (remaining <= 0) {
        armScrollTrigger.current();
      } else {
        reopenTimer.current = setTimeout(() => {
          armScrollTrigger.current?.();
        }, remaining);
      }
    }

    return () => {
      window.removeEventListener("scroll", checkScroll);
      clearReopenTimer();
      armScrollTrigger.current = null;
    };
  }, [open, clearReopenTimer]);

  // Never sit on top of the cart drawer.
  useEffect(() => {
    if (isCartOpen && openRef.current) close();
  }, [isCartOpen, close]);

  // Scroll lock, focus trap, Escape, focus restore.
  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button, [href], video, [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable || focusable.length === 0) return;

      const items = Array.from(focusable).filter(
        (node) => !node.hasAttribute("disabled")
      );
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    const focusTimer = setTimeout(() => {
      dialogRef.current
        ?.querySelector<HTMLElement>('[aria-label="Close video"]')
        ?.focus();
    }, 0);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [isOpen, close]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
      onClick={close}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Christmas promo video"
        className="relative max-w-[90vw]"
        onClick={(event) => event.stopPropagation()}
      >
        <video
          ref={videoRef}
          src={VIDEO_SRC}
          muted
          playsInline
          autoPlay
          controls
          preload="none"
          onError={close}
          className="block h-auto w-auto max-h-[80vh] max-w-[90vw] rounded-premium-lg bg-black"
        />
        <button
          type="button"
          onClick={close}
          aria-label="Close video"
          className="absolute -right-3 -top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white text-text-primary shadow-lg transition-colors hover:bg-primary hover:text-white md:-right-2 md:-top-2"
        >
          <svg
            className="h-6 w-6"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
        <p className="mt-2 text-center text-xs text-white/80">
          Starts muted — use the speaker control for sound.
        </p>
      </div>
    </div>
  );
}