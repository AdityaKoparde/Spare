import { z } from "zod";
import { CATEGORY_IDS } from "../shared/categories.js";
import { CURRENCIES } from "../shared/types.js";

export const MAX_AMOUNT_CENTS = 100_000_000;
const MONEY_PATTERN = /^\d{1,7}(?:\.\d{1,2})?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const EARLIEST_DATE = "2000-01-01";

function moneyToCents(value: string): number {
  const [whole = "0", fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
}

function isValidCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function latestAllowedDate(): string {
  // Allow one day of timezone headroom so a local "today" is never rejected.
  return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const moneySchema = z
  .string()
  .trim()
  .regex(MONEY_PATTERN, "Use an amount with up to 2 decimal places.")
  .transform(moneyToCents)
  .refine(
    (cents) => cents >= 1 && cents <= MAX_AMOUNT_CENTS,
    "Enter an amount between 0.01 and 1,000,000.00.",
  );

const nameSchema = z
  .string()
  .trim()
  .min(1, "Enter your name.")
  .max(60, "Keep your name to 60 characters or fewer.")
  .refine((value) => !CONTROL_CHARS.test(value), "Remove control characters from your name.");

const descriptionSchema = z
  .string()
  .trim()
  .min(1, "Add a short description.")
  .max(80, "Keep the description to 80 characters or fewer.")
  .refine((value) => !CONTROL_CHARS.test(value), "Remove control characters from the description.");

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email is too long.")
  .pipe(z.email("Enter a valid email address."));

const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(128, "Use 128 characters or fewer.")
  .refine((value) => value.trim().length >= 8, "Use a less predictable password.")
  .refine((value) => new Set(value).size >= 4, "Use a less predictable password.");

const spentOnSchema = z
  .string()
  .regex(DATE_PATTERN, "Use a valid date.")
  .refine(isValidCalendarDate, "Use a valid date.")
  .refine((value) => value >= EARLIEST_DATE, "Date must be in 2000 or later.")
  .refine((value) => value <= latestAllowedDate(), "Date cannot be in the future.");

const categorySchema = z.enum(CATEGORY_IDS, {
  error: "Choose a category from the list.",
});

export const registerSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z
      .string()
      .min(1, "Enter your password.")
      .max(128, "Use 128 characters or fewer."),
  })
  .strict();

export const passwordResetRequestSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const passwordResetConfirmSchema = z
  .object({
    token: z
      .string()
      .min(32, "This reset link is not valid.")
      .max(200, "This reset link is not valid.")
      .regex(/^[A-Za-z0-9_-]+$/, "This reset link is not valid."),
    password: passwordSchema,
  })
  .strict();

export const createExpenseSchema = z
  .object({
    amount: moneySchema,
    description: descriptionSchema,
    category: categorySchema,
    spentOn: spentOnSchema,
  })
  .strict();

export const updateExpenseSchema = z
  .object({
    amount: moneySchema.optional(),
    description: descriptionSchema.optional(),
    category: categorySchema.optional(),
    spentOn: spentOnSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one field to update.",
  });

export const settingsSchema = z
  .object({
    name: nameSchema.optional(),
    currency: z.enum(CURRENCIES, { error: "Choose a supported currency." }).optional(),
    monthlyBudget: moneySchema.nullable().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.name !== undefined ||
      value.currency !== undefined ||
      value.monthlyBudget !== undefined,
    { message: "Provide at least one setting to update." },
  );

export const listExpensesQuerySchema = z
  .object({
    month: z
      .string()
      .regex(MONTH_PATTERN, "Use a month in YYYY-MM format.")
      .refine((value) => {
        const year = Number(value.slice(0, 4));
        return year >= 2000 && year <= 2100;
      }, "Use a month between 2000-01 and 2100-12.")
      .optional(),
  })
  .strict();

export const expenseIdSchema = z.uuid();

export function firstValidationMessage(error: z.ZodError): {
  error: string;
  fields: Record<string, string>;
} {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    if (!fields[key]) fields[key] = issue.message;
  }
  return { error: "Check the highlighted fields and try again.", fields };
}
