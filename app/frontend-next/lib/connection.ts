"use client";

import { useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";

export function isOnline() {
  return onlineManager.isOnline();
}

export function useOnline() {
  return useSyncExternalStore(onlineManager.subscribe, isOnline, () => true);
}
