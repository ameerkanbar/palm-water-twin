/**
 * Ready-made accounts for trying the system, one per kind of account, shown
 * as buttons on the login page. They come from NEXT_PUBLIC_DEMO_* settings
 * (.env.local, Vercel), never from this repository. A button shows only when
 * both its email and password are set, so a site without them has none.
 *
 * Anything NEXT_PUBLIC_ reaches the browser: set these only where anyone who
 * opens the site may sign in with them.
 */

export type DemoKind = "superAdmin" | "admin" | "user";

export type DemoAccount = { kind: DemoKind; email: string; password: string };

const account = (kind: DemoKind, email?: string, password?: string): DemoAccount[] =>
  email && password ? [{ kind, email, password }] : [];

// Each setting is read by its full name, so Next.js can put it in the browser bundle.
export const DEMO_ACCOUNTS: DemoAccount[] = [
  ...account("superAdmin", process.env.NEXT_PUBLIC_DEMO_SUPER_ADMIN_EMAIL, process.env.NEXT_PUBLIC_DEMO_SUPER_ADMIN_PASSWORD),
  ...account("admin", process.env.NEXT_PUBLIC_DEMO_ADMIN_EMAIL, process.env.NEXT_PUBLIC_DEMO_ADMIN_PASSWORD),
  ...account("user", process.env.NEXT_PUBLIC_DEMO_USER_EMAIL, process.env.NEXT_PUBLIC_DEMO_USER_PASSWORD),
];
