"use client";

import { useAppAccount } from "../../../components/app-session-guard";

export default function AppHome() {
  const { displayName } = useAppAccount();
  return <h1 data-testid="app-display-name">{displayName}</h1>;
}
