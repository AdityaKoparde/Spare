import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  LoaderCircle,
  MailCheck,
  ShieldCheck,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiClientError } from "@/lib/api";

function validateEmail(email: string): string | null {
  const value = email.trim();
  if (!value) return "Enter your email address.";
  if (value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return "Enter a valid email address.";
  }
  return null;
}

function validateNewPassword(password: string): string | null {
  if (!password) return "Enter a new password.";
  if (password.length > 128) return "Use 128 characters or fewer.";
  if (password.length < 12) return "Use at least 12 characters.";
  if (password.trim().length < 8) return "Use a less predictable password.";
  if (new Set(password).size < 4) return "Use a less predictable password.";
  return null;
}

function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder: string;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative mt-2">
        <Input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="pr-12"
          maxLength={128}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-[7px] text-muted transition-colors hover:bg-paper-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-violet"
        >
          {visible ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs font-semibold text-[#b3263c]">
          {error}
        </p>
      )}
    </div>
  );
}

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <header className="glass-bar sticky top-0 z-40">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6">
          <BrandMark />
          <Link
            to="/auth"
            className="inline-flex items-center gap-1.5 rounded-[8px] px-2 py-1.5 text-sm font-semibold text-ink/75 transition-colors hover:text-ink focus-visible:outline-violet"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to sign in
          </Link>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:py-16">
        <section className="w-full max-w-[440px]" aria-label="Password reset">
          <div className="paper-sheet rounded-[18px] p-6 text-ink sm:p-8">{children}</div>
          <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] font-semibold text-paper/75">
            <ShieldCheck className="size-3.5 text-lime" aria-hidden="true" />
            Reset links work once and expire after 30 minutes.
          </p>
        </section>
      </main>
    </div>
  );
}

export default function ResetPasswordPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [completed, setCompleted] = useState(false);

  if (completed) return <PasswordUpdated />;

  const token = searchParams.get("token");
  if (token) {
    return (
      <ConfirmReset
        token={token}
        onUseNewLink={() => setSearchParams({}, { replace: true })}
        onComplete={() => {
          setCompleted(true);
          setSearchParams({}, { replace: true });
        }}
      />
    );
  }
  return <RequestReset />;
}

function PasswordUpdated() {
  return (
    <AuthShell>
      <div className="flex size-12 items-center justify-center rounded-[12px] border-2 border-ink bg-lime shadow-[3px_3px_0_#1d1236]">
        <CheckCircle2 className="size-6" aria-hidden="true" />
      </div>
      <h1 className="mt-5 text-3xl leading-[1.02] font-extrabold tracking-[-0.03em] sm:text-4xl">
        Password updated.
      </h1>
      <p role="status" className="mt-3 text-sm leading-relaxed text-muted">
        Your old sessions are signed out. Sign in again with your new password.
      </p>
      <Button asChild size="lg" className="mt-6 w-full">
        <Link to="/auth">Sign in</Link>
      </Button>
    </AuthShell>
  );
}

function RequestReset() {
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const emailError = validateEmail(email);
    setFieldError(emailError);
    setFormError(null);
    if (emailError) return;

    setSubmitting(true);
    try {
      await api.auth.requestPasswordReset(email.trim().toLowerCase());
      setSent(true);
    } catch (error) {
      setFormError(
        error instanceof ApiClientError
          ? error.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <AuthShell>
        <div className="flex size-12 items-center justify-center rounded-[12px] border-2 border-ink bg-lime shadow-[3px_3px_0_#1d1236]">
          <MailCheck className="size-6" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-3xl leading-[1.02] font-extrabold tracking-[-0.03em] sm:text-4xl">
          Check your email.
        </h1>
        <p role="status" className="mt-3 text-sm leading-relaxed text-muted">
          If an account matches that address, a reset link is on its way. The link works once and
          expires in 30 minutes.
        </p>
        <p className="mt-4 text-sm leading-relaxed text-muted">
          Do not see it? Check the spam folder, or send another link.
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <Button asChild size="lg" className="w-full">
            <Link to="/auth">Back to sign in</Link>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={() => {
              setSent(false);
              setEmail("");
            }}
          >
            Send another link
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <p className="font-mono text-xs font-medium text-violet">Account recovery</p>
      <h1 className="mt-2 text-3xl leading-[1.02] font-extrabold tracking-[-0.03em] sm:text-4xl">
        Forgot your password?
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        Enter the email on your Spare account. We will send you a link to choose a new password.
      </p>

      <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
        <div>
          <Label htmlFor="reset-email">Email</Label>
          <Input
            id="reset-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@campus.edu"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setFieldError(null);
              setFormError(null);
            }}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? "reset-email-error" : undefined}
            className="mt-2"
            maxLength={254}
          />
          {fieldError && (
            <p id="reset-email-error" role="alert" className="mt-1.5 text-xs font-semibold text-[#b3263c]">
              {fieldError}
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
              Sending your link…
            </>
          ) : (
            "Send reset link"
          )}
        </Button>
      </form>
    </AuthShell>
  );
}

function ConfirmReset({
  token,
  onUseNewLink,
  onComplete,
}: {
  token: string;
  onUseNewLink: () => void;
  onComplete: () => void;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const nextPasswordError = validateNewPassword(password);
    const nextConfirmError = !confirmPassword
      ? "Enter your new password again."
      : confirmPassword !== password
        ? "The two passwords do not match."
        : null;
    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);
    setFormError(null);
    if (nextPasswordError || nextConfirmError) return;

    setSubmitting(true);
    try {
      await api.auth.confirmPasswordReset(token, password);
      onComplete();
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.fields?.password) setPasswordError(error.fields.password);
        setFormError(error.message);
      } else {
        setFormError("Something went wrong. Try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      <p className="font-mono text-xs font-medium text-violet">Account recovery</p>
      <h1 className="mt-2 text-3xl leading-[1.02] font-extrabold tracking-[-0.03em] sm:text-4xl">
        Choose a new password.
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        Use at least 12 characters. A short sentence works great. This link works once.
      </p>

      <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
        <PasswordInput
          id="reset-new-password"
          label="New password"
          value={password}
          onChange={(value) => {
            setPassword(value);
            setPasswordError(null);
            setFormError(null);
          }}
          autoComplete="new-password"
          placeholder="At least 12 characters"
          error={passwordError ?? undefined}
        />
        <PasswordInput
          id="reset-confirm-password"
          label="Confirm new password"
          value={confirmPassword}
          onChange={(value) => {
            setConfirmPassword(value);
            setConfirmError(null);
            setFormError(null);
          }}
          autoComplete="new-password"
          placeholder="Type it once more"
          error={confirmError ?? undefined}
        />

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
              Updating your password…
            </>
          ) : (
            "Update password"
          )}
        </Button>
      </form>

      <p className="mt-5 text-center text-xs text-muted">
        Link expired or not working?{" "}
        <button
          type="button"
          onClick={onUseNewLink}
          className="rounded-[6px] font-bold text-violet underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet"
        >
          Request a new link
        </button>
      </p>
    </AuthShell>
  );
}
