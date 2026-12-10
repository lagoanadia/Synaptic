"use client";

import { useEffect } from "react";
import { isStaleDeploy, reloadForUpdate } from "@/lib/staleDeploy";

// Synaptic was updated while this page was open: any action of the old
// version fails, so the page reloads itself (once) instead of showing a
// misleading error.
export function StaleDeployReload() {
  useEffect(() => {
    const onReject = (e: PromiseRejectionEvent) => {
      if (isStaleDeploy(e.reason)) reloadForUpdate();
    };
    const onError = (e: ErrorEvent) => {
      if (isStaleDeploy(e.error ?? e.message)) reloadForUpdate();
    };
    window.addEventListener("unhandledrejection", onReject);
    window.addEventListener("error", onError);
    return () => {
      window.removeEventListener("unhandledrejection", onReject);
      window.removeEventListener("error", onError);
    };
  }, []);
  return null;
}
