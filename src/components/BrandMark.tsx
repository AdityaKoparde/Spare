import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export function BrandMark({
  to = "/",
  compact = false,
  onDark = false,
  className,
}: {
  to?: string;
  compact?: boolean;
  onDark?: boolean;
  className?: string;
}) {
  return (
    <Link
      to={to}
      aria-label="Spare home"
      className={cn(
        "group inline-flex items-center gap-2 rounded-[8px] outline-none focus-visible:outline-2 focus-visible:outline-offset-2",
        onDark ? "focus-visible:outline-paper" : "focus-visible:outline-violet",
        className,
      )}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-[9px] bg-ink">
        <svg viewBox="0 0 40 40" className="size-7" aria-hidden="true">
          <circle cx="15" cy="22" r="9" fill="#7b3ff2" />
          <circle cx="24" cy="22" r="9" fill="#a3f03f" />
          <circle cx="29" cy="11" r="4.5" fill="#ff9233" />
          <path d="M13 22h4M23 22h4" stroke="#1d1236" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      </span>
      {!compact && (
        <span
          className={cn(
            "font-display text-[1.5rem] leading-none font-extrabold tracking-[-0.05em]",
            onDark ? "text-paper" : "text-ink",
          )}
        >
          spare<span className="text-lime">.</span>
        </span>
      )}
    </Link>
  );
}
