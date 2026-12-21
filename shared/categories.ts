export const CATEGORY_IDS = [
  "food",
  "groceries",
  "transport",
  "housing",
  "study",
  "fun",
  "subscriptions",
  "health",
  "shopping",
  "other",
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  food: "Food & drink",
  groceries: "Groceries",
  transport: "Transport",
  housing: "Rent & bills",
  study: "Books & supplies",
  fun: "Going out",
  subscriptions: "Subscriptions",
  health: "Health",
  shopping: "Shopping",
  other: "Other",
};

export const CATEGORIES = CATEGORY_IDS.map((id) => ({
  id,
  label: CATEGORY_LABELS[id],
}));
