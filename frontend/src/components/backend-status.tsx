"use client";

import { useEffect, useState } from "react";

import { fetchBackendHealth } from "@/lib/api";
import { Badge } from "@/lib/idk-ui";

type BackendState = "checking" | "connected" | "offline";

type BackendStatusProps = {
  onAdminOpen?: () => void;
};

export function BackendStatus({ onAdminOpen }: BackendStatusProps) {
  const [state, setState] = useState<BackendState>("checking");

  useEffect(() => {
    let cancelled = false;

    async function checkBackend() {
      try {
        const health = await fetchBackendHealth();
        if (!cancelled) {
          setState(health.status === "ok" ? "connected" : "offline");
        }
      } catch {
        if (!cancelled) {
          setState("offline");
        }
      }
    }

    void checkBackend();
    const timer = window.setInterval(() => {
      void checkBackend();
    }, 15000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const badge =
    state === "connected" ? (
      <Badge variant="success">Backend connected</Badge>
    ) : state === "offline" ? (
      <Badge variant="danger">Backend offline</Badge>
    ) : (
      <Badge variant="info">Checking backend</Badge>
    );

  if (!onAdminOpen) {
    return badge;
  }

  return (
    <button
      aria-label="Backend status"
      className="backend-status-trigger"
      onClick={onAdminOpen}
      type="button"
    >
      {badge}
    </button>
  );
}
