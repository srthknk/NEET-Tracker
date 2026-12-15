"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker
        .register("/sw.js")
        .then(async (registration) => {
          const subscription =
            await registration.pushManager.getSubscription();
          await subscription?.unsubscribe();
        })
        .catch((error: unknown) =>
          console.error("Service worker setup failed:", error),
        );
    }
  }, []);

  return null;
}
