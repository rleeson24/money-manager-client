import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
} from "../components/chatGPTUIComponents";
import { isAbortError } from "../config/api";
import { useApiReady } from "../hooks/useApiReady";
import {
  getBudgetReport,
  getBudgetReportExpenses,
  type BudgetCurrency,
  type BudgetReport,
  type BudgetReportCategory,
  type BudgetReportExpense,
} from "../services/budgetReportService";
import "./BudgetReportPage.css";

function currentMonthValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(month: string, delta: number): string {
  const [year, monthIndex] = month.split("-").map(Number);
  const date = new Date(year, monthIndex - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(month: string): string {
  const [year, monthIndex] = month.split("-").map(Number);
  return new Date(year, monthIndex - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

function formatCurrency(amount: number, currency: BudgetCurrency): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: currency === "USD" ? "symbol" : "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatShare(amount: number, percent: number): string {
  if (amount <= 0) return "—";
  return `${percent.toFixed(1)}%`;
}

type CategorySelection = {
  categoryId: number | null;
  includeChildren: boolean;
  name: string;
};

export default function BudgetReportPage({ currency }: { currency: BudgetCurrency }) {
  const apiReady = useApiReady();
  const [month, setMonth] = useState(currentMonthValue);
  const [report, setReport] = useState<BudgetReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<CategorySelection | null>(null);

  useEffect(() => {
    if (!apiReady) return;
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    getBudgetReport(month, currency, ac.signal)
      .then((data) => {
        if (!ac.signal.aborted) setReport(data);
      })
      .catch((err: unknown) => {
        if (ac.signal.aborted || isAbortError(err)) return;
        console.error("Error loading budget report:", err);
        setError("Failed to load the budget report.");
        setReport(null);
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [month, currency, apiReady]);

  const spending = useMemo(
    () => (report?.categories ?? []).filter((category) => category.amount > 0),
    [report]
  );
  const credits = useMemo(
    () => (report?.categories ?? []).filter((category) => category.amount < 0),
    [report]
  );
  const largest = spending[0] ?? null;
  const uncategorized = spending.find((category) => category.categoryId == null) ?? null;
  const monthLabel = formatMonthLabel(month);

  return (
    <div className="budget-report-page">
      <Card className="budget-report-card">
        <div className="budget-report-toolbar">
          <div className="budget-report-month">
            <label htmlFor={`budget-month-${currency}`}>Month</label>
            <div className="budget-report-month__controls">
              <Button
                type="button"
                variant="secondary"
                aria-label="Previous month"
                onClick={() => setMonth((current) => shiftMonth(current, -1))}
              >
                ‹
              </Button>
              <Input
                id={`budget-month-${currency}`}
                type="month"
                value={month}
                onChange={(event) => {
                  if (event.target.value) setMonth(event.target.value);
                }}
              />
              <Button
                type="button"
                variant="secondary"
                aria-label="Next month"
                onClick={() => setMonth((current) => shiftMonth(current, 1))}
              >
                ›
              </Button>
            </div>
          </div>
          <p className="budget-report-intro">
            {currency} spending for {monthLabel}, grouped so you can set next month&apos;s category budgets.
          </p>
        </div>

        {error ? <div className="budget-report-error">{error}</div> : null}

        {loading ? (
          <div className="budget-report-status">Loading budget report...</div>
        ) : report && spending.length === 0 && credits.length === 0 ? (
          <div className="budget-report-status">No {currency} expenses recorded for {monthLabel}.</div>
        ) : report ? (
          <div className="budget-report-body">
            <div className="budget-report-summary">
              <div>
                <span className="budget-report-summary__label">Spent</span>
                <strong>{formatCurrency(report.totalSpent, currency)}</strong>
              </div>
              <div>
                <span className="budget-report-summary__label">Largest category</span>
                <strong>{largest ? largest.name : "—"}</strong>
                {largest ? (
                  <span className="budget-report-summary__detail">
                    {formatCurrency(largest.amount, currency)} · {formatShare(largest.amount, largest.percentOfTotal)}
                  </span>
                ) : null}
              </div>
              <div>
                <span className="budget-report-summary__label">Transactions</span>
                <strong>{report.transactionCount}</strong>
              </div>
            </div>

            {uncategorized ? (
              <div className="budget-report-callout">
                {formatCurrency(uncategorized.amount, currency)} is uncategorized. Assign categories before you
                use this month to plan the next one.
              </div>
            ) : null}

            {spending.length > 0 ? (
              <ReportTable
                headingId={`budget-spending-heading-${currency}`}
                title={credits.length > 0 ? "Spending" : "Spending by category"}
                categories={spending}
                totalLabel="Total spent"
                totalAmount={report.totalSpent}
                showShare
                currency={currency}
                onSelectCategory={setSelection}
              />
            ) : (
              <div className="budget-report-status">No {currency} spending recorded for {monthLabel}.</div>
            )}

            {credits.length > 0 ? (
              <ReportTable
                headingId={`budget-credits-heading-${currency}`}
                title="Income and credits"
                categories={credits}
                totalLabel="Total credits"
                totalAmount={credits.reduce((sum, category) => sum + category.amount, 0)}
                showShare={false}
                currency={currency}
                onSelectCategory={setSelection}
              />
            ) : null}

            <p className="budget-report-note">
              Only {currency} expenses are included. Child categories roll up to their parent, which is
              the amount to budget for that group. Split purchases count under each split category.
              Refunds reduce the category they belong to. Share compares each amount with total spending.
            </p>
          </div>
        ) : null}
      </Card>
      <CategoryExpensesDialog
        selection={selection}
        month={month}
        monthLabel={monthLabel}
        currency={currency}
        apiReady={apiReady}
        onClose={() => setSelection(null)}
      />
    </div>
  );
}

function ReportTable({
  headingId,
  title,
  categories,
  totalLabel,
  totalAmount,
  showShare,
  currency,
  onSelectCategory,
}: {
  headingId: string;
  title: string;
  categories: BudgetReportCategory[];
  totalLabel: string;
  totalAmount: number;
  showShare: boolean;
  currency: BudgetCurrency;
  onSelectCategory: (selection: CategorySelection) => void;
}) {
  const transactionCount = categories.reduce((sum, category) => sum + category.transactionCount, 0);

  return (
    <section className="budget-report-section" aria-labelledby={headingId}>
      <h2 id={headingId} className="budget-report-section__title">
        {title}
      </h2>
      <div className="budget-report-table-wrap">
        <table className="budget-report-table">
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col" className="budget-report-num">
                Amount
              </th>
              <th scope="col" className="budget-report-share-col">
                Share
              </th>
              <th scope="col" className="budget-report-num">
                Transactions
              </th>
            </tr>
          </thead>
          <tbody>
            {categories.map((category) => (
              <CategoryRows
                key={category.categoryId ?? "uncategorized"}
                category={category}
                showShare={showShare}
                currency={currency}
                onSelectCategory={onSelectCategory}
              />
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{totalLabel}</th>
              <td className={`budget-report-num ${totalAmount < 0 ? "budget-report-amount--credit" : ""}`}>
                {formatCurrency(totalAmount, currency)}
              </td>
              <td>{showShare && totalAmount > 0 ? "100%" : "—"}</td>
              <td className="budget-report-num">{transactionCount}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function CategoryRows({
  category,
  showShare,
  currency,
  onSelectCategory,
}: {
  category: BudgetReportCategory;
  showShare: boolean;
  currency: BudgetCurrency;
  onSelectCategory: (selection: CategorySelection) => void;
}) {
  const hasLines = category.lines.length > 0;
  return (
    <>
      <tr className={hasLines ? "budget-report-row budget-report-row--parent" : "budget-report-row"}>
        <th scope="row">
          <CategoryNameButton
            name={category.name}
            onClick={() =>
              onSelectCategory({
                categoryId: category.categoryId,
                includeChildren: hasLines,
                name: category.name,
              })
            }
          />
        </th>
        <AmountCell amount={category.amount} currency={currency} />
        <td>{showShare ? <Share amount={category.amount} percent={category.percentOfTotal} /> : "—"}</td>
        <td className="budget-report-num">{category.transactionCount}</td>
      </tr>
      {category.lines.map((line) => (
        <tr
          key={`${line.categoryId ?? "none"}-${line.isDirect ? "direct" : "child"}`}
          className="budget-report-row budget-report-row--child"
        >
          <th scope="row">
            <CategoryNameButton
              name={line.name}
              suffix={line.isDirect ? " assigned directly" : undefined}
              onClick={() =>
                onSelectCategory({
                  categoryId: line.categoryId,
                  includeChildren: false,
                  name: line.isDirect ? `${line.name} (assigned directly)` : line.name,
                })
              }
            />
          </th>
          <AmountCell amount={line.amount} currency={currency} />
          <td>{showShare ? <Share amount={line.amount} percent={line.percentOfTotal} /> : "—"}</td>
          <td className="budget-report-num">{line.transactionCount}</td>
        </tr>
      ))}
    </>
  );
}

function CategoryNameButton({
  name,
  suffix,
  onClick,
}: {
  name: string;
  suffix?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="budget-report-category-button" onClick={onClick}>
      {name}
      {suffix ? <span className="budget-report-direct">{suffix}</span> : null}
    </button>
  );
}

function CategoryExpensesDialog({
  selection,
  month,
  monthLabel,
  currency,
  apiReady,
  onClose,
}: {
  selection: CategorySelection | null;
  month: string;
  monthLabel: string;
  currency: BudgetCurrency;
  apiReady: boolean;
  onClose: () => void;
}) {
  const [lines, setLines] = useState<BudgetReportExpense[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selection) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selection, onClose]);

  useEffect(() => {
    if (!selection || !apiReady) return;
    const ac = new AbortController();
    setLines(null);
    setLoading(true);
    setError(null);
    getBudgetReportExpenses(
      month,
      currency,
      selection.categoryId,
      selection.includeChildren,
      ac.signal
    )
      .then((data) => {
        if (!ac.signal.aborted) setLines(data);
      })
      .catch((err: unknown) => {
        if (ac.signal.aborted || isAbortError(err)) return;
        console.error("Error loading category expenses:", err);
        setError("Failed to load expenses for this category.");
        setLines(null);
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [selection, month, currency, apiReady]);

  if (!selection) return null;

  const total = (lines ?? []).reduce((sum, line) => sum + line.amount, 0);

  return (
    <Dialog open>
      <DialogContent className="max-w-3xl">
        <div className="budget-report-dialog-toolbar">
          <DialogHeader>
            <DialogTitle>{selection.name}</DialogTitle>
          </DialogHeader>
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
        <p className="budget-report-dialog-intro">
          {currency} expenses for {monthLabel} included in this row.
        </p>
        {error ? <div className="budget-report-error">{error}</div> : null}
        {loading ? (
          <div className="budget-report-dialog-status">Loading expenses...</div>
        ) : lines && lines.length === 0 ? (
          <div className="budget-report-dialog-status">No expenses for this category.</div>
        ) : lines ? (
          <div className="budget-report-table-wrap">
            <table className="budget-report-dialog-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Expense</th>
                  <th scope="col">Category</th>
                  <th scope="col" className="budget-report-num">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => (
                  <tr key={`${line.date}-${line.categoryId ?? "none"}-${index}`}>
                    <td>{line.date?.substring(0, 10) ?? ""}</td>
                    <td>{line.description}</td>
                    <td>{line.categoryName}</td>
                    <td className={`budget-report-num ${line.amount < 0 ? "budget-report-amount--credit" : ""}`}>
                      {formatCurrency(line.amount, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={3}>
                    Total
                  </th>
                  <td className={`budget-report-num ${total < 0 ? "budget-report-amount--credit" : ""}`}>
                    {formatCurrency(total, currency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AmountCell({ amount, currency }: { amount: number; currency: BudgetCurrency }) {
  return (
    <td className={`budget-report-num ${amount < 0 ? "budget-report-amount--credit" : ""}`}>
      {formatCurrency(amount, currency)}
    </td>
  );
}

function Share({ amount, percent }: { amount: number; percent: number }) {
  if (amount <= 0) return <span className="budget-report-share__empty">—</span>;
  return (
    <span className="budget-report-share">
      <span className="budget-report-share__label">{formatShare(amount, percent)}</span>
      <span className="budget-report-share__track" aria-hidden>
        <span
          className="budget-report-share__bar"
          style={{ width: `${Math.min(percent, 100)}%` }}
        />
      </span>
    </span>
  );
}
