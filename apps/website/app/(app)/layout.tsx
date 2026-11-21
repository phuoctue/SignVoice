import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppSessionGuard } from "../../components/app-session-guard";
import { AppToaster } from "../../components/ui-app/sonner";
import "./app-ui.css";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function LearningLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AppSessionGuard>{children}</AppSessionGuard>
      <AppToaster />
    </>
  );
}
