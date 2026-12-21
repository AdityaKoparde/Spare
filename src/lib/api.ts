import type { ApiError, Expense, PublicUser } from "@shared/types";
import type { CategoryId } from "@shared/categories";
import type { CurrencyCode } from "@shared/types";

export class ApiClientError extends Error {
  status: number;
  fields?: Record<string, string>;

  constructor(message: string, status: number, fields?: Record<string, string>) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.fields = fields;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  const method = (init.method ?? "GET").toUpperCase();

  if (method !== "GET" && method !== "HEAD") {
    headers.set("X-Requested-With", "XMLHttpRequest");
  }
  if (init.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers,
      credentials: "same-origin",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiClientError("Could not reach the server. Check your connection and try again.", 0);
  }

  if (response.status === 204) return undefined as T;

  let payload: unknown = null;
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const apiError = (payload && typeof payload === "object" ? payload : null) as Partial<ApiError> | null;
    const message =
      typeof apiError?.error === "string" && apiError.error.trim()
        ? apiError.error
        : "Something went wrong. Try again.";
    const fields =
      apiError?.fields && typeof apiError.fields === "object"
        ? apiError.fields
        : undefined;
    throw new ApiClientError(message, response.status, fields);
  }

  return payload as T;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface ExpenseInput {
  amount: string;
  description: string;
  category: CategoryId;
  spentOn: string;
}

export type ExpenseUpdateInput = Partial<ExpenseInput>;

export interface SettingsInput {
  name?: string;
  currency?: CurrencyCode;
  monthlyBudget?: string | null;
}

export const api = {
  auth: {
    me: (signal?: AbortSignal) =>
      request<{ user: PublicUser | null }>("/api/auth/me", { signal }),
    register: (input: RegisterInput) =>
      request<{ ok: true }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    login: (input: LoginInput) =>
      request<{ user: PublicUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    logout: () => request<void>("/api/auth/logout", { method: "POST", body: "{}" }),
    requestPasswordReset: (email: string) =>
      request<{ ok: true }>("/api/auth/password-reset/request", {
        method: "POST",
        body: JSON.stringify({ email }),
      }),
    confirmPasswordReset: (token: string, password: string) =>
      request<{ ok: true }>("/api/auth/password-reset/confirm", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      }),
  },
  expenses: {
    list: (month: string, signal?: AbortSignal) =>
      request<{ month: string; expenses: Expense[] }>(
        `/api/expenses?month=${encodeURIComponent(month)}`,
        { signal },
      ),
    create: (input: ExpenseInput) =>
      request<{ expense: Expense }>("/api/expenses", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (id: string, input: ExpenseUpdateInput) =>
      request<{ expense: Expense }>(`/api/expenses/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    remove: (id: string) =>
      request<void>(`/api/expenses/${encodeURIComponent(id)}`, { method: "DELETE" }),
  },
  settings: {
    update: (input: SettingsInput) =>
      request<{ user: PublicUser }>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
  },
};
