"use client";

import { useEffect } from "react";

/** The customer app's own worker, scoped to /book/ so it never touches the staff app. */
export function BookServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/book/sw.js", { scope: "/book/" }).catch(() => {});
  }, []);
  return null;
}
