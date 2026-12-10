"use client";

import { useEffect, useRef } from "react";

/**
 * Keeps the mobile PWA shell locked to the live visualViewport so the iOS
 * standalone keyboard shrinks the flex layout cleanly instead of panning
 * the header off-screen or leaving dead space on dismiss.
 */
export function MobileViewportShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const maxHeightRef = useRef<number>(0);

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;

    const vv = window.visualViewport;
    if (!vv) return;

    const sync = () => {
      if (window.innerWidth >= 640) {
        el.style.height = "";
        el.style.top = "";
        document.documentElement.classList.remove("keyboard-open");
        return;
      }

      if (vv.height > maxHeightRef.current) {
        maxHeightRef.current = vv.height;
      }

      const keyboardOpen = maxHeightRef.current - vv.height > 100;
      document.documentElement.classList.toggle("keyboard-open", keyboardOpen);

      el.style.height = `${vv.height}px`;
      el.style.top = `${vv.offsetTop}px`;

      if (vv.offsetTop > 0 || window.scrollY > 0) {
        window.scrollTo(0, 0);
      }
    };

    const isInput = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    };

    const onFocusIn = (e: FocusEvent) => {
      if (!isInput(e.target) || window.innerWidth >= 640) return;
      sync();
      setTimeout(sync, 100);
      setTimeout(sync, 300);
    };

    const onFocusOut = (e: FocusEvent) => {
      if (!isInput(e.target) || window.innerWidth >= 640) return;
      setTimeout(() => {
        window.scrollTo(0, 0);
        el.style.top = "0px";
        sync();
      }, 120);
    };

    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);

    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.documentElement.classList.remove("keyboard-open");
    };
  }, []);

  return (
    <div
      ref={shellRef}
      className="fixed top-0 left-0 right-0 h-full sm:static sm:min-h-dvh w-full flex justify-center sm:py-4"
    >
      <div className="relative w-full h-full sm:max-w-[430px] sm:h-[min(860px,calc(100dvh-2rem))] bg-[#C6CDD1] dark:bg-[#435A66] sm:rounded-[34px] sm:shadow-2xl overflow-hidden flex flex-col">
        {children}
      </div>
    </div>
  );
}
