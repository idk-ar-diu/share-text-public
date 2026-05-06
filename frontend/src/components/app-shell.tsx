"use client";

import { ToastProvider } from "@/lib/idk-ui";
import type { ReactNode } from "react";

type AppShellProps = {
  children: ReactNode;
};

export function AppShell({ children }: AppShellProps) {
  return <ToastProvider>{children}</ToastProvider>;
}
