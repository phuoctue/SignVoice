"use client";

import { useEffect } from "react";
import { watchLearningSession } from "../lib/auth-session";

export function SessionLearningReconciler() {
  useEffect(watchLearningSession, []);
  return null;
}
