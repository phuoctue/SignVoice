"use client";

import { useT } from "../../../../lib/i18n/client";
import { AppHeaderContent } from "../../../../components/app-shell";
import { RewardsPanel } from "../../../../components/rewards";

export default function RewardsPage() {
  const c = useT("rewards");
  return <div className="account-page"><AppHeaderContent title={c("rewards")} /><RewardsPanel /></div>;
}
