import { USE_API, apiJson, ApiError } from "../config/api";
import type { Expense } from "../types/expense";
import { DEFAULT_EXPENSE_CURRENCY } from "../types/expense";
import { mockCategories } from "../data/mockCategoriesData";

/** Thrown when the server returns 409 Conflict (expense was already updated). */
export class UpdateConflictError extends Error {
  constructor(
    message: string,
    public readonly currentExpense: Expense
  ) {
    super(message);
    this.name = "UpdateConflictError";
  }
}

/** API response shape (Expense_I, ExpenseDate, etc.) */
interface ApiExpense {
  expense_I: number;
  expenseDate: string;
  expense: string;
  amount: number;
  currency?: string;
  paymentMethod?: number;
  category?: number;
  datePaid?: string;
  createdDateTime?: string;
  modifiedDateTime?: string;
  isSplit?: boolean;
  excludeFromCredit?: boolean;
}

function toExpense(api: ApiExpense): Expense {
  return {
    id: api.expense_I,
    date: api.expenseDate,
    description: api.expense,
    amount: api.amount,
    currency: api.currency ?? DEFAULT_EXPENSE_CURRENCY,
    paymentMethod: api.paymentMethod ?? null,
    category: api.category ?? null,
    datePaid: api.datePaid ?? null,
    createdDateTime: api.createdDateTime,
    modifiedDateTime: api.modifiedDateTime,
    isSplit: api.isSplit ?? false,
    excludeFromCredit: api.excludeFromCredit ?? false,
  };
}

function expenseToApiBody(expense: Omit<Expense, "id"> | Partial<Expense>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if ("date" in expense && expense.date !== undefined) body.ExpenseDate = expense.date;
  if ("description" in expense && expense.description !== undefined) body.Expense = expense.description;
  if ("amount" in expense && expense.amount !== undefined) body.Amount = expense.amount;
  if ("currency" in expense && expense.currency !== undefined) body.Currency = expense.currency;
  if ("paymentMethod" in expense && expense.paymentMethod !== undefined) body.PaymentMethod = expense.paymentMethod;
  if ("category" in expense && expense.category !== undefined) body.Category = expense.category;
  if ("datePaid" in expense && expense.datePaid !== undefined) body.DatePaid = expense.datePaid;
  if ("createdDateTime" in expense && expense.createdDateTime !== undefined) body.CreatedDateTime = expense.createdDateTime;
  if ("modifiedDateTime" in expense && expense.modifiedDateTime !== undefined) body.ModifiedDateTime = expense.modifiedDateTime;
  if ("isSplit" in expense && expense.isSplit !== undefined) body.IsSplit = expense.isSplit;
  if ("excludeFromCredit" in expense && expense.excludeFromCredit !== undefined) body.ExcludeFromCredit = expense.excludeFromCredit;
  return body;
}

// ---------- Mock data (used when USE_API is false) ----------
const mockExpenses: ApiExpense[] = [
  { expense_I: 1, expenseDate: "2026-01-19T00:00:00", expense: "COPA AIRLINES PANAMA PAN", amount: 126.34, currency: DEFAULT_EXPENSE_CURRENCY, paymentMethod: 1, category: 1, datePaid: undefined, createdDateTime: "2026-01-19T12:00:00Z", modifiedDateTime: "2026-01-19T12:00:00Z" },
  { expense_I: 2, expenseDate: "2026-01-22T00:00:00", expense: "Freddy's - custard", amount: 5.51, currency: DEFAULT_EXPENSE_CURRENCY, paymentMethod: 1, category: 2, datePaid: undefined, createdDateTime: "2026-01-22T12:00:00Z", modifiedDateTime: "2026-01-22T12:00:00Z" },
  { expense_I: 3, expenseDate: "2026-01-22T00:00:00", expense: "WALMART.COM - David birthday present - couch", amount: 83.30, currency: DEFAULT_EXPENSE_CURRENCY, paymentMethod: 1, category: 3, datePaid: undefined, createdDateTime: "2026-01-22T12:00:00Z", modifiedDateTime: "2026-01-22T12:00:00Z" },
  { expense_I: 4, expenseDate: "2026-01-23T00:00:00", expense: "Gas Station", amount: 45.0, currency: DEFAULT_EXPENSE_CURRENCY, paymentMethod: 1, category: 4, datePaid: undefined, createdDateTime: "2026-01-23T12:00:00Z", modifiedDateTime: "2026-01-23T12:00:00Z" },
  { expense_I: 5, expenseDate: "2026-01-24T00:00:00", expense: "Ross - return lita shoes", amount: 21.79, currency: DEFAULT_EXPENSE_CURRENCY, paymentMethod: 1, category: 1, datePaid: undefined, createdDateTime: "2026-01-24T12:00:00Z", modifiedDateTime: "2026-01-24T12:00:00Z" },
  { expense_I: 6, expenseDate: "2026-01-25T00:00:00", expense: "AMAZON - Luca Christmas gift", amount: 15.99, currency: DEFAULT_EXPENSE_CURRENCY, paymentMethod: 1, category: 8, datePaid: undefined, createdDateTime: "2026-01-25T12:00:00Z", modifiedDateTime: "2026-01-25T12:00:00Z" },
  { expense_I: 7, expenseDate: "2026-01-26T00:00:00", expense: "Pharmacy - Prescription", amount: 32.5, currency: DEFAULT_EXPENSE_CURRENCY, paymentMethod: 1, category: 5, datePaid: undefined, createdDateTime: "2026-01-26T12:00:00Z", modifiedDateTime: "2026-01-26T12:00:00Z" },
  { expense_I: 8, expenseDate: "2026-01-27T00:00:00", expense: "Groceries - Whole Foods", amount: 125.5, currency: DEFAULT_EXPENSE_CURRENCY, paymentMethod: 1, category: 6, datePaid: undefined, createdDateTime: "2026-01-27T12:00:00Z", modifiedDateTime: "2026-01-27T12:00:00Z" },
  { expense_I: 9, expenseDate: "2026-01-28T00:00:00", expense: "Outdoor Equipment", amount: 89.25, currency: DEFAULT_EXPENSE_CURRENCY, paymentMethod: 1, category: 7, datePaid: undefined, createdDateTime: "2026-01-28T12:00:00Z", modifiedDateTime: "2026-01-28T12:00:00Z" },
  { expense_I: 10, expenseDate: "2026-01-20T00:00:00", expense: "Exito - mercado", amount: 86500, currency: "COP", paymentMethod: 1, category: 6, datePaid: undefined, createdDateTime: "2026-01-20T12:00:00Z", modifiedDateTime: "2026-01-20T12:00:00Z" },
];

let lastMockConflictModified: string | null = null;

export type { Expense };

/**
 * Get expenses with optional filters.
 * When USE_API: GET /api/expenses (month, paymentMethod, datePaidNull, currency). Search is applied client-side if provided.
 */
export async function getExpenses(params?: {
  month?: string;
  search?: string;
  paymentMethod?: number;
  datePaidNull?: boolean;
  currency?: string;
  signal?: AbortSignal;
}): Promise<Expense[]> {
  if (USE_API) {
    const searchParams = new URLSearchParams();
    if (params?.month) searchParams.set("month", params.month);
    if (params?.paymentMethod != null) searchParams.set("paymentMethod", String(params.paymentMethod));
    if (params?.datePaidNull != null) searchParams.set("datePaidNull", String(params.datePaidNull));
    if (params?.datePaidNull) searchParams.set("currency", params.currency ?? DEFAULT_EXPENSE_CURRENCY);
    const qs = searchParams.toString();
    const data = await apiJson<ApiExpense[]>(`/api/expenses${qs ? `?${qs}` : ""}`, { signal: params?.signal }, "Failed to fetch expenses");
    let list = (Array.isArray(data) ? data : []).map(toExpense);
    if (params?.search?.trim()) {
      const term = params.search.trim().toLowerCase();
      list = list.filter(
        (exp) =>
          (exp.description && exp.description.toLowerCase().includes(term)) ||
          (exp.category != null && String(exp.category).includes(term)) ||
          (exp.amount != null && String(exp.amount).includes(term))
      );
    }
    return list;
  }

  let filtered = [...mockExpenses];
  if (params?.month) filtered = filtered.filter((exp) => exp.expenseDate.substring(0, 7) === params.month);
  if (params?.paymentMethod != null) filtered = filtered.filter((exp) => exp.paymentMethod === params.paymentMethod);
  if (params?.datePaidNull) {
    const currency = params.currency ?? DEFAULT_EXPENSE_CURRENCY;
    filtered = filtered.filter(
      (exp) => exp.datePaid == null && (exp.currency ?? DEFAULT_EXPENSE_CURRENCY) === currency
    );
  }
  if (params?.search?.trim()) {
    const term = params.search.trim().toLowerCase();
    filtered = filtered.filter(
      (exp) =>
        (exp.expense && exp.expense.toLowerCase().includes(term)) ||
        (exp.category != null && exp.category.toString().includes(term)) ||
        (exp.amount != null && exp.amount.toString().includes(term))
    );
  }
  return filtered.map(toExpense);
}

export interface SearchExpensesParams {
  fromDate: string;
  toDate: string;
  search?: string;
  category?: number;
  includeChildCategories?: boolean;
  signal?: AbortSignal;
}

/**
 * Search expenses by date range with optional description or category filter.
 * When USE_API: GET /api/expenses?fromDate=&toDate=&search=&category=&includeChildCategories=
 */
export async function searchExpenses(params: SearchExpensesParams): Promise<Expense[]> {
  const searchTerm = params.search?.trim();
  const hasSearch = Boolean(searchTerm);
  const hasCategory = params.category != null;

  if (USE_API) {
    const searchParams = new URLSearchParams();
    searchParams.set("fromDate", params.fromDate);
    searchParams.set("toDate", params.toDate);
    if (hasSearch) searchParams.set("search", searchTerm!);
    if (hasCategory) searchParams.set("category", String(params.category));
    if (params.includeChildCategories) searchParams.set("includeChildCategories", "true");
    const data = await apiJson<ApiExpense[]>(
      `/api/expenses?${searchParams.toString()}`,
      { signal: params.signal },
      "Failed to search expenses"
    );
    return (Array.isArray(data) ? data : []).map(toExpense);
  }

  let filtered = mockExpenses.filter((exp) => {
    const date = exp.expenseDate.substring(0, 10);
    return date >= params.fromDate && date <= params.toDate;
  });

  if (hasSearch) {
    const term = searchTerm!.toLowerCase();
    filtered = filtered.filter(
      (exp) => exp.expense && exp.expense.toLowerCase().includes(term)
    );
  }

  if (hasCategory) {
    const categoryIds = new Set<number>([params.category!]);
    if (params.includeChildCategories) {
      mockCategories
        .filter((c) => c.parentCategory_I === params.category)
        .forEach((c) => categoryIds.add(c.category_I));
    }
    filtered = filtered.filter(
      (exp) => exp.category != null && categoryIds.has(exp.category)
    );
  }

  return filtered.map(toExpense);
}

/**
 * Get a single expense by ID.
 * When USE_API: GET /api/expenses/{id}
 */
export async function getExpense(id: number): Promise<Expense | null> {
  if (USE_API) {
    try {
      const data = await apiJson<ApiExpense>(`/api/expenses/${id}`, {}, "Failed to fetch expense");
      return data ? toExpense(data) : null;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }
  const api = mockExpenses.find((exp) => exp.expense_I === id);
  return api ? toExpense(api) : null;
}

/**
 * Update an expense (PATCH).
 * When USE_API: PATCH /api/expenses/{id}. On 409, throws UpdateConflictError with current expense.
 */
export async function updateExpense(id: number, updates: Partial<Expense>): Promise<Expense> {
  if (USE_API) {
    try {
      const data = await apiJson<ApiExpense>(`/api/expenses/${id}`, {
        method: "PATCH",
        body: JSON.stringify(expenseToApiBody(updates)),
      }, "Failed to update expense");
      if (!data) throw new Error("Update failed: no response body");
      return toExpense(data);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.body && typeof e.body === "object" && "expense_I" in e.body) {
        throw new UpdateConflictError("Expense was updated by someone else.", toExpense(e.body as ApiExpense));
      }
      throw e;
    }
  }

  const index = mockExpenses.findIndex((exp) => exp.expense_I === id);
  if (index === -1) throw new Error("Expense not found");
  if (updates.modifiedDateTime && lastMockConflictModified && updates.modifiedDateTime === lastMockConflictModified) {
    lastMockConflictModified = null;
    Object.assign(mockExpenses[index], {
      expenseDate: updates.date ?? mockExpenses[index].expenseDate,
      expense: updates.description ?? mockExpenses[index].expense,
      amount: updates.amount ?? mockExpenses[index].amount,
      currency: "currency" in updates ? updates.currency ?? DEFAULT_EXPENSE_CURRENCY : mockExpenses[index].currency,
      paymentMethod: "paymentMethod" in updates ? updates.paymentMethod ?? undefined : mockExpenses[index].paymentMethod,
      category: "category" in updates ? updates.category ?? undefined : mockExpenses[index].category,
      datePaid: "datePaid" in updates ? updates.datePaid ?? undefined : mockExpenses[index].datePaid,
      modifiedDateTime: new Date().toISOString(),
    });
    return toExpense(mockExpenses[index]);
  }
  // Optional: set to true to simulate 409 on first update for testing
  const mockConflictForTest = false;
  if (mockConflictForTest) {
    const serverModified = new Date(Date.now() - 60000).toISOString();
    lastMockConflictModified = serverModified;
    const currentFromServer = toExpense(mockExpenses[index]);
    throw new UpdateConflictError("Expense was updated by someone else.", {
      ...currentFromServer,
      modifiedDateTime: serverModified,
      description: currentFromServer.description + " (updated elsewhere)",
    });
  }
  Object.assign(mockExpenses[index], {
    expenseDate: updates.date ?? mockExpenses[index].expenseDate,
    expense: updates.description ?? mockExpenses[index].expense,
    amount: updates.amount ?? mockExpenses[index].amount,
    currency: "currency" in updates ? updates.currency ?? DEFAULT_EXPENSE_CURRENCY : mockExpenses[index].currency,
    paymentMethod: "paymentMethod" in updates ? updates.paymentMethod ?? undefined : mockExpenses[index].paymentMethod,
    category: "category" in updates ? updates.category ?? undefined : mockExpenses[index].category,
    datePaid: "datePaid" in updates ? updates.datePaid ?? undefined : mockExpenses[index].datePaid,
    modifiedDateTime: new Date().toISOString(),
  });
  return toExpense(mockExpenses[index]);
}

/**
 * Create a new expense.
 * When USE_API: POST /api/expenses
 */
export async function createExpense(expense: Omit<Expense, "id">): Promise<Expense> {
  if (USE_API) {
    const body = expenseToApiBody({
      ...expense,
      currency: expense.currency ?? DEFAULT_EXPENSE_CURRENCY,
    });
    const data = await apiJson<ApiExpense>("/api/expenses", { method: "POST", body: JSON.stringify(body) }, "Failed to create expense");
    if (!data) throw new Error("Create failed: no response body");
    return toExpense(data);
  }
  const nextId = Math.max(0, ...mockExpenses.map((e) => e.expense_I)) + 1;
  const now = new Date().toISOString();
  const api: ApiExpense = {
    expense_I: nextId,
    expenseDate: expense.date,
    expense: expense.description,
    amount: expense.amount,
    currency: expense.currency ?? DEFAULT_EXPENSE_CURRENCY,
    paymentMethod: expense.paymentMethod ?? undefined,
    category: expense.category ?? undefined,
    datePaid: expense.datePaid ?? undefined,
    createdDateTime: now,
    modifiedDateTime: now,
  };
  mockExpenses.push(api);
  return toExpense(api);
}

/**
 * Delete an expense.
 * When USE_API: DELETE /api/expenses/{id}
 */
export async function deleteExpense(id: number): Promise<void> {
  if (USE_API) {
    try {
      await apiJson(`/api/expenses/${id}`, { method: "DELETE" }, "Failed to delete expense");
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return;
      throw e;
    }
    return;
  }
  const index = mockExpenses.findIndex((exp) => exp.expense_I === id);
  if (index !== -1) mockExpenses.splice(index, 1);
}

/**
 * Bulk update expenses.
 * When USE_API: PATCH /api/expenses/bulk with body { Ids, ExpenseDate?, Category?, setCategoryToNull?, DatePaid?, setDatePaidToNull?, ExcludeFromCredit? }
 */
export async function bulkUpdateExpenses(ids: number[], updates: Partial<Expense>): Promise<void> {
  if (USE_API) {
    const body: Record<string, unknown> = { Ids: ids };
    if (updates.date != null) body.ExpenseDate = updates.date;
    if (updates.category !== undefined) body.Category = updates.category;
    if (updates.datePaid !== undefined) body.DatePaid = updates.datePaid;
    if (updates.excludeFromCredit !== undefined) body.ExcludeFromCredit = updates.excludeFromCredit;
    await apiJson("/api/expenses/bulk", { method: "PATCH", body: JSON.stringify(body) }, "Failed to bulk update expenses");
    return;
  }
  const patch = expenseToApiBody(updates);
  ids.forEach((id) => {
    const index = mockExpenses.findIndex((exp) => exp.expense_I === id);
    if (index !== -1) {
      if (patch.ExpenseDate != null) mockExpenses[index].expenseDate = patch.ExpenseDate as string;
      if (patch.Category !== undefined) mockExpenses[index].category = patch.Category as number;
      if (patch.DatePaid !== undefined) mockExpenses[index].datePaid = patch.DatePaid as string;
      if (patch.ExcludeFromCredit !== undefined) mockExpenses[index].excludeFromCredit = patch.ExcludeFromCredit as boolean;
      mockExpenses[index].modifiedDateTime = new Date().toISOString();
    }
  });
}

/**
 * Bulk delete expenses.
 * When USE_API: DELETE /api/expenses/bulk with body { Ids }
 */
export async function bulkDeleteExpenses(ids: number[]): Promise<void> {
  if (USE_API) {
    await apiJson("/api/expenses/bulk", { method: "DELETE", body: JSON.stringify({ Ids: ids }) }, "Failed to bulk delete expenses");
    return;
  }
  ids.forEach((id) => {
    const index = mockExpenses.findIndex((exp) => exp.expense_I === id);
    if (index !== -1) mockExpenses.splice(index, 1);
  });
}
