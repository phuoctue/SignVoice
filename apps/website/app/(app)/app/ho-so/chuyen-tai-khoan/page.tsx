"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { profileRoute } from "../../../../../lib/app-routes";
import "../account.css";

const GuestConvert = dynamic(() => import("../../../../../components/guest-convert"));

export default function ConvertPage() {
  const { isGuest } = useAppAccount();
  const router = useRouter();
  useEffect(() => { if (!isGuest) router.replace(profileRoute.next); }, [isGuest, router]);
  return isGuest ? <GuestConvert /> : null;
}
