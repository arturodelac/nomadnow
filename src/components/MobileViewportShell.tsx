"use client";

import { useEffect, useRef } from "react";

/**
 * Keeps the mobile PWA shell locked to the live visualViewport so the iOS
 * soft keyboard shrinks the flex layout instead of pushing the header off-screen.
 */
export function MobileViewportShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const shellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;

    const vv = window.visualViewport;
    if (!vv) return;

    const sync = () => {
      // Only manage mobile full-screen layout (< 640px)
      if (window.innerWidth >= 640) {
        el.style.height = "";
        el.style.top = "";
        document.documentElement.classList.remove("keyboard-open");
        return;
      }

      const keyboardOpen = window.innerHeight - vv.height > 120;
      document.documentElement.classList.toggle("keyboard-open", keyboardOpen);

      if (keyboardOpen) {
        el.style.height = `${vv.height}px`;
        el.style.top = `${vv.offsetTop}px`;
      } else {
        el.style.height = "";
        el.style.top = "";
      }
    };

    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);

    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      document.documentElement.classList.remove("keyboard-open");
    };
  }, []);

  return (
    <div
      ref={shellRef}
      className="fixed inset-0 sm:static sm:min-h-dvh w-full flex justify-center sm:py-4"
    >
      <div className="relative w-full h-full sm:max-w-[430px] sm:h-[min(860px,calc(100dvh-2rem))] bg-[#4A82A0] sm:rounded-[34px] sm:shadow-2xl overflow-hidden flex flex-col">
        {children}
      </div>
    </div>
  );
}
