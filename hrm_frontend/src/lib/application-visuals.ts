import { createElement, type ReactElement } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Boxes,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  ClipboardCheck,
  Clock3,
  Database,
  Factory,
  FileText,
  Settings,
  FlaskConical,
  Folder,
  Globe,
  GraduationCap,
  LayoutGrid,
  Mail,
  Package,
  Shield,
  ShoppingCart,
  Truck,
  UserCog,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";

/**
 * Danh sách icon và màu cho tile ứng dụng trên portal.
 * Phải khớp backend: backend/src/modules/applications/applications.visuals.ts
 * Class Tailwind để nguyên chuỗi đầy đủ để Tailwind quét được.
 */
export const APPLICATION_ICON_MAP = {
  Clock3,
  ClipboardCheck,
  Building2,
  UserCog,
  Wrench,
  Package,
  Users,
  FileText,
  Calendar,
  CalendarClock,
  Truck,
  ShoppingCart,
  Wallet,
  Shield,
  Settings,
  Factory,
  FlaskConical,
  Boxes,
  Briefcase,
  GraduationCap,
  Mail,
  Folder,
  Database,
  Globe,
  LayoutGrid,
} satisfies Record<string, LucideIcon>;

export type ApplicationIconName = keyof typeof APPLICATION_ICON_MAP;

export const APPLICATION_ICON_NAMES = Object.keys(
  APPLICATION_ICON_MAP,
) as ApplicationIconName[];

export const DEFAULT_APPLICATION_ICON: ApplicationIconName = "LayoutGrid";

export const APPLICATION_COLOR_PRESETS = {
  sky: {
    label: "Xanh da trời",
    className:
      "bg-[linear-gradient(180deg,#59BEFF_0%,#3096F4_58%,#2C72E7_100%)]",
  },
  green: {
    label: "Xanh lá",
    className:
      "bg-[linear-gradient(180deg,#64D45F_0%,#42AF4F_56%,#2D8A3A_100%)]",
  },
  orange: {
    label: "Cam",
    className:
      "bg-[linear-gradient(180deg,#FFB11D_0%,#F08D00_55%,#D66A00_100%)]",
  },
  blue: {
    label: "Xanh dương",
    className:
      "bg-[linear-gradient(180deg,#267BFF_0%,#1B59CC_60%,#1243A5_100%)]",
  },
  purple: {
    label: "Tím",
    className:
      "bg-[linear-gradient(180deg,#8B7CFF_0%,#6657D8_58%,#4638A7_100%)]",
  },
  red: {
    label: "Đỏ",
    className:
      "bg-[linear-gradient(180deg,#FF6B6B_0%,#E63946_50%,#D90429_100%)]",
  },
  teal: {
    label: "Xanh ngọc",
    className:
      "bg-[linear-gradient(180deg,#4FD1C5_0%,#26A69A_55%,#00796B_100%)]",
  },
  pink: {
    label: "Hồng",
    className:
      "bg-[linear-gradient(180deg,#FF8AC8_0%,#EC4899_55%,#BE185D_100%)]",
  },
} as const;

export type ApplicationColorName = keyof typeof APPLICATION_COLOR_PRESETS;

export const APPLICATION_COLOR_NAMES = Object.keys(
  APPLICATION_COLOR_PRESETS,
) as ApplicationColorName[];

export const DEFAULT_APPLICATION_COLOR: ApplicationColorName = "sky";

export function getApplicationIcon(name?: string | null): LucideIcon {
  if (name && name in APPLICATION_ICON_MAP) {
    return APPLICATION_ICON_MAP[name as ApplicationIconName];
  }
  return APPLICATION_ICON_MAP[DEFAULT_APPLICATION_ICON];
}

export function getApplicationColorClass(name?: string | null): string {
  if (name && name in APPLICATION_COLOR_PRESETS) {
    return APPLICATION_COLOR_PRESETS[name as ApplicationColorName].className;
  }
  return APPLICATION_COLOR_PRESETS[DEFAULT_APPLICATION_COLOR].className;
}

export function renderApplicationIcon(
  name: string | null | undefined,
  className?: string,
): ReactElement {
  const key: ApplicationIconName =
    name && name in APPLICATION_ICON_MAP
      ? (name as ApplicationIconName)
      : DEFAULT_APPLICATION_ICON;
  return createElement(APPLICATION_ICON_MAP[key], {
    className,
    strokeWidth: 2.4,
  });
}
