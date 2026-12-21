import { useEffect, useState, type FormEvent } from "react";
import { CircleAlert, LoaderCircle, Save } from "lucide-react";
import { CURRENCIES, type CurrencyCode } from "@shared/types";
import { useAuth } from "@/context/AuthContext";
import { api, ApiClientError } from "@/lib/api";
import { centsToInput, currencySymbol } from "@/lib/format";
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
import { toast } from "sonner";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

const CURRENCY_NAMES: Record<CurrencyCode, string> = {
  USD: "US dollar",
  INR: "Indian rupee",
  EUR: "Euro",
  GBP: "British pound",
  CAD: "Canadian dollar",
  AUD: "Australian dollar",
  SGD: "Singapore dollar",
};

const MONEY_PATTERN = /^\d{1,7}(?:\.\d{1,2})?$/;
const FIELD_IDS: Record<string, string> = {
  name: "settings-name",
  currency: "settings-currency",
  monthlyBudget: "settings-budget",
};

export function SettingsDialog({ open, onOpenChange, onCloseAutoFocus }: SettingsDialogProps) {
  const { user, setUser } = useAuth();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("USD");
  const [budget, setBudget] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !user) return;
    setName(user.name);
    setCurrency(user.currency);
    setBudget(user.monthlyBudgetCents === null ? "" : centsToInput(user.monthlyBudgetCents));
    setErrors({});
    setFormError(null);
    setSubmitting(false);
  }, [open, user]);

  if (!user) return null;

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
    if (!name.trim()) {
      next.name = "Enter your name.";
    } else if (name.trim().length > 60) {
      next.name = "Keep your name to 60 characters or fewer.";
    }

    const cleanBudget = budget.trim();
    if (cleanBudget) {
      const budgetValue = Number(cleanBudget);
      if (!MONEY_PATTERN.test(cleanBudget)) {
        next.monthlyBudget = "Use an amount with up to 2 decimal places.";
      } else if (!Number.isFinite(budgetValue) || budgetValue <= 0) {
        next.monthlyBudget = "Enter an amount above zero, or leave it blank.";
      } else if (budgetValue > 1_000_000) {
        next.monthlyBudget = "Enter an amount up to 1,000,000.00.";
      }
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

    setSubmitting(true);
    try {
      const cleanBudget = budget.trim();
      const result = await api.settings.update({
        name: name.trim(),
        currency,
        monthlyBudget: cleanBudget === "" ? null : cleanBudget,
      });
      setUser(result.user);
      toast.success("Settings saved.");
      onOpenChange(false);
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.status === 401) {
          setFormError("Your session ended. Sign in again to update your settings.");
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
          <DialogTitle>Your settings</DialogTitle>
          <DialogDescription>
            Set your name, currency, and the monthly budget you want to stay under.
          </DialogDescription>
        </DialogHeader>

        <form className="px-6 pb-7 sm:px-7" onSubmit={handleSubmit} noValidate>
          <div className="mt-5 space-y-4">
            <div>
              <Label htmlFor="settings-name">Name</Label>
              <Input
                id="settings-name"
                name="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  clearError("name");
                }}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? "settings-name-error" : undefined}
                className="mt-2"
                maxLength={60}
                required
              />
              {errors.name && (
                <p id="settings-name-error" role="alert" className="mt-1.5 text-xs font-semibold text-[#b3263c]">
                  {errors.name}
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="settings-currency">Currency</Label>
              <Select
                value={currency}
                onValueChange={(value) => {
                  setCurrency(value as CurrencyCode);
                  clearError("currency");
                }}
              >
                <SelectTrigger
                  id="settings-currency"
                  aria-invalid={Boolean(errors.currency)}
                  aria-describedby={errors.currency ? "settings-currency-error" : "settings-currency-hint"}
                  className="mt-2"
                >
                  <SelectValue placeholder="Pick a currency" />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((code) => (
                    <SelectItem key={code} value={code}>
                      <span className="font-mono font-semibold">{code}</span>
                      <span>{CURRENCY_NAMES[code]}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.currency ? (
                <p id="settings-currency-error" role="alert" className="mt-1.5 text-xs font-semibold text-[#b3263c]">
                  {errors.currency}
                </p>
              ) : (
                <p id="settings-currency-hint" className="mt-1.5 text-xs font-medium text-muted">
                  Changes the symbol only. Spare does not convert amounts.
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="settings-budget" className="w-full">
                Monthly budget
                <span className="ml-auto font-mono text-[11px] text-muted">optional</span>
              </Label>
              <div className="relative mt-2">
                <span
                  className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-mono text-base font-medium text-muted"
                  aria-hidden="true"
                >
                  {currencySymbol(currency)}
                </span>
                <Input
                  id="settings-budget"
                  name="monthlyBudget"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="e.g. 600"
                  value={budget}
                  onChange={(event) => {
                    setBudget(event.target.value);
                    clearError("monthlyBudget");
                  }}
                  aria-invalid={Boolean(errors.monthlyBudget)}
                  aria-describedby={
                    errors.monthlyBudget ? "settings-budget-error" : "settings-budget-hint"
                  }
                  className="money h-12 pl-12 text-lg font-semibold tracking-[-0.02em]"
                  maxLength={12}
                />
              </div>
              {errors.monthlyBudget ? (
                <p id="settings-budget-error" role="alert" className="mt-1.5 text-xs font-semibold text-[#b3263c]">
                  {errors.monthlyBudget}
                </p>
              ) : (
                <p id="settings-budget-hint" className="mt-1.5 text-xs font-medium text-muted">
                  Leave it blank to remove your budget. You can change it any time.
                </p>
              )}
            </div>

            <div className="rounded-[10px] border-[1.5px] border-ink/15 bg-white px-4 py-3 text-xs font-medium text-muted">
              Signed in as <span className="break-all text-ink">{user.email}</span>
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
              ) : (
                <>
                  <Save aria-hidden="true" />
                  Save settings
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
