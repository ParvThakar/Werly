import type { NavItem } from "../types/navigation";

export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: "capture",
    label: "Capture",
    description: "Capture the active tab as a viewport or full-page snapshot.",
  },
  {
    id: "library",
    label: "Library",
    description: "Browse and manage locally saved snapshots.",
  },
  {
    id: "compare",
    label: "Compare",
    description: "Compare two saved versions visually and structurally.",
  },
  {
    id: "design",
    label: "Design",
    description: "Inspect design tokens, structure, and wireframes.",
  },
] as const;
