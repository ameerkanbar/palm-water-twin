"use client";

import type { ReactNode } from "react";
import { useAuth } from "./AuthProvider";

/**
 * Shows its children only to a signed-in account. Nothing shows until the
 * saved session has been read, so a page never flashes the wrong button.
 */
export function SignedIn({ children }: { children: ReactNode }) {
  const { ready, user } = useAuth();
  return ready && user ? children : null;
}

/** Shows its children only when nobody is signed in. */
export function SignedOut({ children }: { children: ReactNode }) {
  const { ready, user } = useAuth();
  return ready && !user ? children : null;
}
