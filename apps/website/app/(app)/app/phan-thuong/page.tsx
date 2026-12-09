"use client";

import { AppHeaderContent } from "../../../../components/app-shell";
import { RewardsPanel } from "../../../../components/rewards";

export default function RewardsPage() {
  return <div className="account-page"><AppHeaderContent title="Phần thưởng" /><RewardsPanel /></div>;
}
