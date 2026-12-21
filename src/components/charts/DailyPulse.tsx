import type { CurrencyCode } from "@shared/types";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

interface DailyPulseProps {
  daily: Array<{ day: number; cents: number }>;
  maxCents: number;
  elapsedDays: number;
  peakDay: number;
  peakCents: number;
  noSpendDays: number;
  totalDays: number;
  monthLabel: string;
  currency: CurrencyCode;
}

export function DailyPulse({
  daily,
  maxCents,
  elapsedDays,
  peakDay,
  peakCents,
  noSpendDays,
  totalDays,
  monthLabel,
  currency,
}: DailyPulseProps) {
  return (
    <section
      className="flex flex-col rounded-[14px] border-[1.5px] border-ink/18 bg-white p-5 sm:p-6 lg:col-span-4"
      aria-labelledby="pulse-heading"
    >
      <p className="font-mono text-[11px] text-muted">Daily pulse</p>
      <h2 id="pulse-heading" className="mt-1.5 text-2xl font-extrabold tracking-[-0.025em]">
        How the month moved.
      </h2>

      <div
        className="mt-6 flex h-40 items-end gap-[3px] border-b-[1.5px] border-ink/15 sm:h-44"
        role="img"
        aria-label={`Daily spending for ${monthLabel}. Peak day: day ${peakDay}${
          peakCents > 0 ? ` at ${formatMoney(peakCents, currency)}` : ""
        }. ${noSpendDays} no-spend days so far this month.`}
      >
        {daily.map((entry) => {
          const isFuture = entry.day > elapsedDays;
          const isPeak = peakCents > 0 && entry.day === peakDay && entry.cents > 0;
          const height =
            entry.cents > 0
              ? `${Math.max(7, Math.round((entry.cents / Math.max(1, maxCents)) * 100))}%`
              : "3px";
          return (
            <div key={entry.day} className="group/bar flex h-full flex-1 items-end">
              <div
                title={
                  isFuture
                    ? `Day ${entry.day}: not here yet`
                    : `Day ${entry.day}: ${formatMoney(entry.cents, currency, { alwaysCents: true })}`
                }
                className={cn(
                  "pulse-bar w-full rounded-t-[3px]",
                  isFuture
                    ? "bg-ink/8"
                    : entry.cents === 0
                      ? "bg-ink/15"
                      : isPeak
                        ? "bg-lime ring-1 ring-ink"
                        : "bg-violet/35 group-hover/bar:bg-violet",
                )}
                style={{ height }}
              />
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-muted">
        <span>Day 1</span>
        <span>Day {totalDays}</span>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-[10px] bg-paper-2 px-3.5 py-3">
          <p className="text-[11px] font-semibold text-muted">Peak day</p>
          <p className="money mt-1 text-lg leading-none font-semibold text-ink">
            {peakCents > 0 ? formatMoney(peakCents, currency, { alwaysCents: true }) : "—"}
          </p>
          <p className="mt-1.5 text-[11px] text-muted">
            {peakCents > 0 ? `Day ${peakDay}` : "Nothing logged yet"}
          </p>
        </div>
        <div className="rounded-[10px] bg-paper-2 px-3.5 py-3">
          <p className="text-[11px] font-semibold text-muted">No-spend days</p>
          <p className="mt-1 text-lg leading-none">
            <span className="inline-block bg-lime px-1.5 font-mono font-semibold text-ink">
              {noSpendDays}
            </span>
          </p>
          <p className="mt-1.5 text-[11px] text-muted">of {elapsedDays} so far</p>
        </div>
      </div>
    </section>
  );
}
