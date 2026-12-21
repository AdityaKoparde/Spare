import type { CategoryId } from "./categories";

export const CURRENCIES = ["USD", "INR", "EUR", "GBP", "CAD", "AUD", "SGD"] as const;

export type CurrencyCode = (typeof CURRENCIES)[number];

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  currency: CurrencyCode;
  monthlyBudgetCents: number | null;
}

export interface Expense {
  id: string;
  amountCents: number;
  category: CategoryId;
  description: string;
  spentOn: string;
  createdAt: number;
  updatedAt: number;
}

export interface ApiError {
  error: string;
  fields?: Record<string, string>;
}
