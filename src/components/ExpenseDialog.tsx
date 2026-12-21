import { useEffect, useState, type FormEvent } from "react";
import { CircleAlert, LoaderCircle, Plus, Check } from "lucide-react";
import type { CategoryId } from "@shared/categories";
import type { CurrencyCode, Expense } from "@shared/types";
import { useAuth } from "@/context/AuthContext";
import { api, ApiClientError, type ExpenseInput } from "@/lib/api";
import { CATEGORY_LIST, CATEGORY_META } from "@/lib/categories";
import { currentDateLocal, defaultDateForMonth } from "@/lib/date";
import { centsToInput, currencySymbol } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ExpenseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  expense: Expense | null;
  month: string;
  currency: CurrencyCode;
  onSaved: (expense: Expense, wasEditing: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

const FIELD_IDS: Record<string, string> = {
  amount: "expense-amount",
  description: "expense-description",
  category: "expense-category",
  spentOn: "expense-spentOn",
};

const MONEY_PATTERN = /^\d{1,7}(?:\.\d{1,2})?$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function ExpenseDialog({
  open,
  onOpenChange,
  expense,
  month,
  currency,
  onSaved,
  onCloseAutoFocus,
}: ExpenseDialogProps) {
  const { setUser } = useAuth();
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<CategoryId>("food");
  const [spentOn, setSpentOn] = useState(defaultDateForMonth(month));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAmount(expense ? centsToInput(expense.amountCents) : "");
    setDescription(expense?.description ?? "");
    setCategory(expense?.category ?? "food");
    setSpentOn(expense?.spentOn ?? defaultDateForMonth(month));
    setErrors({});
    setFormError(null);
    setSubmitting(false);
  }, [open, expense, month]);

  const isEditing = Boolean(expense);
  const today = currentDateLocal();

  function clearError(field: string) {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  }

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    const cleanAmount = amount.trim();
    const amountValue = Number(cleanAmount);
    if (!cleanAmount) {
      next.amount = "Enter an amount.";
    } else if (!MONEY_PATTERN.test(cleanAmount)) {
      next.amount = "Use an amount with up to 2 decimal places.";
    } else if (!Number.isFinite(amountValue) || amountValue <= 0) {
      next.amount = "Enter an amount above zero.";
    } else if (amountValue > 1_000_000) {
      next.amount = "Enter an amount up to 1,000,000.00.";
    }

    const cleanDescription = description.trim();
    if (!cleanDescription) {
      next.description = "Add a short description.";
    } else if (cleanDescription.length > 80) {
      next.description = "Keep the description to 80 characters or fewer.";
    } else if (CONTROL_CHARS.test(cleanDescription)) {
      next.description = "Remove control characters from the description.";
    }

    if (!CATEGORY_LIST.some((item) => item.id === category)) {
      next.category = "Choose a category from the list.";
    }

    if (!spentOn) {
      next.spentOn = "Pick a date.";
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn)) {
      next.spentOn = "Use a valid date.";
    } else if (spentOn < "2000-01-01") {
      next.spentOn = "Date must be in 2000 or later.";
    } else if (spentOn > today) {
      next.spentOn = "Date cannot be in the future.";
    }

    return next;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = validate();
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) {
      const firstField = Object.keys(FIELD_IDS).find((field) => nextErrors[field]);
      if (firstField) {
        requestAnimationFrame(() => document.getElementById(FIELD_IDS[firstField]!)?.focus());
      }
      return;
    }

    const input: ExpenseInput = {
      amount: amount.trim(),
      description: description.trim(),
      category,
      spentOn,
    };

    setSubmitting(true);
    try {
      const result = expense
        ? await api.expenses.update(expense.id, input)
        : await api.expenses.create(input);
      onSaved(result.expense, Boolean(expense));
      onOpenChange(false);
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.status === 401) {
          setFormError("Your session ended. Sign in again to save this expense.");
          setUser(null);
          return;
        }
        if (error.fields) setErrors(error.fields);
        setFormError(error.message);
      } else {
        setFormError("Something went wrong. Try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (submitting) return;
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit expense" : "Log an expense"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Change what needs changing. The totals update right away."
              : "Add it now and the totals update right away."}
          </DialogDescription>
        </DialogHeader>

        <form className="px-6 pb-7 sm:px-7" onSubmit={handleSubmit} noValidate>
          <div className="mt-5 space-y-4">
            <div>
              <Label htmlFor="expense-amount" className="w-full">
                Amount
                <span className="ml-auto font-mono text-[11px] text-muted">{currency}</span>
              </Label>
              <div className="relative mt-2">
                <span
                  className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-mono text-base font-medium text-muted"
                  aria-hidden="true"
                >
                  {currencySymbol(currency)}
                </span>
                <Input
                  id="expense-amount"
                  name="amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    clearError("amount");
                  }}
                  aria-invalid={Boolean(errors.amount)}
                  aria-describedby={errors.amount ? "expense-amount-error" : undefined}
                  className="money h-12 pl-12 text-lg font-semibold tracking-[-0.02em]"
                  maxLength={12}
                  required
                  autoFocus
                />
              </div>
              {errors.amount && (
                <p id="expense-amount-error" role="alert" className="mt-1.5 text-xs font-semibold text-[#b3263c]">
                  {errors.amount}
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="expense-description">What was it?</Label>
              <Input
                id="expense-description"
                name="description"
                type="text"
                autoComplete="off"
                placeholder="e.g. Late-night noodles"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  clearError("description");
                }}
                aria-invalid={Boolean(errors.description)}
                aria-describedby={
                  errors.description ? "expense-description-error" : "expense-description-hint"
                }
                className="mt-2"
                maxLength={80}
                required
              />
              {errors.description ? (
                <p
                  id="expense-description-error"
                  role="alert"
                  className="mt-1.5 text-xs font-semibold text-[#b3263c]"
                >
                  {errors.description}
                </p>
              ) : (
                <p id="expense-description-hint" className="mt-1.5 text-xs font-medium text-muted">
                  Keep it short so it is easy to scan later.
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="expense-category">Category</Label>
                <Select
                  value={category}
                  onValueChange={(value) => {
                    setCategory(value as CategoryId);
                    clearError("category");
                  }}
                >
                  <SelectTrigger
                    id="expense-category"
                    aria-invalid={Boolean(errors.category)}
                    aria-describedby={errors.category ? "expense-category-error" : undefined}
                    className="mt-2"
                  >
                    <SelectValue placeholder="Pick a category" />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_LIST.map((item) => {
                      const Icon = item.icon;
                      return (
                        <SelectItem key={item.id} value={item.id}>
                          <Icon
                            className="size-4 shrink-0"
                            style={{ color: item.color }}
                            aria-hidden="true"
                          />
                          {item.label}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
                {errors.category && (
                  <p id="expense-category-error" role="alert" className="mt-1.5 text-xs font-semibold text-[#b3263c]">
                    {errors.category}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="expense-spentOn">Date</Label>
                <Input
                  id="expense-spentOn"
                  name="spentOn"
                  type="date"
                  min="2000-01-01"
                  max={today}
                  value={spentOn}
                  onChange={(event) => {
                    setSpentOn(event.target.value);
                    clearError("spentOn");
                  }}
                  aria-invalid={Boolean(errors.spentOn)}
                  aria-describedby={errors.spentOn ? "expense-spentOn-error" : undefined}
                  className={cn("mt-2", errors.spentOn && "border-[#c8203c]")}
                  required
                />
                {errors.spentOn && (
                  <p id="expense-spentOn-error" role="alert" className="mt-1.5 text-xs font-semibold text-[#b3263c]">
                    {errors.spentOn}
                  </p>
                )}
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[10px] border-[1.5px] border-[#c8203c] bg-[#fdecef] px-4 py-3 text-sm font-semibold text-[#8c1c31]"
              >
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}
          </div>

          <DialogFooter className="mt-7">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={submitting}>
              {submitting ? (
                <>
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : isEditing ? (
                <>
                  <Check aria-hidden="true" />
                  Save changes
                </>
              ) : (
                <>
                  <Plus aria-hidden="true" />
                  Add expense
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
