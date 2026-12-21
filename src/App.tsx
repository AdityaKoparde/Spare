import type { ReactNode } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { LoaderCircle } from "lucide-react";
import { DeskBackground } from "@/components/AuroraBackground";
import AuthPage from "@/components/AuthPage";
import Dashboard from "@/components/Dashboard";
import Landing from "@/components/Landing";
import ResetPasswordPage from "@/components/ResetPasswordPage";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, useAuth } from "@/context/AuthContext";

function FullPageLoader() {
  return (
    <div className="grid min-h-screen place-items-center px-4" role="status" aria-live="polite">
      <div className="flex items-center gap-3 rounded-[12px] border-2 border-ink bg-paper px-5 py-3.5 text-sm font-semibold text-ink shadow-[4px_4px_0_rgba(10,4,28,0.5)]">
        <LoaderCircle className="size-4 animate-spin text-violet" aria-hidden="true" />
        Opening your ledger…
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/auth" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

function NotFoundPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center px-4 py-10 text-center">
      <div className="paper-sheet w-full rounded-[20px] p-7 sm:p-11">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <p className="mt-7 font-mono text-xs text-violet">404</p>
        <h1 className="mt-2 text-4xl font-extrabold sm:text-5xl">
          This page slipped through the cracks.
        </h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted sm:text-base">
          The address does not match a page in Spare. Head back and pick up where you left off.
        </p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild>
            <Link to="/">Back to home</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link to="/app">Open your ledger</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="relative min-h-screen">
          <DeskBackground />
          <div className="relative z-10">
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route
                path="/app"
                element={
                  <ProtectedRoute>
                    <Dashboard />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </div>
        </div>
        <Toaster position="bottom-right" />
      </AuthProvider>
    </BrowserRouter>
  );
}
