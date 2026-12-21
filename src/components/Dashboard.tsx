import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Lightbulb,
  LoaderCircle,
  LogOut,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import type { CategoryId } from "@shared/categories";
import type { Expense } from "@shared/types";
import { BrandMark } from "@/components/BrandMark";
import { DailyPulse } from "@/components/charts/DailyPulse";
import { DonutChart } from "@/components/charts/DonutChart";
import { ExpenseDialog } from "@/components/ExpenseDialog";
import { SettingsDialog } from "@/components/SettingsDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/AuthContext";
import { useCountUp } from "@/hooks/useCountUp";
import { api, ApiClientError } from "@/lib/api";
import { CATEGORY_LIST, CATEGORY_META } from "@/lib/categories";
import {
  currentMonthLocal,
  daysInMonth,
  daysLeftInMonth,
  elapsedDaysInMonth,
  formatExpenseDay,
  monthLabel,
  shiftMonth,
} from "@/lib/date";
import { formatDaysLeft, formatMoney, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

interface CategoryStat {
  id: CategoryId;
  label: string;
  color: string;
  icon: LucideIcon;
  cents: number;
  count: number;
  share: number;
}

type CategoryFilter = "all" | CategoryId;

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading your ledger">
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-[14px] border-[1.5px] border-ink/10 bg-violet/15 p-6 lg:col-span-7">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="mt-5 h-14 w-60 max-w-full" />
          <Skeleton className="mt-6 h-28 w-full" />
        </div>
        <div className="rounded-[14px] border-[1.5px] border-ink/10 bg-lime/25 p-6 lg:col-span-5">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="mt-5 h-9 w-3/4" />
          <Skeleton className="mt-5 h-24 w-full" />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-[14px] border-[1.5px] border-ink/10 p-6 lg:col-span-5">
          <Skeleton className="h-3.5 w-24" />
          <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row">
            <Skeleton className="size-36 shrink-0 rounded-full" />
            <div className="w-full flex-1 space-y-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-3/4" />
            </div>
          </div>
        </div>
        <div className="rounded-[14px] border-[1.5px] border-ink/10 p-6 lg:col-span-4">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="mt-5 h-40 w-full" />
        </div>
        <div className="rounded-[14px] border-[1.5px] border-ink/10 p-6 lg:col-span-3">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="mt-5 h-36 w-full" />
        </div>
      </div>
      <div className="rounded-[14px] border-[1.5px] border-ink/10 p-6">
        <Skeleton className="h-6 w-52 max-w-full" />
        <div className="mt-5 space-y-3">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-14 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();

  const currentMonth = currentMonthLocal();
  const [month, setMonth] = useState(currentMonth);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const [fetching, setFetching] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");

  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    setFetching(true);
    setLoadError(null);

    api.expenses
      .list(month, controller.signal)
      .then((result) => {
        setExpenses(result.expenses);
        setLoadedMonth(result.month);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (error instanceof ApiClientError && error.status === 401) {
          setUser(null);
          navigate("/auth", { replace: true });
          return;
        }
        setLoadError(
          error instanceof Error ? error.message : "Could not load your ledger. Try again.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setFetching(false);
      });

    return () => controller.abort();
  }, [month, reloadToken, navigate, setUser, user]);

  const refresh = () => setReloadToken((token) => token + 1);

  const stats = useMemo(() => {
    const totalCents = expenses.reduce((sum, expense) => sum + expense.amountCents, 0);

    const categoryMap = new Map<CategoryId, { cents: number; count: number }>();
    for (const expense of expenses) {
      const current = categoryMap.get(expense.category) ?? { cents: 0, count: 0 };
      current.cents += expense.amountCents;
      current.count += 1;
      categoryMap.set(expense.category, current);
    }

    const byCategory: CategoryStat[] = Array.from(categoryMap.entries())
      .map(([id, value]) => {
        const meta = CATEGORY_META[id];
        return {
          id,
          label: meta.label,
          color: meta.color,
          icon: meta.icon,
          cents: value.cents,
          count: value.count,
          share: totalCents > 0 ? value.cents / totalCents : 0,
        };
      })
      .sort((a, b) => b.cents - a.cents);

    const totalDays = daysInMonth(month);
    const daily = Array.from({ length: totalDays }, (_, index) => ({
      day: index + 1,
      cents: 0,
    }));
    for (const expense of expenses) {
      const day = Number(expense.spentOn.slice(8, 10));
      const entry = daily[day - 1];
      if (entry) entry.cents += expense.amountCents;
    }

    const elapsedDays = elapsedDaysInMonth(month);
    const activeDaily = daily.slice(0, elapsedDays);
    const noSpendDays = activeDaily.filter((entry) => entry.cents === 0).length;
    const spentDays = activeDaily.filter((entry) => entry.cents > 0).length;
    const dailyAverageCents = elapsedDays > 0 ? Math.round(totalCents / elapsedDays) : 0;

    let peakDay = 1;
    let peakCents = 0;
    for (const entry of activeDaily) {
      if (entry.cents > peakCents) {
        peakCents = entry.cents;
        peakDay = entry.day;
      }
    }
    const maxDaily = activeDaily.reduce((max, entry) => Math.max(max, entry.cents), 0);

    const largestExpense = expenses.reduce<Expense | null>(
      (largest, expense) =>
        !largest || expense.amountCents > largest.amountCents ? expense : largest,
      null,
    );

    const budgetCents = user?.monthlyBudgetCents ?? null;
    const budgetShare = budgetCents !== null && budgetCents > 0 ? totalCents / budgetCents : null;
    const remainingCents = budgetCents !== null ? budgetCents - totalCents : null;
    const daysLeft = daysLeftInMonth(month);

    return {
      totalCents,
      count: expenses.length,
      byCategory,
      top: byCategory[0] ?? null,
      totalDays,
      daily,
      elapsedDays,
      noSpendDays,
      spentDays,
      dailyAverageCents,
      peakDay,
      peakCents,
      maxDaily,
      largestExpense,
      budgetCents,
      budgetShare,
      remainingCents,
      daysLeft,
    };
  }, [expenses, month, user?.monthlyBudgetCents]);

  const filteredExpenses = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return expenses.filter((expense) => {
      if (categoryFilter !== "all" && expense.category !== categoryFilter) return false;
      if (!needle) return true;
      const meta = CATEGORY_META[expense.category];
      return (
        expense.description.toLowerCase().includes(needle) ||
        meta.label.toLowerCase().includes(needle)
      );
    });
  }, [expenses, query, categoryFilter]);

  if (!user) return null;

  const currency = user.currency;
  const animatedTotal = useCountUp(stats.totalCents, 750, loadedMonth ?? "loading");
  const showSkeleton = fetching && loadedMonth !== month;
  const isCurrentMonth = month === currentMonth;
  const isFiltering = query.trim() !== "" || categoryFilter !== "all";
  const firstName = user.name.trim().split(/\s+/)[0] || "there";
  const canGoPrevious = month > "2000-01";
  const canGoNext = month < currentMonth;
  const overBudget = stats.remainingCents !== null && stats.remainingCents < 0;
  const budgetPercent =
    stats.budgetShare !== null ? Math.min(100, Math.max(0, stats.budgetShare * 100)) : 0;
  const budgetBarColor = overBudget ? "#d72645" : budgetPercent >= 80 ? "#ff9233" : "#7b3ff2";

  const subline = showSkeleton
    ? "Pulling your ledger together…"
    : stats.count === 0
      ? `Nothing logged in ${monthLabel(month)} yet. Add your first expense to see the picture.`
      : `Here is where your money went in ${monthLabel(month)}.`;

  const top = stats.top;
  let insight = "";
  if (top) {
    if (stats.budgetCents !== null && stats.remainingCents !== null) {
      if (stats.remainingCents >= 0) {
        insight = `${formatPercent(stats.remainingCents / stats.budgetCents)} of your budget is still free${
          stats.daysLeft > 0 ? `, with ${formatDaysLeft(stats.daysLeft)} to go.` : "."
        }`;
      } else {
        insight = `You are ${formatMoney(Math.abs(stats.remainingCents), currency)} over budget. Trimming ${top.label.toLowerCase()} is the quickest lever.`;
      }
    } else if (top.share >= 0.5) {
      insight = `${top.label} alone is ${formatPercent(top.share)} of everything you logged. Worth a look.`;
    } else {
      insight = "Three categories tell most of this month's story. The full split is right below.";
    }
  }

  const donutSlices =
    stats.byCategory.length > 6
      ? [
          ...stats.byCategory.slice(0, 5).map((category) => ({
            key: category.id,
            label: category.label,
            value: category.cents,
            color: category.color,
          })),
          {
            key: "everything-else",
            label: "Everything else",
            value: stats.byCategory
              .slice(5)
              .reduce((sum, category) => sum + category.cents, 0),
            color: CATEGORY_META.other.color,
          },
        ]
      : stats.byCategory.map((category) => ({
          key: category.id,
          label: category.label,
          value: category.cents,
          color: category.color,
        }));

  const donutAriaLabel =
    donutSlices.length > 0 && stats.totalCents > 0
      ? `${formatMoney(stats.totalCents, currency)} across ${stats.byCategory.length} categories: ${donutSlices
          .map(
            (slice) =>
              `${slice.label} ${formatPercent(slice.value / stats.totalCents)}`,
          )
          .join(", ")}.`
      : "No spending recorded for this month yet.";

  function changeMonth(nextMonth: string) {
    if (nextMonth < "2000-01" || nextMonth > currentMonth) return;
    setMonth(nextMonth);
    setQuery("");
    setCategoryFilter("all");
  }

  function rememberFocus() {
    const active = document.activeElement;
    returnFocusRef.current =
      active instanceof HTMLElement && active !== document.body ? active : null;
  }

  function restoreDialogFocus(event: Event) {
    event.preventDefault();
    const preferred = returnFocusRef.current;
    const target = preferred && preferred.isConnected ? preferred : addButtonRef.current;
    target?.focus();
  }

  function openAdd() {
    rememberFocus();
    setEditingExpense(null);
    setExpenseDialogOpen(true);
  }

  function openEdit(expense: Expense) {
    rememberFocus();
    setEditingExpense(expense);
    setExpenseDialogOpen(true);
  }

  function openSettings() {
    rememberFocus();
    setSettingsOpen(true);
  }

  function openDelete(expense: Expense) {
    rememberFocus();
    setDeleteTarget(expense);
  }

  function handleExpenseSaved(saved: Expense, wasEditing: boolean) {
    refresh();
    const savedMonth = saved.spentOn.slice(0, 7);
    if (savedMonth !== month) {
      toast.success(
        `${wasEditing ? "Expense updated" : "Expense added"} in ${monthLabel(savedMonth)}. Switch months to see it.`,
      );
      return;
    }
    toast.success(wasEditing ? "Expense updated." : "Expense added.");
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.expenses.remove(deleteTarget.id);
      setDeleteTarget(null);
      toast.success("Expense deleted.");
      refresh();
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        setDeleteTarget(null);
        setUser(null);
        navigate("/auth", { replace: true });
        return;
      }
      if (error instanceof ApiClientError && error.status === 404) {
        setDeleteTarget(null);
        toast.info("That expense was already removed.");
        refresh();
        return;
      }
      toast.error(
        error instanceof Error ? error.message : "Could not delete that expense. Try again.",
      );
    } finally {
      setDeleting(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      toast.success("Signed out.");
    } catch {
      toast.message("Signed out on this device.");
    } finally {
      navigate("/", { replace: true });
    }
  }

  function clearFilters() {
    setQuery("");
    setCategoryFilter("all");
  }

  return (
    <div className="relative min-h-screen pb-14">
      <a
        href="#main"
        className="sr-only z-50 rounded-[8px] border-2 border-ink bg-lime px-4 py-2 font-bold text-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <header className="glass-bar sticky top-0 z-40">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-2.5 px-4 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
          <BrandMark to="/app" />

          <div className="order-3 flex w-full items-center justify-between rounded-[10px] border-[1.5px] border-ink/20 bg-white/75 sm:order-2 sm:mx-auto sm:w-auto">
            <button
              type="button"
              onClick={() => changeMonth(shiftMonth(month, -1))}
              disabled={!canGoPrevious}
              aria-label="Previous month"
              className="grid size-9 place-items-center rounded-[8px] text-ink transition-colors hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-violet disabled:pointer-events-none disabled:opacity-30"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 px-2" aria-live="polite">
              <CalendarDays className="size-4 text-violet" aria-hidden="true" />
              <span className="text-sm leading-none font-bold whitespace-nowrap sm:text-base">
                {monthLabel(month)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => changeMonth(shiftMonth(month, 1))}
              disabled={!canGoNext}
              aria-label="Next month"
              className="grid size-9 place-items-center rounded-[8px] text-ink transition-colors hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-violet disabled:pointer-events-none disabled:opacity-30"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="order-2 ml-auto flex items-center gap-0.5 sm:order-3 sm:ml-0 sm:gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={openSettings}
              className="px-2.5"
            >
              <Settings aria-hidden="true" />
              <span className="hidden xl:inline">Settings</span>
              <span className="sr-only xl:hidden">Settings</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="px-2.5"
            >
              {loggingOut ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <LogOut aria-hidden="true" />
              )}
              <span className="hidden xl:inline">Sign out</span>
              <span className="sr-only xl:hidden">Sign out</span>
            </Button>
            <Button
              ref={addButtonRef}
              type="button"
              size="sm"
              onClick={openAdd}
              className="ml-1 px-3.5"
            >
              <Plus aria-hidden="true" />
              <span className="hidden sm:inline">Add expense</span>
              <span className="sm:hidden">Add</span>
            </Button>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-[1240px] px-3 pt-6 sm:px-5">
        <div className="paper-sheet overflow-hidden rounded-[20px]">
          <div className="flex flex-wrap items-end justify-between gap-4 px-5 pt-7 pb-6 sm:px-8 sm:pt-8">
            <div>
              <p className="font-mono text-[11px] text-violet">Your ledger</p>
              <h1 className="mt-1.5 text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl">
                Hi, {firstName}.
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                {subline}
                {!isCurrentMonth && !showSkeleton && (
                  <>
                    {" "}
                    <button
                      type="button"
                      onClick={() => changeMonth(currentMonth)}
                      className="rounded-[4px] font-bold text-violet underline underline-offset-2 transition-colors hover:text-[#5a22cc] focus-visible:outline-violet"
                    >
                      Back to {monthLabel(currentMonth)}
                    </button>
                  </>
                )}
              </p>
            </div>

            <div className="hidden items-center gap-2.5 sm:flex">
              <span
                className="grid size-9 place-items-center rounded-[9px] bg-ink font-mono text-xs font-semibold text-paper"
                aria-hidden="true"
              >
                {initialsFor(user.name)}
              </span>
              <div className="leading-tight">
                <p className="max-w-[150px] truncate text-xs font-bold text-ink">{user.name}</p>
                <p className="max-w-[150px] truncate text-[11px] text-muted">{user.email}</p>
              </div>
            </div>
          </div>

          <div className="px-5 pb-7 sm:px-8">
            {loadError ? (
              <div className="mx-auto max-w-md rounded-[14px] border-[1.5px] border-[#c8203c] bg-[#fdecef] p-7 text-center">
                <CloudOff className="mx-auto size-6 text-[#b3263c]" aria-hidden="true" />
                <h2 className="mt-3 text-2xl font-extrabold">Could not open this month.</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#8c1c31]" role="alert">
                  {loadError}
                </p>
                <Button type="button" onClick={refresh} className="mt-5">
                  <RefreshCw aria-hidden="true" />
                  Try again
                </Button>
              </div>
            ) : showSkeleton ? (
              <DashboardSkeleton />
            ) : (
              <>
                <div className="grid gap-4 lg:grid-cols-12">
                  <section
                    aria-labelledby="spend-heading"
                    className="flex flex-col rounded-[14px] bg-violet p-5 text-paper sm:p-7 lg:col-span-7"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <p id="spend-heading" className="text-xs font-semibold text-paper">
                        Spent in {monthLabel(month)}
                      </p>
                      <p className="flex items-center gap-1.5 font-mono text-[11px] text-paper">
                        <ReceiptText className="size-3.5" aria-hidden="true" />
                        {stats.count} {stats.count === 1 ? "expense" : "expenses"}
                      </p>
                    </div>

                    <p className="money mt-3 mb-6 text-[clamp(2.5rem,6.5vw,4.3rem)] leading-none font-semibold tracking-[-0.05em]">
                      {formatMoney(animatedTotal, currency)}
                    </p>

                    <div className="mt-auto rounded-[10px] bg-paper p-4 text-ink sm:p-5">
                      {stats.budgetCents !== null &&
                      stats.budgetShare !== null &&
                      stats.remainingCents !== null ? (
                        <>
                          <div className="flex flex-wrap items-end justify-between gap-3">
                            <div>
                              <p className="text-xs font-semibold text-muted">Monthly budget</p>
                              <p className="money mt-1 text-xl leading-none font-semibold">
                                {formatMoney(stats.budgetCents, currency)}
                              </p>
                            </div>
                            <div className="text-left sm:text-right">
                              <p
                                className={cn(
                                  "money text-sm font-semibold",
                                  overBudget ? "text-[#b3263c]" : "text-ink",
                                )}
                              >
                                {overBudget
                                  ? `Over by ${formatMoney(Math.abs(stats.remainingCents), currency)}`
                                  : `${formatMoney(stats.remainingCents, currency)} left`}
                              </p>
                              <button
                                type="button"
                                onClick={openSettings}
                                className="mt-1 rounded-[4px] text-xs font-bold text-violet underline underline-offset-2 transition-colors hover:text-[#5a22cc] focus-visible:outline-violet"
                              >
                                Edit budget
                              </button>
                            </div>
                          </div>

                          <div
                            className="mt-4 h-2.5 overflow-hidden rounded-full bg-ink/12"
                            role="progressbar"
                            aria-label="Monthly budget used"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(budgetPercent)}
                          >
                            <div
                              className="h-full rounded-full transition-[width] duration-700 ease-out"
                              style={{
                                width: `${budgetPercent}%`,
                                backgroundColor: budgetBarColor,
                              }}
                            />
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-medium text-muted">
                            <span>{formatPercent(stats.budgetShare)} of budget used</span>
                            <span>
                              {overBudget
                                ? "Budget crossed"
                                : isCurrentMonth
                                  ? stats.daysLeft > 0
                                    ? `${formatDaysLeft(stats.daysLeft)} left this month`
                                    : "Last day of the month"
                                  : "Month complete"}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="text-sm font-bold text-ink">No monthly budget yet.</p>
                            <p className="mt-1 text-xs leading-relaxed text-muted">
                              Set one to see what is left before the month runs out.
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={openSettings}
                          >
                            Set a budget
                          </Button>
                        </div>
                      )}
                    </div>
                  </section>

                  <aside
                    aria-labelledby="slice-heading"
                    className="flex flex-col rounded-[14px] bg-lime p-5 text-ink sm:p-7 lg:col-span-5"
                  >
                    <p className="text-xs font-semibold text-ink">The biggest slice</p>
                    <h2
                      id="slice-heading"
                      className="mt-1.5 text-2xl font-extrabold tracking-[-0.025em]"
                    >
                      What pulled the most.
                    </h2>

                    {top ? (
                      <>
                        <div className="mt-5 flex items-center gap-4">
                          <div
                            className="grid size-13 shrink-0 place-items-center rounded-[10px] border-[1.5px] border-ink bg-paper"
                            style={{ color: top.color }}
                          >
                            <top.icon className="size-6" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="truncate text-2xl leading-none font-extrabold tracking-[-0.02em] sm:text-3xl">
                              {top.label}
                            </h3>
                            <p className="mt-2 text-xs font-medium">
                              {formatPercent(top.share)} of your spending,{" "}
                              {formatMoney(top.cents, currency)}
                            </p>
                          </div>
                        </div>

                        <div className="mt-6 space-y-3">
                          {stats.byCategory.slice(0, 3).map((category) => (
                            <div key={category.id}>
                              <div className="flex items-baseline justify-between gap-3 text-xs font-semibold">
                                <span className="truncate">{category.label}</span>
                                <span className="money shrink-0 font-medium">
                                  {formatMoney(category.cents, currency)}
                                </span>
                              </div>
                              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink/15">
                                <div
                                  className="h-full rounded-full bg-ink transition-[width] duration-700 ease-out"
                                  style={{
                                    width: `${Math.max(4, category.share * 100)}%`,
                                  }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        <p className="mt-6 flex items-start gap-2 border-t-[1.5px] border-ink/30 pt-3.5 text-xs leading-relaxed font-medium">
                          <Lightbulb className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                          <span>{insight}</span>
                        </p>
                      </>
                    ) : (
                      <div className="flex flex-1 flex-col items-start justify-center py-8">
                        <h3 className="text-2xl font-extrabold tracking-[-0.025em]">
                          No leaks to report.
                        </h3>
                        <p className="mt-2 max-w-sm text-sm leading-relaxed">
                          Add an expense and Spare will call out your biggest category, so the
                          surprise never piles up.
                        </p>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="mt-5"
                          onClick={openAdd}
                        >
                          <Plus aria-hidden="true" />
                          Add an expense
                        </Button>
                      </div>
                    )}
                  </aside>
                </div>

                <div className="mt-4 grid gap-4 lg:grid-cols-12">
                  <section
                    aria-labelledby="breakdown-heading"
                    className="rounded-[14px] border-[1.5px] border-ink/18 bg-white p-5 sm:p-6 lg:col-span-5"
                  >
                    <p className="font-mono text-[11px] text-muted">Where it went</p>
                    <h2
                      id="breakdown-heading"
                      className="mt-1.5 text-2xl font-extrabold tracking-[-0.025em]"
                    >
                      The full split.
                    </h2>

                    <div className="mt-6 grid grid-cols-1 items-center gap-5 sm:grid-cols-[150px_1fr] xl:grid-cols-[160px_1fr]">
                      <DonutChart
                        slices={donutSlices}
                        centerLabel={stats.totalCents > 0 ? "Total" : "No spends"}
                        centerValue={
                          stats.totalCents > 0 ? formatMoney(stats.totalCents, currency) : "—"
                        }
                        ariaLabel={donutAriaLabel}
                      />

                      {donutSlices.length > 0 ? (
                        <ul className="divide-y divide-ink/10" aria-label="Spending by category">
                          {donutSlices.map((slice) => (
                            <li
                              key={slice.key}
                              className="grid grid-cols-[auto_1fr_auto] items-center gap-2 py-2 text-xs"
                            >
                              <span
                                className="size-2.5 rounded-full"
                                style={{ backgroundColor: slice.color }}
                                aria-hidden="true"
                              />
                              <span className="truncate font-semibold text-ink">
                                {slice.label}
                              </span>
                              <span className="flex items-baseline gap-1.5 whitespace-nowrap">
                                <span className="money font-medium text-ink">
                                  {formatMoney(slice.value, currency)}
                                </span>
                                <span className="w-8 text-right font-mono text-[11px] text-muted">
                                  {formatPercent(
                                    stats.totalCents > 0 ? slice.value / stats.totalCents : 0,
                                  )}
                                </span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm leading-relaxed text-muted">
                          Add an expense and this ring fills up with exactly where your money
                          went.
                        </p>
                      )}
                    </div>
                  </section>

                  <DailyPulse
                    daily={stats.daily}
                    maxCents={stats.maxDaily}
                    elapsedDays={stats.elapsedDays}
                    peakDay={stats.peakDay}
                    peakCents={stats.peakCents}
                    noSpendDays={stats.noSpendDays}
                    totalDays={stats.totalDays}
                    monthLabel={monthLabel(month)}
                    currency={currency}
                  />

                  <aside
                    aria-labelledby="wins-heading"
                    className="flex flex-col justify-between rounded-[14px] bg-ink p-5 text-paper sm:p-6 lg:col-span-3"
                  >
                    <div>
                      <p className="font-mono text-[11px] text-paper">The bright side</p>
                      <h2
                        id="wins-heading"
                        className="mt-1.5 text-2xl font-extrabold tracking-[-0.025em]"
                      >
                        Small wins count.
                      </h2>
                    </div>

                    <dl className="mt-5 divide-y divide-paper/15 border-t border-paper/15">
                      <div className="flex items-baseline justify-between gap-3 py-3">
                        <dt className="text-xs font-medium text-paper">Daily average</dt>
                        <dd className="money text-lg leading-none font-semibold text-paper">
                          {stats.count > 0 ? formatMoney(stats.dailyAverageCents, currency) : "—"}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 py-3">
                        <dt className="text-xs font-medium text-paper">Spent days</dt>
                        <dd className="money text-lg leading-none font-semibold text-paper">
                          {stats.spentDays}
                          <span className="ml-1 font-sans text-xs font-medium text-paper">
                            of {stats.elapsedDays}
                          </span>
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 py-3">
                        <dt className="text-xs font-medium text-paper">No-spend days</dt>
                        <dd className="money text-lg leading-none font-semibold text-lime">
                          {stats.noSpendDays}
                        </dd>
                      </div>
                    </dl>

                    {stats.largestExpense && (
                      <p className="mt-4 border-t border-paper/15 pt-3 font-mono text-[11px] leading-relaxed text-paper">
                        Biggest single spend:{" "}
                        {formatMoney(stats.largestExpense.amountCents, currency, {
                          alwaysCents: true,
                        })}{" "}
                        for “{stats.largestExpense.description}”
                      </p>
                    )}

                    <p className="mt-3 text-xs leading-relaxed text-paper">
                      {stats.count === 0
                        ? "Log an expense and this card starts spotting your wins."
                        : stats.noSpendDays > 0
                          ? `${stats.noSpendDays} ${stats.noSpendDays === 1 ? "day" : "days"} with zero spending so far. That is money still in your pocket.`
                          : "No zero-spend days yet this month. Even one small pause helps."}
                    </p>
                  </aside>
                </div>

                <section
                  aria-labelledby="expenses-heading"
                  className="mt-5 border-t-2 border-ink pt-6"
                >
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
                    <div>
                      <h2
                        id="expenses-heading"
                        className="text-2xl font-extrabold tracking-[-0.025em] sm:text-3xl"
                      >
                        Everything you logged.
                      </h2>
                      <p className="mt-1.5 text-sm text-muted">
                        {isFiltering
                          ? `${filteredExpenses.length} of ${stats.count} shown`
                          : `${stats.count} ${stats.count === 1 ? "expense" : "expenses"} in ${monthLabel(month)}`}
                      </p>
                    </div>

                    {stats.count > 0 && (
                      <div className="flex flex-col gap-2.5 sm:flex-row">
                        <div className="relative">
                          <Search
                            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                            aria-hidden="true"
                          />
                          <Input
                            type="search"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder="Search this month"
                            aria-label="Search expenses"
                            className="pl-9 sm:h-11 sm:w-60"
                            maxLength={80}
                          />
                        </div>
                        <Select
                          value={categoryFilter}
                          onValueChange={(value) => setCategoryFilter(value as CategoryFilter)}
                        >
                          <SelectTrigger
                            aria-label="Filter by category"
                            className="sm:w-52"
                          >
                            <SelectValue placeholder="All categories" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All categories</SelectItem>
                            {CATEGORY_LIST.map((category) => {
                              const Icon = category.icon;
                              return (
                                <SelectItem key={category.id} value={category.id}>
                                  <Icon
                                    className="size-4 shrink-0"
                                    style={{ color: category.color }}
                                    aria-hidden="true"
                                  />
                                  {category.label}
                                </SelectItem>
                              );
                            })}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>

                  <div className="mt-5">
                    {stats.count === 0 ? (
                      <div className="border-y-[1.5px] border-ink/18 py-12 text-center">
                        <div className="mx-auto grid size-12 place-items-center rounded-[12px] border-[1.5px] border-ink bg-lime text-ink">
                          <ReceiptText className="size-5" aria-hidden="true" />
                        </div>
                        <h3 className="mt-4 text-2xl font-extrabold tracking-[-0.025em]">
                          Nothing here yet.
                        </h3>
                        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
                          Log your first expense for {monthLabel(month)} and watch this page
                          turn into a clear picture.
                        </p>
                        <Button type="button" className="mt-5" onClick={openAdd}>
                          <Plus aria-hidden="true" />
                          Add your first expense
                        </Button>
                      </div>
                    ) : filteredExpenses.length === 0 ? (
                      <div className="border-y-[1.5px] border-ink/18 py-10 text-center">
                        <Search className="mx-auto size-5 text-muted" aria-hidden="true" />
                        <h3 className="mt-3 text-2xl font-extrabold tracking-[-0.025em]">
                          No expenses match.
                        </h3>
                        <p className="mt-2 text-sm text-muted">
                          Try another word or clear the filters to see everything again.
                        </p>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="mt-5"
                          onClick={clearFilters}
                        >
                          Clear filters
                        </Button>
                      </div>
                    ) : (
                      <ul
                        className="border-t-[1.5px] border-ink/18"
                        aria-label={`Expenses in ${monthLabel(month)}`}
                      >
                        {filteredExpenses.map((expense) => {
                          const meta = CATEGORY_META[expense.category];
                          const Icon = meta.icon;
                          return (
                            <li
                              key={expense.id}
                              className="flex items-center gap-3 border-b-[1.5px] border-ink/12 px-2 py-3.5 transition-colors hover:bg-paper-2/70 sm:gap-4"
                            >
                              <span
                                className="grid size-10 shrink-0 place-items-center rounded-[9px] border-[1.5px] border-ink/15 bg-white"
                                style={{ color: meta.color }}
                                aria-hidden="true"
                              >
                                <Icon className="size-[18px]" />
                              </span>

                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-bold text-ink sm:text-[15px]">
                                  {expense.description}
                                </p>
                                <p className="mt-0.5 truncate text-xs text-muted">
                                  {meta.label}, {formatExpenseDay(expense.spentOn)}
                                </p>
                              </div>

                              <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2">
                                <p className="money text-base leading-none font-medium text-ink sm:text-lg">
                                  {formatMoney(expense.amountCents, currency, {
                                    alwaysCents: true,
                                  })}
                                </p>
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => openEdit(expense)}
                                    aria-label={`Edit ${expense.description}`}
                                    className="grid size-8 place-items-center rounded-[8px] text-muted transition-colors hover:bg-ink/8 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-violet"
                                  >
                                    <Pencil className="size-4" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDelete(expense)}
                                    aria-label={`Delete ${expense.description}`}
                                    className="grid size-8 place-items-center rounded-[8px] text-muted transition-colors hover:bg-[#fdecef] hover:text-[#b3263c] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-violet"
                                  >
                                    <Trash2 className="size-4" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </main>

      <ExpenseDialog
        open={expenseDialogOpen}
        onOpenChange={(open) => {
          setExpenseDialogOpen(open);
          if (!open) setEditingExpense(null);
        }}
        expense={editingExpense}
        month={month}
        currency={currency}
        onSaved={handleExpenseSaved}
        onCloseAutoFocus={restoreDialogFocus}
      />

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onCloseAutoFocus={restoreDialogFocus}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent onCloseAutoFocus={restoreDialogFocus}>
          <AlertDialogHeader>
            <div className="mb-1 grid size-11 place-items-center rounded-[10px] border-[1.5px] border-[#c8203c] bg-[#fdecef] text-[#b3263c]">
              <Trash2 className="size-5" aria-hidden="true" />
            </div>
            <AlertDialogTitle>Delete this expense?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget ? (
                <>
                  “{deleteTarget.description}” for{" "}
                  {formatMoney(deleteTarget.amountCents, currency, { alwaysCents: true })} will be
                  removed from your ledger. This cannot be undone.
                </>
              ) : (
                "This expense will be removed from your ledger. This cannot be undone."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting ? (
                <>
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                  Deleting…
                </>
              ) : (
                "Delete expense"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
