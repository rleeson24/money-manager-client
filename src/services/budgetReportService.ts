import { USE_API, apiJson } from "../config/api";
import { getCategories } from "./categoryService";
import { getExpenses } from "./expenseService";
import { getExpenseSplits } from "./expenseSplitService";
import {
  buildBudgetReport,
  listBudgetReportExpenses,
  type BudgetCurrency,
  type BudgetReport,
  type BudgetReportCategory,
  type BudgetReportExpense,
  type BudgetReportLine,
} from "../utils/budgetReport";
import type { Expense } from "../types/expense";

export type { BudgetCurrency, BudgetReport, BudgetReportCategory, BudgetReportExpense, BudgetReportLine };

function expenseCurrency(expense: Expense): string {
  const value = expense.currency?.trim();
  return value ? value.toUpperCase() : "USD";
}

export async function getBudgetReport(
  month: string,
  currency: BudgetCurrency,
  signal?: AbortSignal
): Promise<BudgetReport> {
  if (USE_API) {
    const path = currency === "COP" ? "/api/reports/cop" : "/api/reports/budget";
    const data = await apiJson<BudgetReport>(
      `${path}?month=${encodeURIComponent(month)}`,
      { signal },
      "Failed to load budget report"
    );
    if (!data) throw new Error("Failed to load budget report");
    return {
      month: data.month,
      currency: data.currency === "COP" ? "COP" : currency,
      totalSpent: data.totalSpent,
      transactionCount: data.transactionCount,
      categories: (data.categories ?? []).map((category) => ({
        ...category,
        lines: category.lines ?? [],
      })),
    };
  }

  const [expenses, categories] = await Promise.all([
    getExpenses({ month, signal }),
    getCategories(signal, false),
  ]);
  const inCurrency = expenses.filter((expense) => expenseCurrency(expense) === currency);
  const splitExpenses = inCurrency.filter((expense) => expense.isSplit);
  const splits = (
    await Promise.all(splitExpenses.map((expense) => getExpenseSplits(Number(expense.id))))
  ).flat();
  return { ...buildBudgetReport(month, inCurrency, splits, categories), currency };
}

export async function getBudgetReportExpenses(
  month: string,
  currency: BudgetCurrency,
  categoryId: number | null,
  includeChildren: boolean,
  signal?: AbortSignal
): Promise<BudgetReportExpense[]> {
  if (USE_API) {
    const path = currency === "COP" ? "/api/reports/cop/expenses" : "/api/reports/budget/expenses";
    const searchParams = new URLSearchParams();
    searchParams.set("month", month);
    if (categoryId != null) searchParams.set("categoryId", String(categoryId));
    if (includeChildren) searchParams.set("includeChildren", "true");
    const data = await apiJson<BudgetReportExpense[]>(
      `${path}?${searchParams.toString()}`,
      { signal },
      "Failed to load category expenses"
    );
    return Array.isArray(data) ? data : [];
  }

  const [expenses, categories] = await Promise.all([
    getExpenses({ month, signal }),
    getCategories(signal, false),
  ]);
  const inCurrency = expenses.filter((expense) => expenseCurrency(expense) === currency);
  const splitExpenses = inCurrency.filter((expense) => expense.isSplit);
  const splits = (
    await Promise.all(splitExpenses.map((expense) => getExpenseSplits(Number(expense.id))))
  ).flat();
  return listBudgetReportExpenses(inCurrency, splits, categories, categoryId, includeChildren);
}
