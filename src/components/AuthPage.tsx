import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/AuthContext";
import { api, ApiClientError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type AuthMode = "signin" | "signup";
type FieldName = "name" | "email" | "password";

const SAMPLE_ROWS = [
  { label: "Rent & bills", amount: "$210.00", color: "#7b3ff2" },
  { label: "Food & drink", amount: "$128.40", color: "#f0801a" },
  { label: "Transport", amount: "$34.20", color: "#2d8fe0" },
];

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "there";
}

function passwordScore(password: string): { score: number; label: string } {
  if (!password) return { score: 0, label: "Use at least 12 characters" };
  let points = 0;
  if (password.length >= 12) points += 1;
  if (password.length >= 16) points += 1;
  if (new Set(password).size >= 10) points += 1;
  if (
    (/[a-z]/.test(password) && /[A-Z]/.test(password)) ||
    /[^A-Za-z0-9]/.test(password)
  ) {
    points += 1;
  }
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) points += 1;
  const score = Math.min(4, points);
  const labels = ["Too short", "Getting there", "Solid", "Strong", "Fortress"];
  return { score, label: labels[score] };
}

function validateEmail(email: string): string | null {
  const value = email.trim();
  if (!value) return "Enter your email address.";
  if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return "Enter a valid email address.";
  }
  return null;
}

export default function AuthPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [mode, setMode] = useState<AuthMode>(
    searchParams.get("mode") === "signup" ? "signup" : "signin",
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to="/app" replace />;

  const strength = passwordScore(password);
  const isSignup = mode === "signup";

  function clearFieldError(field: FieldName) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  }

  function switchMode(nextMode: AuthMode) {
    if (submitting || nextMode === mode) return;
    setMode(nextMode);
    setPassword("");
    setShowPassword(false);
    setFieldErrors({});
    setFormError(null);
    setSearchParams(nextMode === "signup" ? { mode: "signup" } : {}, { replace: true });
  }

  function clientValidate(): Partial<Record<FieldName, string>> {
    const errors: Partial<Record<FieldName, string>> = {};
    if (isSignup && !name.trim()) {
      errors.name = "Enter your name.";
    } else if (isSignup && name.trim().length > 60) {
      errors.name = "Keep your name to 60 characters or fewer.";
    }

    const emailError = validateEmail(email);
    if (emailError) errors.email = emailError;

    if (!password) {
      errors.password = "Enter your password.";
    } else if (password.length > 128) {
      errors.password = "Use 128 characters or fewer.";
    } else if (isSignup && password.length < 12) {
      errors.password = "Use at least 12 characters.";
    } else if (isSignup && password.trim().length < 8) {
      errors.password = "Use a less predictable password.";
    } else if (isSignup && new Set(password).size < 4) {
      errors.password = "Use a less predictable password.";
    }

    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const errors = clientValidate();
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) return;

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    setSubmitting(true);
    try {
      if (isSignup) {
        await api.auth.register({ name: cleanName, email: cleanEmail, password });
        try {
          const { user: currentUser } = await api.auth.login({
            email: cleanEmail,
            password,
          });
          setUser(currentUser);
          toast.success(`Welcome to Spare, ${firstName(currentUser.name)}.`);
          navigate("/app", { replace: true });
        } catch (loginError) {
          if (loginError instanceof ApiClientError && loginError.status === 429) {
            setFormError(loginError.message);
            return;
          }
          setMode("signin");
          setPassword("");
          setSearchParams({}, { replace: true });
          setFormError(
            "We could not sign you in automatically. If you already have an account, sign in below with your usual password.",
          );
        }
        return;
      }

      const { user: currentUser } = await api.auth.login({
        email: cleanEmail,
        password,
      });
      setUser(currentUser);
      toast.success(`Welcome back, ${firstName(currentUser.name)}.`);
      navigate("/app", { replace: true });
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.fields) {
          const nextFieldErrors: Partial<Record<FieldName, string>> = {};
          for (const field of ["name", "email", "password"] as const) {
            if (error.fields[field]) nextFieldErrors[field] = error.fields[field];
          }
          setFieldErrors(nextFieldErrors);
        }
        setFormError(error.message);
      } else {
        setFormError("Something went wrong. Try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col">
      <header className="glass-bar sticky top-0 z-40">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6">
          <BrandMark />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-[8px] px-2 py-1.5 text-sm font-semibold text-ink/75 transition-colors hover:text-ink focus-visible:outline-violet"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to home
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center px-4 py-10 sm:px-6 lg:py-16">
        <div className="grid w-full items-center gap-12 lg:grid-cols-[1fr_440px] lg:gap-16">
          <section className="relative hidden text-paper lg:block" aria-label="About Spare">
            <p className="font-mono text-sm text-lime">Private by design</p>
            <h1 className="mt-5 font-display text-[clamp(3rem,5vw,4.5rem)] leading-[0.94] font-extrabold tracking-[-0.045em]">
              Your money,
              <br />
              <span className="mt-1 inline bg-lime px-2.5 text-ink [box-decoration-break:clone]">
                in plain sight.
              </span>
            </h1>
            <p className="mt-6 max-w-md text-base leading-relaxed text-paper/85">
              One small ledger for noodles, rent, bus fare, and everything in between.
            </p>

            <div className="mt-10 max-w-md rotate-[-1.5deg] rounded-[14px] border-2 border-ink bg-paper p-5 text-ink shadow-[8px_8px_0_rgba(12,5,36,0.5)]">
              <div className="flex items-center justify-between gap-3 font-mono text-[11px] text-muted">
                <span>This month, decoded</span>
                <span>Example</span>
              </div>
              <div className="mt-4 space-y-3">
                {SAMPLE_ROWS.map((row) => (
                  <div key={row.label} className="flex items-center gap-3">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: row.color }}
                      aria-hidden="true"
                    />
                    <span className="flex-1 text-xs font-semibold">{row.label}</span>
                    <span className="money text-xs font-medium">{row.amount}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 border-t-[1.5px] border-dashed border-ink/25 pt-3 font-mono text-[11px] text-muted">
                Example ledger. Food is 31% of spending.
              </p>
            </div>
          </section>

          <section className="mx-auto w-full max-w-[440px]" aria-label="Account access">
            <div className="paper-sheet rounded-[18px] p-6 text-ink sm:p-8">
              <div
                role="group"
                aria-label="Account mode"
                className="inline-flex rounded-[10px] border-[1.5px] border-ink/20 bg-paper-2 p-1"
              >
                <button
                  type="button"
                  aria-pressed={mode === "signin"}
                  onClick={() => switchMode("signin")}
                  className={cn(
                    "rounded-[7px] px-4 py-1.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet",
                    mode === "signin" ? "bg-ink text-paper" : "text-muted hover:text-ink",
                  )}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  aria-pressed={mode === "signup"}
                  onClick={() => switchMode("signup")}
                  className={cn(
                    "rounded-[7px] px-4 py-1.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet",
                    mode === "signup" ? "bg-ink text-paper" : "text-muted hover:text-ink",
                  )}
                >
                  Create account
                </button>
              </div>

              <h2 className="mt-6 text-3xl leading-[1.02] font-extrabold tracking-[-0.03em] sm:text-4xl">
                {isSignup ? "Start your ledger." : "Welcome back."}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                {isSignup
                  ? "One account, zero mystery withdrawals. It takes less than a minute."
                  : "Pick up where you left off and see where your money went."}
              </p>

              <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
                {isSignup && (
                  <div>
                    <Label htmlFor="auth-name">Name</Label>
                    <Input
                      id="auth-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      placeholder="Alex Student"
                      value={name}
                      onChange={(event) => {
                        setName(event.target.value);
                        clearFieldError("name");
                      }}
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? "auth-name-error" : undefined}
                      className="mt-2"
                      maxLength={80}
                    />
                    {fieldErrors.name && (
                      <p
                        id="auth-name-error"
                        role="alert"
                        className="mt-1.5 text-xs font-semibold text-[#b3263c]"
                      >
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <Label htmlFor="auth-email">Email</Label>
                  <Input
                    id="auth-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="you@campus.edu"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      clearFieldError("email");
                    }}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? "auth-email-error" : undefined}
                    className="mt-2"
                    maxLength={254}
                  />
                  {fieldErrors.email && (
                    <p
                      id="auth-email-error"
                      role="alert"
                      className="mt-1.5 text-xs font-semibold text-[#b3263c]"
                    >
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="auth-password">Password</Label>
                    {!isSignup && (
                      <Link
                        to="/reset-password"
                        className="rounded-[6px] text-xs font-bold text-violet underline-offset-4 transition-colors hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
                      >
                        Forgot password?
                      </Link>
                    )}
                  </div>
                  <div className="relative mt-2">
                    <Input
                      id="auth-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={isSignup ? "new-password" : "current-password"}
                      placeholder={isSignup ? "At least 12 characters" : "Your password"}
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        clearFieldError("password");
                      }}
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={
                        [
                          isSignup ? "auth-password-hint" : "",
                          fieldErrors.password ? "auth-password-error" : "",
                        ]
                          .filter(Boolean)
                          .join(" ") || undefined
                      }
                      className="pr-12"
                      maxLength={128}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((current) => !current)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-[7px] text-muted transition-colors hover:bg-paper-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-violet"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {isSignup && (
                    <div className="mt-2.5" aria-live="polite">
                      <div className="flex items-center justify-between gap-3">
                        <span id="auth-password-hint" className="text-[11px] font-medium text-muted">
                          12+ characters. A short sentence works great.
                        </span>
                        <span
                          className={cn(
                            "text-[11px] font-bold whitespace-nowrap",
                            strength.score >= 3
                              ? "text-[#3f6a00]"
                              : strength.score === 2
                                ? "text-[#9a5200]"
                                : "text-muted",
                          )}
                        >
                          {password ? strength.label : ""}
                        </span>
                      </div>
                      <div className="mt-1.5 flex gap-1.5" aria-hidden="true">
                        {[0, 1, 2, 3].map((segment) => (
                          <span
                            key={segment}
                            className={cn(
                              "h-1.5 flex-1 rounded-full transition-colors duration-300",
                              segment < strength.score
                                ? strength.score >= 3
                                  ? "bg-lime"
                                  : strength.score === 2
                                    ? "bg-sun"
                                    : "bg-[#e14a63]"
                                : "bg-ink/12",
                            )}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {fieldErrors.password && (
                    <p
                      id="auth-password-error"
                      role="alert"
                      className="mt-1.5 text-xs font-semibold text-[#b3263c]"
                    >
                      {fieldErrors.password}
                    </p>
                  )}
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-[10px] border-[1.5px] border-[#c8203c] bg-[#fdecef] px-4 py-3 text-sm font-semibold text-[#8c1c31]"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{formError}</span>
                  </div>
                )}

                <Button type="submit" size="lg" className="mt-2 w-full" disabled={submitting}>
                  {submitting ? (
                    <>
                      <LoaderCircle className="animate-spin" aria-hidden="true" />
                      {isSignup ? "Creating your ledger…" : "Opening your ledger…"}
                    </>
                  ) : isSignup ? (
                    "Create my account"
                  ) : (
                    "Sign in"
                  )}
                </Button>
              </form>

              <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] font-semibold text-muted">
                <ShieldCheck className="size-3.5 text-violet" aria-hidden="true" />
                No bank login. No card details. Ever.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
