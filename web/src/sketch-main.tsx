import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SketchApp } from "./sketch/App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SketchApp />
  </StrictMode>,
);

// PWA: offline shell for the phone home-screen install (prod only)
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* offline shell is best-effort */
    });
  });
}
