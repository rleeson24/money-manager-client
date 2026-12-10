import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useNavigate } from "react-router-dom";
import ReactSelect, { SingleValue } from "react-select";
import {
  Card,
  Input,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../components/chatGPTUIComponents";
import { bulkUpdateExpenses, deleteExpense, getExpenses, updateExpense, type Expense } from "../services/expenseService";
import { getPaymentMethods, type PaymentMethod } from "../services/paymentMethodService";
import { getCategories, type Category } from "../services/categoryService";
import {
  buildGroupedCategoryOptions,
  getCategoryLabel,
  resolveCategorySelectValue,
} from "../utils/categoryOptions";
import PageHeader from "../components/PageHeader";
import { isAbortError } from "../config/api";
import { sanitizeAmountInput, formatAmountForBlur } from "../utils/amountInput";
import "./CreditCardExpenses.css";

const creditCardTableColGroup = (
  <colgroup>
    <col style={{ width: 40 }} />
    <col style={{ width: 128 }} />
    <col />
    <col style={{ width: 112 }} />
    <col />
    <col style={{ width: 128 }} />
    <col style={{ width: 48 }} />
  </colgroup>
);

interface CellState {
  [key: string]: boolean;
}

type SortDirection = "asc" | "desc" | null;
type SortColumn =
  | "date"
  | "description"
  | "amount"
  | "category"
  | "datePaid"
  | null;

export default function CreditCardExpenses() {
  const navigate = useNavigate();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<number | null>(null);
  const [dirtyCells, setDirtyCells] = useState<CellState>({});
  const [errorCells, setErrorCells] = useState<CellState>({});
  const [sortColumn, setSortColumn] = useState<SortColumn>("date");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [loading, setLoading] = useState(false);
  const [exclusionPending, setExclusionPending] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingAmount, setEditingAmount] = useState<Record<number, string>>({});
  const [focusedAmountId, setFocusedAmountId] = useState<number | null>(null);
  const undoStack = useRef<Expense[][]>([]);
  const debounceRef = useRef<{ [key: string]: ReturnType<typeof setTimeout> }>({});
  const loadExpensesAbortRef = useRef<AbortController | null>(null);
  const excludeAllRef = useRef<HTMLInputElement>(null);

  const paymentMethodOptions = useMemo(
    () =>
      paymentMethods.map((pm) => ({
        value: pm.id.toString(),
        label: pm.PaymentMethod,
      })),
    [paymentMethods]
  );

  const categoryOptions = useMemo(
    () => buildGroupedCategoryOptions(categories, { activeOnly: true }),
    [categories]
  );

  // Load payment methods and set default to "Discover"
  useEffect(() => {
    const ac = new AbortController();

    const loadPaymentMethods = async () => {
      try {
        const data = await getPaymentMethods(ac.signal);
        if (ac.signal.aborted) return;
        setPaymentMethods(data);

        // Find and set "Discover" as default
        const discover = data.find((pm: PaymentMethod) =>
          pm.PaymentMethod.toLowerCase() === "discover credit"
        );
        if (discover) {
          setSelectedPaymentMethod(discover.id);
        } else if (data.length > 0) {
          // Fallback to first payment method if Discover not found
          setSelectedPaymentMethod(data[0].id);
        }
      } catch (err: unknown) {
        if (ac.signal.aborted || isAbortError(err)) return;
        console.error("Error loading payment methods:", err);
        setError("Failed to load payment methods");
      }
    };

    void loadPaymentMethods();
    return () => ac.abort();
  }, []);

  // Load categories
  useEffect(() => {
    const ac = new AbortController();

    const loadCategories = async () => {
      try {
        const data = await getCategories(ac.signal);
        if (ac.signal.aborted) return;
        setCategories(data);
      } catch (err: unknown) {
        if (ac.signal.aborted || isAbortError(err)) return;
        console.error("Error loading categories:", err);
      }
    };

    void loadCategories();
    return () => ac.abort();
  }, []);

  const loadExpenses = useCallback(async () => {
    if (selectedPaymentMethod === null) return;

    loadExpensesAbortRef.current?.abort();
    const ac = new AbortController();
    loadExpensesAbortRef.current = ac;

    setLoading(true);
    setError(null);

    try {
      const data = await getExpenses({
        paymentMethod: selectedPaymentMethod,
        datePaidNull: true,
        signal: ac.signal,
      });
      if (ac.signal.aborted) return;
      setExpenses(data);
    } catch (err: unknown) {
      if (ac.signal.aborted || isAbortError(err)) return;
      console.error("Error loading expenses:", err);
      setError("Failed to load expenses");
    } finally {
      if (!ac.signal.aborted) {
        setLoading(false);
      }
    }
  }, [selectedPaymentMethod]);

  // Load expenses when payment method is selected
  useEffect(() => {
    if (selectedPaymentMethod !== null) {
      void loadExpenses();
    }
  }, [selectedPaymentMethod, loadExpenses]);

  useEffect(() => {
    function handleUndo(e: KeyboardEvent) {
      if (e.ctrlKey && e.key === "z" && undoStack.current.length) {
        const prev = undoStack.current.pop();
        if (prev) {
          setExpenses(prev);
        }
      }
    }
    window.addEventListener("keydown", handleUndo);
    return () => window.removeEventListener("keydown", handleUndo);
  }, []);

  function optimisticUpdate(id: number, field: string, value: string | number | boolean | null | undefined) {
    undoStack.current.push([...expenses]);

    setDirtyCells((d) => ({ ...d, [`${id}-${field}`]: true }));
    setErrorCells((e) => ({ ...e, [`${id}-${field}`]: false }));

    setExpenses((prev) =>
      prev.map((x) => ((typeof x.id === "number" ? x.id : parseInt(String(x.id), 10)) === id ? { ...x, [field]: value } : x))
    );

    const key = `${id}-${field}`;
    if (debounceRef.current[key]) {
      clearTimeout(debounceRef.current[key]);
    }
    debounceRef.current[key] = setTimeout(async () => {
      try {
        await updateExpense(id, { [field]: value } as Partial<Expense>);
        setDirtyCells((d) => ({ ...d, [`${id}-${field}`]: false }));
      } catch {
        setErrorCells((e) => ({ ...e, [`${id}-${field}`]: true }));
      }
    }, 1000);
  }

  function cellBadge(id: number, field: string) {
    if (errorCells[`${id}-${field}`])
      return <span className="text-red-600 ml-1">❌</span>;
    if (dirtyCells[`${id}-${field}`])
      return <span className="text-yellow-600 ml-1">⚠</span>;
    return null;
  }

  // Sorting functionality
  function handleSort(column: SortColumn) {
    if (sortColumn === column) {
      if (sortDirection === "asc") {
        setSortDirection("desc");
      } else if (sortDirection === "desc") {
        setSortDirection(null);
        setSortColumn(null);
      }
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  }

  function getSortedExpenses(): Expense[] {
    if (!sortColumn || !sortDirection) {
      return expenses;
    }

    const sorted = [...expenses].sort((a, b) => {
      const aVal: string | number | boolean | null | undefined = a[sortColumn as keyof Expense];
      const bVal: string | number | boolean | null | undefined = b[sortColumn as keyof Expense];

      if (sortColumn === "date" || sortColumn === "datePaid") {
        const aDate = aVal ? new Date(aVal as string).getTime() : 0;
        const bDate = bVal ? new Date(bVal as string).getTime() : 0;
        if (aDate < bDate) return sortDirection === "asc" ? -1 : 1;
        if (aDate > bDate) return sortDirection === "asc" ? 1 : -1;
        return 0;
      }

      if (sortColumn === "category") {
        const aName = getCategoryLabel(a.category, categories);
        const bName = getCategoryLabel(b.category, categories);
        const aStr = aName.toLowerCase();
        const bStr = bName.toLowerCase();
        if (aStr < bStr) return sortDirection === "asc" ? -1 : 1;
        if (aStr > bStr) return sortDirection === "asc" ? 1 : -1;
        return 0;
      }

      if (sortColumn === "amount") {
        const aNum = (aVal as number) ?? 0;
        const bNum = (bVal as number) ?? 0;
        if (aNum < bNum) return sortDirection === "asc" ? -1 : 1;
        if (aNum > bNum) return sortDirection === "asc" ? 1 : -1;
        return 0;
      }

      const aStr = (aVal as string)?.toLowerCase() ?? "";
      const bStr = (bVal as string)?.toLowerCase() ?? "";
      if (aStr < bStr) return sortDirection === "asc" ? -1 : 1;
      if (aStr > bStr) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });

    return sorted;
  }

  function getSortIcon(column: SortColumn): string {
    if (sortColumn !== column) return "⇅";
    if (sortDirection === "asc") return "↑";
    if (sortDirection === "desc") return "↓";
    return "⇅";
  }

  function expIdNum(exp: Expense): number {
    return typeof exp.id === "number" ? exp.id : parseInt(String(exp.id), 10);
  }

  // Calculate Credit Owed (sum of all amounts except excluded)
  function calculateCreditOwed(): number {
    return expenses
      .filter((exp) => !exp.excludeFromCredit)
      .reduce((sum, exp) => sum + (exp.amount || 0), 0);
  }

  const allExcluded = expenses.length > 0 && expenses.every((exp) => exp.excludeFromCredit);
  const noneExcluded = expenses.every((exp) => !exp.excludeFromCredit);

  useEffect(() => {
    if (excludeAllRef.current) {
      excludeAllRef.current.indeterminate =
        expenses.length > 0 && !allExcluded && !noneExcluded;
    }
  }, [allExcluded, noneExcluded, expenses.length]);

  async function setExcludedForAll(excluded: boolean) {
    const ids = expenses
      .filter((exp) => !!exp.excludeFromCredit !== excluded)
      .map(expIdNum);
    if (ids.length === 0 || exclusionPending) return;

    const idSet = new Set(ids);
    const previous = expenses;

    for (const id of ids) {
      const key = `${id}-excludeFromCredit`;
      if (debounceRef.current[key]) {
        clearTimeout(debounceRef.current[key]);
        delete debounceRef.current[key];
      }
    }

    setExpenses((prev) =>
      prev.map((exp) =>
        idSet.has(expIdNum(exp)) ? { ...exp, excludeFromCredit: excluded } : exp
      )
    );
    setDirtyCells((d) => {
      const next = { ...d };
      for (const id of ids) next[`${id}-excludeFromCredit`] = true;
      return next;
    });
    setErrorCells((e) => {
      const next = { ...e };
      for (const id of ids) next[`${id}-excludeFromCredit`] = false;
      return next;
    });
    setExclusionPending(true);
    setError(null);

    try {
      await bulkUpdateExpenses(ids, { excludeFromCredit: excluded });
      setDirtyCells((d) => {
        const next = { ...d };
        for (const id of ids) next[`${id}-excludeFromCredit`] = false;
        return next;
      });
    } catch (err) {
      console.error("Error updating exclusions:", err);
      setExpenses((current) =>
        current.map((exp) => {
          const prior = previous.find((p) => expIdNum(p) === expIdNum(exp));
          return prior ? { ...exp, excludeFromCredit: prior.excludeFromCredit } : exp;
        })
      );
      setDirtyCells((d) => {
        const next = { ...d };
        for (const id of ids) next[`${id}-excludeFromCredit`] = false;
        return next;
      });
      setError(excluded ? "Failed to exclude all expenses" : "Failed to clear exclusions");
    } finally {
      setExclusionPending(false);
    }
  }

  function clearPendingUpdates(id: number) {
    const prefix = `${id}-`;
    for (const key of Object.keys(debounceRef.current)) {
      if (!key.startsWith(prefix)) continue;
      clearTimeout(debounceRef.current[key]);
      delete debounceRef.current[key];
    }
  }

  function clearCellState(
    setter: Dispatch<SetStateAction<CellState>>,
    id: number
  ) {
    const prefix = `${id}-`;
    setter((current) => {
      const next = { ...current };
      for (const key of Object.keys(next)) {
        if (key.startsWith(prefix)) delete next[key];
      }
      return next;
    });
  }

  async function handleDeleteConfirm() {
    const id = deleteConfirmId;
    if (id == null || deletingId != null) return;

    clearPendingUpdates(id);
    setDeletingId(id);
    setError(null);

    try {
      await deleteExpense(id);
      setExpenses((prev) => prev.filter((exp) => expIdNum(exp) !== id));
      undoStack.current = undoStack.current.map((snapshot) =>
        snapshot.filter((exp) => expIdNum(exp) !== id)
      );
      clearCellState(setDirtyCells, id);
      clearCellState(setErrorCells, id);
      setEditingAmount((prev) => {
        if (prev[id] === undefined) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setFocusedAmountId((prev) => (prev === id ? null : prev));
      setDeleteConfirmId(null);
    } catch (err) {
      console.error("Error deleting expense:", err);
      setError("Failed to delete expense");
    } finally {
      setDeletingId(null);
    }
  }

  // Mark selected expenses as paid
  function handleMarkAsPaid() {
    const today = new Date().toISOString().split("T")[0];
    const toUpdate = expenses.filter((exp) => !exp.excludeFromCredit);

    if (toUpdate.length === 0) {
      setError("No expenses selected to mark as paid");
      return;
    }

    toUpdate.forEach((exp) => {
      optimisticUpdate(expIdNum(exp), "datePaid", today);
    });

    // After a delay, reload expenses to refresh the list
    setTimeout(() => {
      loadExpenses();
    }, 1000);
  }

  // Format currency
  function formatCurrency(amount: number): string {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);
  }

  return (
    <div className="credit-card-expenses-page w-full min-w-0">
      <PageHeader title="Credit Card Expenses">
        <div className="flex items-center gap-2 shrink-0">
          <label className="text-sm font-medium whitespace-nowrap">Payment Method:</label>
          <ReactSelect
            classNamePrefix="pm-select"
            isSearchable
            options={paymentMethodOptions}
            value={
              selectedPaymentMethod != null
                ? paymentMethodOptions.find(
                    (o) => o.value === selectedPaymentMethod.toString()
                  ) ?? null
                : null
            }
            onChange={(
              opt: SingleValue<{ value: string; label: string }>
            ) =>
              setSelectedPaymentMethod(
                opt ? parseInt(opt.value, 10) : null
              )
            }
            styles={{
              container: (base) => ({ ...base, minWidth: 160 }),
              menuPortal: (base) => ({ ...base, zIndex: 9999 }),
              valueContainer: (base) => ({
                ...base,
                padding: "0 6px",
              }),
              control: (base) => ({
                ...base,
                minHeight: 32,
                borderRadius: 6,
                borderColor: "#d1d5db",
              }),
            }}
            menuPortalTarget={document.body}
          />
        </div>
      </PageHeader>

      <Card className="credit-card-expenses-card min-w-0">
        {error && (
          <div className="credit-card-expenses-error">{error}</div>
        )}

        {loading ? (
          <div className="credit-card-expenses-loading">Loading...</div>
        ) : (
          <div className="credit-card-expenses-grid">
            <div className="credit-card-expenses-grid-header">
              <table className="credit-card-expenses-table credit-card-expenses-table--header w-full text-sm">
                {creditCardTableColGroup}
                <thead>
                  <tr>
                    <th className="w-10 p-2 text-center font-semibold select-none">
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="text-xs">Excl</span>
                        <input
                          ref={excludeAllRef}
                          type="checkbox"
                          checked={allExcluded}
                          disabled={loading || exclusionPending || expenses.length === 0}
                          aria-label={allExcluded ? "Exclude none" : "Exclude all"}
                          title={allExcluded ? "Exclude none" : "Exclude all"}
                          onChange={(e) => void setExcludedForAll(e.target.checked)}
                          className="cursor-pointer disabled:cursor-not-allowed"
                        />
                      </div>
                    </th>
                    <th
                      className="p-2 text-left font-semibold cursor-pointer hover:bg-gray-200/80 dark:hover:bg-slate-600/80 select-none w-32 transition-colors"
                      onClick={() => handleSort("date")}
                    >
                      Date {getSortIcon("date")}
                    </th>
                    <th
                      className="p-2 text-left font-semibold cursor-pointer hover:bg-gray-200/80 dark:hover:bg-slate-600/80 select-none transition-colors"
                      onClick={() => handleSort("description")}
                    >
                      Expense {getSortIcon("description")}
                    </th>
                    <th
                      className="p-2 text-left font-semibold cursor-pointer hover:bg-gray-200/80 dark:hover:bg-slate-600/80 select-none w-28 transition-colors"
                      onClick={() => handleSort("amount")}
                    >
                      Amount {getSortIcon("amount")}
                    </th>
                    <th
                      className="p-2 text-left font-semibold cursor-pointer hover:bg-gray-200/80 dark:hover:bg-slate-600/80 select-none transition-colors"
                      onClick={() => handleSort("category")}
                    >
                      Category {getSortIcon("category")}
                    </th>
                    <th
                      className="p-2 text-left font-semibold cursor-pointer hover:bg-gray-200/80 dark:hover:bg-slate-600/80 select-none w-32 transition-colors"
                      onClick={() => handleSort("datePaid")}
                    >
                      Date Paid {getSortIcon("datePaid")}
                    </th>
                    <th className="p-2 text-center font-semibold">
                      <span className="sr-only">Delete</span>
                    </th>
                  </tr>
                </thead>
              </table>
            </div>

            <div className="credit-card-expenses-table-scroll">
              <table className="credit-card-expenses-table credit-card-expenses-table--body w-full text-sm">
                {creditCardTableColGroup}
                <tbody>
                {getSortedExpenses().map((exp, r) => {
                  const id = expIdNum(exp);
                  return (
                  <tr key={id} className="border-b border-gray-200 dark:border-gray-600 dark:border-gray-600 even:bg-gray-50/50 hover:bg-slate-50 dark:even:bg-slate-800/50 dark:hover:bg-slate-700/50">
                    <td className="w-10 p-1.5 text-center align-middle border-b border-gray-200 dark:border-gray-600">
                      <div className="flex items-center justify-center gap-1">
                        <input
                          type="checkbox"
                          checked={!!exp.excludeFromCredit}
                          onChange={(e) =>
                            optimisticUpdate(id, "excludeFromCredit", e.target.checked)
                          }
                          className="cursor-pointer"
                        />
                        {cellBadge(id, "excludeFromCredit")}
                      </div>
                    </td>
                    <td className="w-32 p-1.5 align-middle border-b border-gray-200 dark:border-gray-600">
                      <div className="flex items-center gap-1 w-full [&_input]:w-full [&_input]:focus:outline-2 [&_input]:focus:outline-blue-500 [&_input]:focus:outline-offset-[-1px] [&_input]:focus:bg-blue-50/50 rounded focus-within:ring-2 focus-within:ring-blue-500 focus-within:ring-inset">
                        <Input
                          data-cell={`${r}-0`}
                          type="date"
                          value={exp.date?.substring(0, 10) || ""}
                          onChange={(e) =>
                            optimisticUpdate(id, "date", e.target.value)
                          }
                        />
                        {cellBadge(id, "date")}
                      </div>
                    </td>
                    <td className="p-1.5 align-middle border-b border-gray-200 dark:border-gray-600">
                      <div className="flex items-center gap-1 w-full [&_input]:w-full [&_input]:focus:outline-2 [&_input]:focus:outline-blue-500 [&_input]:focus:outline-offset-[-1px] [&_input]:focus:bg-blue-50/50 rounded focus-within:ring-2 focus-within:ring-blue-500 focus-within:ring-inset">
                        <Input
                          data-cell={`${r}-1`}
                          value={exp.description || ""}
                          onChange={(e) =>
                            optimisticUpdate(id, "description", e.target.value)
                          }
                        />
                        {cellBadge(id, "description")}
                      </div>
                    </td>
                    <td className="w-28 p-1.5 align-middle border-b border-gray-200 dark:border-gray-600">
                      <div className="flex items-center gap-1 w-full [&_input]:w-full [&_input]:focus:outline-2 [&_input]:focus:outline-blue-500 [&_input]:focus:outline-offset-[-1px] [&_input]:focus:bg-blue-50/50 rounded focus-within:ring-2 focus-within:ring-blue-500 focus-within:ring-inset">
                        <Input
                          data-cell={`${r}-2`}
                          type="text"
                          value={
                            focusedAmountId === id && editingAmount[id] !== undefined
                              ? editingAmount[id]
                              : exp.amount !== undefined && exp.amount !== null
                                ? Number(exp.amount).toFixed(2)
                                : ""
                          }
                          onFocus={() => {
                            setFocusedAmountId(id);
                            setEditingAmount((prev) => ({
                              ...prev,
                              [id]:
                                exp.amount !== undefined && exp.amount !== null
                                  ? Number(exp.amount).toFixed(2)
                                  : "",
                            }));
                          }}
                          onChange={(e) => {
                            setEditingAmount((prev) => ({
                              ...prev,
                              [id]: sanitizeAmountInput(e.target.value),
                            }));
                          }}
                          onBlur={() => {
                            const raw =
                              focusedAmountId === id ? editingAmount[id] ?? "" : "";
                            const formatted = formatAmountForBlur(raw);
                            const n = parseFloat(formatted);
                            if (formatted !== "" && !Number.isNaN(n)) {
                              optimisticUpdate(id, "amount", n);
                            }
                            setEditingAmount((prev) => {
                              const next = { ...prev };
                              delete next[id];
                              return next;
                            });
                            setFocusedAmountId((prev) => (prev === id ? null : prev));
                          }}
                          className={exp.amount < 0 ? "text-blue-600 text-right" : "text-right"}
                        />
                        {cellBadge(id, "amount")}
                      </div>
                    </td>
                    <td className="p-1.5 align-middle border-b border-gray-200 dark:border-gray-600">
                      <div className="flex items-center gap-1 w-full [&_[role=combobox]]:w-full [&_[role=combobox]]:focus-within:outline-2 [&_[role=combobox]]:focus-within:outline-blue-500 rounded [&_[role=combobox]]:bg-white/75 dark:[&_[role=combobox]]:bg-slate-900/75">
                        <ReactSelect
                          classNamePrefix="cat-select"
                          isSearchable
                          isClearable
                          options={categoryOptions}
                          value={resolveCategorySelectValue(categoryOptions, exp.category)}
                          onChange={(
                            opt: SingleValue<{ value: string; label: string }>
                          ) =>
                            optimisticUpdate(
                              id,
                              "category",
                              opt ? Number(opt.value) : null
                            )
                          }
                          styles={{
                            container: (base) => ({ ...base, minWidth: 140 }),
                            menuPortal: (base) => ({ ...base, zIndex: 9999 }),
                            valueContainer: (base) => ({
                              ...base,
                              padding: "0 6px",
                            }),
                            control: (base) => ({
                              ...base,
                              minHeight: 32,
                              borderRadius: 6,
                              borderColor: "#d1d5db",
                            }),
                          }}
                          menuPortalTarget={document.body}
                        />
                        {cellBadge(id, "category")}
                      </div>
                    </td>
                    <td className="w-32 p-1.5 align-middle border-b border-gray-200 dark:border-gray-600">
                      <div className="flex items-center gap-1 w-full [&_input]:w-full [&_input]:focus:outline-2 [&_input]:focus:outline-blue-500 [&_input]:focus:outline-offset-[-1px] [&_input]:focus:bg-blue-50/50 rounded focus-within:ring-2 focus-within:ring-blue-500 focus-within:ring-inset">
                        <Input
                          data-cell={`${r}-5`}
                          type="date"
                          value={exp.datePaid?.substring(0, 10) || ""}
                          onChange={(e) =>
                            optimisticUpdate(id, "datePaid", e.target.value)
                          }
                        />
                        {cellBadge(id, "datePaid")}
                      </div>
                    </td>
                    <td className="p-1.5 text-center align-middle border-b border-gray-200 dark:border-gray-600">
                      <button
                        type="button"
                        className="credit-card-expenses-delete"
                        onClick={() => setDeleteConfirmId(id)}
                        disabled={deletingId === id}
                        aria-label={`Delete ${exp.description || "expense"}`}
                        title="Delete"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M3 6h18" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                          <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          <line x1="10" x2="10" y1="11" y2="17" />
                          <line x1="14" x2="14" y1="11" y2="17" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                ); })}
                </tbody>
              </table>

              <p className="credit-card-expenses-legend">
                ⚠ Unsaved · ❌ Error · Ctrl+Z Undo
              </p>
            </div>
          </div>
        )}

        <div className="credit-card-expenses-footer">
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              onClick={() => void setExcludedForAll(true)}
              variant="secondary"
              disabled={loading || exclusionPending || expenses.length === 0 || allExcluded}
            >
              Exclude all
            </Button>
            <Button
              onClick={() => void setExcludedForAll(false)}
              variant="secondary"
              disabled={loading || exclusionPending || expenses.length === 0 || noneExcluded}
            >
              Exclude none
            </Button>
            <Button onClick={handleMarkAsPaid} variant="primary" disabled={loading || exclusionPending}>
              Mark as paid
            </Button>
            <Button
              onClick={() => {
                if (selectedPaymentMethod != null) {
                  navigate(
                    `/expenses/creditcard/compare?paymentMethod=${selectedPaymentMethod}`
                  );
                }
              }}
              variant="secondary"
              disabled={loading || selectedPaymentMethod == null}
            >
              Compare CSV
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">Credit Owed:</span>
            <Input
              type="text"
              value={formatCurrency(calculateCreditOwed())}
              readOnly
              className="w-32 text-right font-semibold"
            />
          </div>
          <Button onClick={loadExpenses} variant="secondary" disabled={loading}>
            Refresh
          </Button>
        </div>
      </Card>

      <Dialog open={deleteConfirmId != null}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm Delete</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-gray-600 dark:text-slate-300">
              Are you sure you want to delete{" "}
              <strong>
                {expenses.find((exp) => expIdNum(exp) === deleteConfirmId)?.description ||
                  "this expense"}
              </strong>
              ? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-4">
              <Button
                variant="secondary"
                onClick={() => setDeleteConfirmId(null)}
                disabled={deletingId != null}
              >
                Cancel
              </Button>
              <Button
                variant="ghost"
                onClick={() => void handleDeleteConfirm()}
                disabled={deletingId != null}
              >
                {deletingId != null ? "Deleting..." : "Delete"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
