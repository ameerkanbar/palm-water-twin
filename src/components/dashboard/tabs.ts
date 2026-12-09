/** The control panel's sections, in menu order. Which ones an account sees depends on its role. */
export const ALL_TABS = ["home", "requests", "land", "overview", "plots", "team", "job"] as const;
export type Tab = (typeof ALL_TABS)[number];

/** Super admins get every section; admins only review requests. */
export const tabsFor = (isSuperAdmin: boolean): Tab[] => (isSuperAdmin ? [...ALL_TABS] : ["requests"]);

/** The open section: the one in the URL (?tab=) if this account may see it, else its first. */
export const currentTab = (asked: string | null, tabs: Tab[]): Tab =>
  asked && (tabs as string[]).includes(asked) ? (asked as Tab) : tabs[0];
