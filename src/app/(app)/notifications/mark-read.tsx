"use client";

import { useEffect } from "react";
import { markNotificationsReadAction } from "@/lib/actions/notifications";

/** Opening the page marks everything read; the dots stay until the next visit. */
export function MarkRead() {
  useEffect(() => {
    markNotificationsReadAction().then(() => window.dispatchEvent(new Event("ri:notifications-read")));
  }, []);
  return null;
}
