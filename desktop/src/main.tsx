import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { App } from "./App";

async function boot() {
  // Outside the desktop app (design previews and tests), use a fake backend.
  if (!("__TAURI_INTERNALS__" in window)) {
    const { installMock } = await import("./mock");
    installMock(new URLSearchParams(location.search).get("screen") ?? "main");
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
void boot();
