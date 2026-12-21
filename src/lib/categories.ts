import {
  BookOpen,
  BusFront,
  HeartPulse,
  House,
  PartyPopper,
  Repeat2,
  Shapes,
  ShoppingBag,
  ShoppingBasket,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { CATEGORY_LABELS, type CategoryId } from "@shared/categories";

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  color: string;
  icon: LucideIcon;
}

export const CATEGORY_META: Record<CategoryId, CategoryMeta> = {
  food: { id: "food", label: CATEGORY_LABELS.food, color: "#f0801a", icon: Utensils },
  groceries: { id: "groceries", label: CATEGORY_LABELS.groceries, color: "#74bd1f", icon: ShoppingBasket },
  transport: { id: "transport", label: CATEGORY_LABELS.transport, color: "#2d8fe0", icon: BusFront },
  housing: { id: "housing", label: CATEGORY_LABELS.housing, color: "#7b3ff2", icon: House },
  study: { id: "study", label: CATEGORY_LABELS.study, color: "#d9a300", icon: BookOpen },
  fun: { id: "fun", label: CATEGORY_LABELS.fun, color: "#e5487b", icon: PartyPopper },
  subscriptions: {
    id: "subscriptions",
    label: CATEGORY_LABELS.subscriptions,
    color: "#a56be8",
    icon: Repeat2,
  },
  health: { id: "health", label: CATEGORY_LABELS.health, color: "#14a08c", icon: HeartPulse },
  shopping: { id: "shopping", label: CATEGORY_LABELS.shopping, color: "#e2664d", icon: ShoppingBag },
  other: { id: "other", label: CATEGORY_LABELS.other, color: "#8b83a0", icon: Shapes },
};

export const CATEGORY_LIST = Object.values(CATEGORY_META);

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const value = clean.length === 3
    ? clean.split("").map((char) => char + char).join("")
    : clean;
  const number = Number.parseInt(value, 16);
  const red = (number >> 16) & 255;
  const green = (number >> 8) & 255;
  const blue = number & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}
