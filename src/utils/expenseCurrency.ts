import type { Expense } from "../types/expense";

export const EXPENSE_CURRENCIES = ["USD", "COP"] as const;
export type ExpenseCurrency = (typeof EXPENSE_CURRENCIES)[number];

/** Blank and any non-COP code count as USD, matching how expenses are stored. */
export function expenseCurrencyOf(expense: Pick<Expense, "currency">): ExpenseCurrency {
  const value = expense.currency?.trim().toUpperCase();
  return value === "COP" ? "COP" : "USD";
}

export function formatExpenseAmount(amount: number, currency: ExpenseCurrency): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: currency === "USD" ? "symbol" : "code",
  }).format(amount);
}
