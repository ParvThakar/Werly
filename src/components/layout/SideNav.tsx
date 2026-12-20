import {
  Camera,
  GitCompareArrows,
  Layers,
  Library,
  type LucideIcon,
} from "lucide-react";
import { NAV_ITEMS } from "../../shared/constants/navigation";
import type { NavDestination } from "../../shared/types/navigation";

const NAV_ICONS: Record<NavDestination, LucideIcon> = {
  capture: Camera,
  library: Library,
  compare: GitCompareArrows,
  design: Layers,
};

interface SideNavProps {
  active: NavDestination;
  onSelect: (destination: NavDestination) => void;
}

export function SideNav({ active, onSelect }: SideNavProps) {
  return (
    <nav className="werly-nav" aria-label="Primary navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = NAV_ICONS[item.id];
        const isCurrent = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className="werly-nav-button"
            aria-current={isCurrent ? "page" : undefined}
            onClick={() => onSelect(item.id)}
            title={item.description}
          >
            <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
            <span className="werly-nav-label">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
