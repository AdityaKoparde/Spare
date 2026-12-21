import { Link } from "react-router-dom";
import {
  BarChart3,
  Check,
  CircleDollarSign,
  EyeOff,
  KeyRound,
  Landmark,
  LockKeyhole,
  ShieldCheck,
  Utensils,
  Wallet,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";

const DEMO_ROWS = [
  { label: "Rent & bills", amount: "$210.00", width: "92%", color: "#7b3ff2" },
  { label: "Food & drink", amount: "$128.40", width: "57%", color: "#ff9233" },
  { label: "Going out", amount: "$40.00", width: "20%", color: "#e5487b" },
  { label: "Transport", amount: "$34.20", width: "16%", color: "#2d8fe0" },
];

const RECEIPT_ROWS = [
  { label: "Late-night noodles", amount: "$8.40" },
  { label: "Campus bus pass", amount: "$22.00" },
  { label: "Iced coffee", amount: "$3.20" },
];

const FEATURES = [
  {
    icon: CircleDollarSign,
    title: "One glance, full picture",
    copy: "Total spent, budget left, top category, and every receipt in one place.",
  },
  {
    icon: Wallet,
    title: "Made for tiny budgets",
    copy: "Built around noodles, rent, transit, and the occasional night out.",
  },
  {
    icon: BarChart3,
    title: "Patterns, not spreadsheets",
    copy: "A visual breakdown shows the leak without making you build a formula.",
  },
  {
    icon: ShieldCheck,
    title: "No bank login. Ever.",
    copy: "Only log what you choose to share. Nothing connects to your account.",
  },
];

const PRIVACY_POINTS = [
  {
    icon: Landmark,
    title: "No bank login",
    copy: "We never ask for bank or card credentials.",
  },
  {
    icon: KeyRound,
    title: "Hashed passwords",
    copy: "Passwords are salted and hashed with scrypt.",
  },
  {
    icon: LockKeyhole,
    title: "Locked-down sessions",
    copy: "Sign-in stays in an HTTP-only cookie, not browser storage.",
  },
  {
    icon: EyeOff,
    title: "No ad trackers",
    copy: "No analytics pixels, no data selling, no creepy ads.",
  },
];

function LedgerPreview() {
  return (
    <div
      className="rise relative mx-auto w-full max-w-[520px]"
      style={{ animationDelay: "140ms" }}
      role="img"
      aria-label="Example monthly ledger: 412 dollars and 60 cents spent. Rent and bills is the biggest slice at 51 percent. A receipt shows late-night noodles for 8 dollars and 40 cents, a campus bus pass for 22 dollars, and an iced coffee for 3 dollars and 20 cents."
    >
      <div className="rotate-[-1.25deg] rounded-[14px] border-2 border-ink bg-paper p-5 text-ink shadow-[10px_10px_0_rgba(12,5,36,0.5)] sm:p-6">
        <div className="flex items-center justify-between gap-3 font-mono text-[11px] text-muted">
          <span>November 2026</span>
          <span>Example ledger</span>
        </div>

        <p className="mt-5 text-xs font-semibold text-muted">Spent this month</p>
        <p className="money mt-1 text-[2.7rem] leading-none font-semibold sm:text-[3.2rem]">
          $412.60
        </p>

        <div className="mt-5 space-y-3">
          {DEMO_ROWS.map((row) => (
            <div key={row.label}>
              <div className="flex items-baseline justify-between gap-3 text-xs font-semibold">
                <span>{row.label}</span>
                <span className="money text-[11px] font-medium text-muted">{row.amount}</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink/10">
                <div
                  className="h-full rounded-full"
                  style={{ width: row.width, backgroundColor: row.color }}
                />
              </div>
            </div>
          ))}
        </div>

        <p className="mt-5 inline-block bg-lime px-2 py-1 font-mono text-[11px] font-medium text-ink">
          Rent &amp; bills is 51% of spending
        </p>
      </div>

      <div className="relative z-10 mx-auto mt-5 w-[min(100%,230px)] rotate-[2deg] rounded-[10px] border-2 border-ink bg-white p-3.5 font-mono text-[11px] text-ink shadow-[4px_4px_0_#1d1236] sm:absolute sm:-right-2 sm:-bottom-8 sm:mt-0 sm:w-[230px]">
        <div className="flex items-center justify-between gap-3">
          <span className="font-semibold">Spare receipt</span>
          <span className="text-muted">Today</span>
        </div>
        <div className="my-2 border-t-[1.5px] border-dashed border-ink/35" />
        <div className="space-y-1">
          {RECEIPT_ROWS.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-3">
              <span className="truncate">{row.label}</span>
              <span>{row.amount}</span>
            </div>
          ))}
        </div>
        <div className="my-2 border-t-[1.5px] border-dashed border-ink/35" />
        <div className="flex items-baseline justify-between gap-3 font-semibold">
          <span>Today</span>
          <span>$33.60</span>
        </div>
      </div>
    </div>
  );
}

function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-24 px-5 py-12 sm:px-8 sm:py-16 lg:px-12 lg:py-20"
    >
      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
        <h2 className="max-w-2xl text-3xl font-extrabold sm:text-5xl">
          Three tiny moves. Zero mystery.
        </h2>
        <p className="max-w-md text-sm leading-relaxed text-muted sm:text-base lg:justify-self-end">
          No spreadsheets. No bank connections. No forty-field forms. Just enough structure
          to see your habits clearly.
        </p>
      </div>

      <ol className="mt-10 grid border-t-2 border-ink md:grid-cols-3">
        <li className="py-7 md:pr-6">
          <span className="grid size-8 place-items-center rounded-[8px] border-[1.5px] border-ink bg-violet font-mono text-xs font-semibold text-paper">
            01
          </span>
          <h3 className="mt-5 text-2xl font-extrabold">Log it before you forget.</h3>
          <p className="mt-2.5 text-sm leading-relaxed text-muted">
            Type the amount, pick a category, hit save. Ten seconds, tops. The date is already
            filled in for you.
          </p>
          <div className="mt-6 rounded-[10px] border-[1.5px] border-ink/18 bg-white p-3.5">
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-[8px] bg-[#fff1e2] text-[#b45309]">
                <Utensils className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold">Campus café</p>
                <p className="text-[11px] text-muted">Food &amp; drink, today</p>
              </div>
              <p className="money text-sm font-medium">$6.80</p>
            </div>
          </div>
        </li>

        <li className="border-t-2 border-ink py-7 md:border-t-0 md:border-l-2 md:px-6">
          <span className="grid size-8 place-items-center rounded-[8px] border-[1.5px] border-ink bg-lime font-mono text-xs font-semibold text-ink">
            02
          </span>
          <h3 className="mt-5 text-2xl font-extrabold">See where it actually went.</h3>
          <p className="mt-2.5 text-sm leading-relaxed text-muted">
            Your month becomes a clear breakdown: the biggest category, the daily pulse, and
            how much budget is left.
          </p>
          <div className="mt-6 rounded-[10px] border-[1.5px] border-ink/18 bg-white p-4">
            <div className="flex h-20 items-end gap-1.5" aria-hidden="true">
              {[38, 64, 46, 86, 52, 72, 34].map((height, index) => (
                <div key={index} className="flex h-full flex-1 items-end">
                  <div
                    className={
                      index === 3
                        ? "w-full rounded-t-[3px] bg-lime ring-1 ring-ink"
                        : "w-full rounded-t-[3px] bg-violet/35"
                    }
                    style={{ height: `${height}%` }}
                  />
                </div>
              ))}
            </div>
            <p className="mt-3 font-mono text-[11px] text-muted">
              Wednesday was the loud one.
            </p>
          </div>
        </li>

        <li className="border-t-2 border-ink py-7 md:border-t-0 md:border-l-2 md:pl-6">
          <span className="grid size-8 place-items-center rounded-[8px] border-[1.5px] border-ink bg-sun font-mono text-xs font-semibold text-ink">
            03
          </span>
          <h3 className="mt-5 text-2xl font-extrabold">Adjust before the month ends.</h3>
          <p className="mt-2.5 text-sm leading-relaxed text-muted">
            Set a monthly budget. Spare shows what is left and how many days you have to make
            it stretch.
          </p>
          <div className="mt-6 rounded-[10px] border-[1.5px] border-ink/18 bg-white p-4">
            <div className="flex items-baseline justify-between gap-3 text-[11px] font-semibold">
              <span>Monthly budget</span>
              <span className="font-mono text-muted">72% used</span>
            </div>
            <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-ink/10">
              <div className="h-full w-[72%] rounded-full bg-violet" />
            </div>
            <p className="mt-3 font-mono text-[11px] text-muted">
              $112 left with 9 days to go
            </p>
          </div>
        </li>
      </ol>
    </section>
  );
}

function WhySpare() {
  return (
    <section
      id="why-spare"
      className="grid scroll-mt-24 border-t-2 border-ink lg:grid-cols-12"
    >
      <div className="px-5 py-12 sm:px-8 sm:py-16 lg:col-span-7 lg:px-12 lg:py-20">
        <h2 className="max-w-xl text-3xl font-extrabold sm:text-[2.75rem] sm:leading-[0.98]">
          Less spreadsheet. More “oh, that’s where it went.”
        </h2>
        <p className="mt-5 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
          Most budgeting tools feel like homework. Spare keeps the useful part, seeing your
          patterns, and drops the guilt, jargon, and bank connections.
        </p>

        <dl className="mt-9 grid gap-x-8 sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="border-t-[1.5px] border-ink/15 py-5">
              <dt className="flex items-center gap-2.5 text-sm font-extrabold">
                <feature.icon className="size-4 shrink-0 text-violet" aria-hidden="true" />
                {feature.title}
              </dt>
              <dd className="mt-2 text-xs leading-relaxed text-muted">{feature.copy}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex flex-col justify-between bg-violet px-5 py-12 text-paper sm:px-8 sm:py-16 lg:col-span-5 lg:border-l-2 lg:border-ink lg:px-10 lg:py-20">
        <div>
          <p className="font-mono text-xs">A note from Spare</p>
          <p className="mt-5 font-display text-[clamp(2.5rem,4.4vw,3.9rem)] leading-[0.94] font-extrabold tracking-[-0.045em]">
            Money looks better in plain sight.
          </p>
          <p className="mt-6 max-w-sm text-sm leading-relaxed">
            No shame. No guesswork. Just a clear view of what you spent and what is still
            yours.
          </p>
        </div>
        <p className="mt-10 inline-flex w-fit bg-lime px-3 py-2 font-mono text-xs font-medium text-ink">
          Clarity feels good.
        </p>
      </div>
    </section>
  );
}

function Privacy() {
  return (
    <section
      id="privacy"
      className="scroll-mt-24 border-t-2 border-ink px-5 py-12 sm:px-8 sm:py-16 lg:px-12 lg:py-20"
    >
      <div className="grid gap-9 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <h2 className="max-w-md text-3xl font-extrabold sm:text-5xl">
            Your ledger stays yours.
          </h2>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-muted sm:text-base">
            Spare asks for your name, your email, and the amounts you choose to log. That is
            the whole list.
          </p>
          <p className="mt-6 inline-flex items-center gap-2 font-mono text-xs text-violet">
            <LockKeyhole className="size-4" aria-hidden="true" />
            No trackers. No bank logins. No card details.
          </p>
        </div>

        <ul className="grid gap-x-8 sm:grid-cols-2">
          {PRIVACY_POINTS.map((point) => (
            <li key={point.title} className="flex items-start gap-3 border-t-[1.5px] border-ink/15 py-5">
              <span className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-paper-2 text-ink">
                <point.icon className="size-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-extrabold">{point.title}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">{point.copy}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function Landing() {
  const { user } = useAuth();
  const primaryHref = user ? "/app" : "/auth?mode=signup";
  const primaryLabel = user ? "Open your dashboard" : "Start tracking";

  return (
    <div className="relative overflow-x-hidden">
      <a
        href="#main"
        className="sr-only z-50 rounded-[8px] border-2 border-ink bg-lime px-4 py-2 font-bold text-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <header className="glass-bar sticky top-0 z-40">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6">
          <BrandMark />
          <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
            <a
              href="#how-it-works"
              className="rounded-[6px] text-sm font-semibold text-ink/70 transition-colors hover:text-ink focus-visible:outline-violet"
            >
              How it works
            </a>
            <a
              href="#why-spare"
              className="rounded-[6px] text-sm font-semibold text-ink/70 transition-colors hover:text-ink focus-visible:outline-violet"
            >
              Why Spare
            </a>
            <a
              href="#privacy"
              className="rounded-[6px] text-sm font-semibold text-ink/70 transition-colors hover:text-ink focus-visible:outline-violet"
            >
              Privacy
            </a>
          </nav>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link to="/auth">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link to={primaryHref}>{user ? "Dashboard" : "Start tracking"}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main id="main">
        <section className="relative mx-auto max-w-[1200px] px-4 pt-12 pb-24 sm:px-6 sm:pt-16 lg:pt-20">
          <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10">
            <div className="relative z-10 max-w-2xl text-paper">
              <p className="rise font-mono text-sm text-lime">
                For students who’d rather know.
              </p>

              <h1
                className="rise mt-5 font-display text-[clamp(2.9rem,6.4vw,5.3rem)] leading-[0.94] font-extrabold tracking-[-0.045em]"
                style={{ animationDelay: "70ms" }}
              >
                Know where
                <br />
                <span className="inline bg-lime px-2.5 text-ink [box-decoration-break:clone]">
                  your money went.
                </span>
              </h1>

              <p
                className="rise mt-6 max-w-xl text-base leading-relaxed text-paper/85 sm:text-lg"
                style={{ animationDelay: "140ms" }}
              >
                Spare turns scattered taps, snacks, and “wait, what was that?” charges into
                one clear picture. Log a spend in seconds and see where it went.
              </p>

              <div
                className="rise mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center"
                style={{ animationDelay: "210ms" }}
              >
                <Button asChild size="lg">
                  <Link to={primaryHref}>{primaryLabel}</Link>
                </Button>
                <Button asChild variant="paper" size="lg">
                  <a href="#how-it-works">See how it works</a>
                </Button>
              </div>

              <ul
                className="rise mt-7 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs font-semibold text-paper/80"
                style={{ animationDelay: "280ms" }}
              >
                {["No bank login", "No card details", "Free to use"].map((item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <Check className="size-3.5 text-lime" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <LedgerPreview />
          </div>
        </section>

        <section
          aria-label="What Spare is for"
          className="relative z-10 border-y-2 border-ink bg-lime py-7 text-ink sm:py-9"
        >
          <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-4 sm:px-6 lg:flex-row lg:items-end lg:justify-between">
            <p className="max-w-3xl font-display text-2xl leading-[1.08] font-extrabold tracking-[-0.03em] sm:text-4xl">
              Built for noodles, bus fare, print credits, and the occasional night out.
            </p>
            <p className="max-w-xs font-mono text-xs leading-relaxed text-ink/75">
              If you spent it this month, it belongs in the ledger.
            </p>
          </div>
        </section>

        <div className="relative z-10 mx-auto mt-10 max-w-[1240px] px-3 sm:mt-14 sm:px-5">
          <div className="paper-sheet overflow-hidden rounded-[20px]">
            <HowItWorks />
            <WhySpare />
            <Privacy />

            <section className="border-t-2 border-ink bg-violet px-5 py-14 text-paper sm:px-10 sm:py-18 lg:px-12">
              <div className="flex flex-col items-start gap-7 lg:flex-row lg:items-end lg:justify-between">
                <div className="max-w-2xl">
                  <h2 className="font-display text-[clamp(2.4rem,5vw,4.2rem)] leading-[0.95] font-extrabold tracking-[-0.045em]">
                    Stop guessing where it went.
                  </h2>
                  <p className="mt-5 max-w-xl text-sm leading-relaxed sm:text-base">
                    Start with one expense. You will see the pattern sooner than you think.
                  </p>
                </div>
                <div className="flex flex-col items-start gap-3">
                  <Button asChild size="lg">
                    <Link to={primaryHref}>{primaryLabel}</Link>
                  </Button>
                  <p className="font-mono text-xs">No bank login. No card required.</p>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>

      <footer className="relative z-10 mx-auto mt-8 w-full max-w-[1240px] px-4 pt-2 pb-10 sm:px-6">
        <div className="flex flex-col items-center justify-between gap-4 border-t border-paper/25 pt-6 sm:flex-row">
          <BrandMark onDark />
          <p className="text-center text-xs text-paper/80">
            © {new Date().getFullYear()} Spare. Built for students who’d rather know.
          </p>
          <div className="flex items-center gap-5 text-xs font-semibold text-paper/85">
            <a
              className="rounded-[4px] transition-colors hover:text-paper focus-visible:outline-paper"
              href="#privacy"
            >
              Privacy
            </a>
            <Link
              className="rounded-[4px] transition-colors hover:text-paper focus-visible:outline-paper"
              to="/auth"
            >
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
