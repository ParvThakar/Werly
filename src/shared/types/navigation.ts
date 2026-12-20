export type NavDestination = "capture" | "library" | "compare" | "design";

export interface NavItem {
  id: NavDestination;
  label: string;
  description: string;
}
