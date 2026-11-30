import { StrictMode, startTransition } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { StartClient } from "@tanstack/react-start/client";
import { getRouter } from "./router";

declare global {
  interface Window {
    $_TSR?: unknown;
    __SAFEBOX_SPA__?: boolean;
    Capacitor?: unknown;
    androidBridge?: unknown;
  }
}

if (typeof window !== "undefined" && window.$_TSR) {
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <StartClient />
      </StrictMode>,
    );
  });
} else {
  window.__SAFEBOX_SPA__ = true;
  if ("serviceWorker" in navigator && !window.Capacitor && !window.androidBridge) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    });
  }
  const rootEl = document.getElementById("root") ?? document.body;
  const router = getRouter();
  createRoot(rootEl).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
