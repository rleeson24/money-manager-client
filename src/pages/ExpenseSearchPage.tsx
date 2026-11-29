import { useEffect, useMemo, useRef, useState } from "react";
import ReactSelect, { SingleValue } from "react-select";
import Swal from "sweetalert2";
import { Card, Button, Input, Select, SelectItem } from "../components/chatGPTUIComponents";
import PageHeader from "../components/PageHeader";
import {
  searchExpenses,
  updateExpense,
  UpdateConflictError,
  type Expense,
} from "../services/expenseService";
import { getCategories, type Category } from "../services/categoryService";
import { isAbortError } from "../config/api";
import {
  buildGroupedCategoryOptions,
  flattenCategoryOptionLabels,
  resolveCategorySelectValue,
  type CategoryOption,
} from "../utils/categoryOptions";
import {
  DATE_RANGE_PRESETS,
  resolveDateRangePreset,
  type DateRangePresetId,
} from "../utils/dateRangePresets";
import { todayLocalDateInput } from "../utils/expenseDate";
import "./ExpenseSearchPage.css";

function expenseId(expense: Expense): number {
  return typeof expense.id === "number" ? expense.id : parseInt(String(expense.id), 10);
}

function SearchTableColGroup({ categoryWidth }: { categoryWidth: number }) {
  return (
    <colgroup>
      <col style={{ width: 128 }} />
      <col />
      <col style={{ width: 112 }} />
      <col style={{ width: categoryWidth }} />
    </colgroup>
  );
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

export default function ExpenseSearchPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [dateRangePreset, setDateRangePreset] = useState<DateRangePresetId>("this-month");
  const [customFromDate, setCustomFromDate] = useState("");
  const [customToDate, setCustomToDate] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [includeChildCategories, setIncludeChildCategories] = useState(false);
  const [results, setResults] = useState<Expense[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savingCategoryIds, setSavingCategoryIds] = useState<Set<number>>(() => new Set());
  const [categoryErrorIds, setCategoryErrorIds] = useState<Set<number>>(() => new Set());
  const searchAbortRef = useRef<AbortController | null>(null);
  const todayDateInput = todayLocalDateInput();

  const categoryOptions = useMemo(
    () => buildGroupedCategoryOptions(categories, { activeOnly: true }),
    [categories]
  );

  const rowCategoryOptions = useMemo(
    () => buildGroupedCategoryOptions(categories, { includeNone: true, activeOnly: true }),
    [categories]
  );

  const categoryColumnWidth = useMemo(() => {
    const labels = flattenCategoryOptionLabels(rowCategoryOptions);
    if (labels.length === 0) return 188;
    const maxLen = Math.max(...labels.map((label) => label.length));
    return Math.min(308, Math.max(188, 52 + maxLen * 8));
  }, [rowCategoryOptions]);

  const selectedCategory = useMemo(
    () =>
      selectedCategoryId != null
        ? categories.find((c) => c.category_I === selectedCategoryId) ?? null
        : null,
    [categories, selectedCategoryId]
  );

  const showChildCategoriesCheckbox = Boolean(
    selectedCategory?.hasChildren && selectedCategory.parentCategory_I == null
  );

  const resultsTotal = useMemo(
    () => (results ?? []).reduce((sum, exp) => sum + exp.amount, 0),
    [results]
  );

  useEffect(() => {
    const ac = new AbortController();
    void getCategories(ac.signal, true)
      .then(setCategories)
      .catch((err: unknown) => {
        if (ac.signal.aborted || isAbortError(err)) return;
        console.error("Error loading categories:", err);
        setError("Failed to load categories.");
      });
    return () => ac.abort();
  }, []);

  useEffect(() => {
    if (!showChildCategoriesCheckbox) {
      setIncludeChildCategories(false);
    }
  }, [showChildCategoriesCheckbox]);

  async function handleSearch() {
    const trimmedSearch = searchTerm.trim();
    const hasSearch = trimmedSearch.length > 0;
    const hasCategory = selectedCategoryId != null;

    if (!hasSearch && !hasCategory) {
      setValidationError("Enter a description search term or select a category.");
      return;
    }

    let fromDate: string;
    let toDate: string;

    if (dateRangePreset === "custom") {
      if (!customFromDate || !customToDate) {
        setValidationError("Enter both From and To dates for a custom range.");
        return;
      }
      if (customFromDate > customToDate) {
        setValidationError("From date must be on or before To date.");
        return;
      }
      fromDate = customFromDate;
      toDate = customToDate;
    } else {
      const range = resolveDateRangePreset(dateRangePreset);
      fromDate = range.fromDate;
      toDate = range.toDate;
    }

    setValidationError(null);
    setError(null);

    searchAbortRef.current?.abort();
    const ac = new AbortController();
    searchAbortRef.current = ac;
    setLoading(true);

    try {
      const data = await searchExpenses({
        fromDate,
        toDate,
        search: hasSearch ? trimmedSearch : undefined,
        category: hasCategory ? selectedCategoryId! : undefined,
        includeChildCategories: hasCategory ? includeChildCategories : undefined,
        signal: ac.signal,
      });
      if (ac.signal.aborted) return;
      setResults(data);
    } catch (err: unknown) {
      if (ac.signal.aborted || isAbortError(err)) return;
      console.error("Error searching expenses:", err);
      setError("Failed to search expenses.");
      setResults([]);
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }

  function handleDateRangePresetChange(value: string) {
    const preset = value as DateRangePresetId;
    setDateRangePreset(preset);
    if (preset === "custom" && !customFromDate && !customToDate) {
      const thisMonth = resolveDateRangePreset("this-month");
      setCustomFromDate(thisMonth.fromDate);
      setCustomToDate(todayLocalDateInput());
    }
  }

  function handleCategoryChange(
    opt: SingleValue<CategoryOption>
  ) {
    setSelectedCategoryId(opt?.value ? Number(opt.value) : null);
  }

  async function handleRowCategoryChange(expense: Expense, nextCategory: number | null) {
    const id = expenseId(expense);
    if (expense.isSplit) return;
    const previousCategory = expense.category ?? null;
    if (previousCategory === nextCategory) return;

    setSavingCategoryIds((prev) => new Set(prev).add(id));
    setCategoryErrorIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setResults((prev) =>
      prev?.map((row) => (expenseId(row) === id ? { ...row, category: nextCategory } : row)) ?? prev
    );

    const persist = (modifiedDateTime: string | undefined) =>
      updateExpense(id, { category: nextCategory, modifiedDateTime });

    try {
      let updated: Expense;
      try {
        updated = await persist(expense.modifiedDateTime);
      } catch (err) {
        if (!(err instanceof UpdateConflictError)) throw err;
        const choice = await Swal.fire({
          title: "Conflict",
          text: "This expense has been updated already. Do you want to overwrite?",
          icon: "warning",
          showCancelButton: true,
          confirmButtonText: "Yes",
          cancelButtonText: "No",
        });
        if (!choice.isConfirmed) {
          setResults((prev) =>
            prev?.map((row) => (expenseId(row) === id ? err.currentExpense : row)) ?? prev
          );
          return;
        }
        updated = await persist(err.currentExpense.modifiedDateTime);
      }
      setResults((prev) =>
        prev?.map((row) => (expenseId(row) === id ? updated : row)) ?? prev
      );
    } catch (err) {
      console.error("Error updating category:", err);
      setResults((prev) =>
        prev?.map((row) =>
          expenseId(row) === id ? { ...row, category: previousCategory } : row
        ) ?? prev
      );
      setCategoryErrorIds((prev) => new Set(prev).add(id));
    } finally {
      setSavingCategoryIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  return (
    <div className="expense-search-page w-full min-w-0">
      <PageHeader title="Search Expenses" />

      <Card className="expense-search-card min-w-0">
        <div className="expense-search-toolbar">
          <div className="expense-search-field expense-search-field--range">
            <label htmlFor="date-range-preset">Date range</label>
            <Select
              value={dateRangePreset}
              onValueChange={handleDateRangePresetChange}
            >
              {DATE_RANGE_PRESETS.map((preset) => (
                <SelectItem key={preset.id} value={preset.id}>
                  {preset.label}
                </SelectItem>
              ))}
            </Select>
          </div>

          {dateRangePreset === "custom" ? (
            <>
              <div className="expense-search-field expense-search-field--custom-date">
                <label htmlFor="custom-from-date">From</label>
                <Input
                  id="custom-from-date"
                  type="date"
                  value={customFromDate}
                  max={todayDateInput}
                  onChange={(e) => setCustomFromDate(e.target.value)}
                />
              </div>
              <div className="expense-search-field expense-search-field--custom-date">
                <label htmlFor="custom-to-date">To</label>
                <Input
                  id="custom-to-date"
                  type="date"
                  value={customToDate}
                  max={todayDateInput}
                  onChange={(e) => setCustomToDate(e.target.value)}
                />
              </div>
            </>
          ) : null}

          <div className="expense-search-field expense-search-field--search">
            <label htmlFor="expense-search-term">Description</label>
            <Input
              id="expense-search-term"
              type="search"
              placeholder="Search description..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleSearch();
              }}
            />
          </div>

          <div className="expense-search-field expense-search-field--category">
            <label htmlFor="expense-search-category">Category</label>
            <ReactSelect
              inputId="expense-search-category"
              classNamePrefix="cat-select"
              isClearable
              isSearchable
              options={categoryOptions}
              value={resolveCategorySelectValue(categoryOptions, selectedCategoryId)}
              onChange={handleCategoryChange}
              placeholder="Filter by category..."
            />
          </div>

          {showChildCategoriesCheckbox ? (
            <label className="expense-search-child-checkbox">
              <input
                type="checkbox"
                checked={includeChildCategories}
                onChange={(e) => setIncludeChildCategories(e.target.checked)}
              />
              Include child categories
            </label>
          ) : null}

          <Button type="button" onClick={() => void handleSearch()} disabled={loading}>
            Search
          </Button>
        </div>

        {validationError ? (
          <div className="expense-search-error">{validationError}</div>
        ) : null}
        {error ? <div className="expense-search-error">{error}</div> : null}

        {loading ? (
          <div className="expense-search-loading">Searching...</div>
        ) : results === null ? (
          <div className="expense-search-empty">
            Choose a date range and enter a description or category, then click Search.
          </div>
        ) : results.length === 0 ? (
          <div className="expense-search-empty">No expenses match your search.</div>
        ) : (
          <>
            <div className="expense-search-summary">
              {results.length} expense{results.length !== 1 ? "s" : ""} found
              {" · "}
              <strong>Total: {formatCurrency(resultsTotal)}</strong>
            </div>
            <div className="expense-search-grid">
              <div className="expense-search-grid-header">
                <table className="expense-search-table expense-search-table--header w-full text-sm">
                  <SearchTableColGroup categoryWidth={categoryColumnWidth} />
                  <thead>
                    <tr>
                      <th className="p-2 text-left font-semibold w-32">Date</th>
                      <th className="p-2 text-left font-semibold">Expense</th>
                      <th className="p-2 text-left font-semibold w-28">Amount</th>
                      <th className="p-2 text-left font-semibold">Category</th>
                    </tr>
                  </thead>
                </table>
              </div>

              <div className="expense-search-table-scroll">
                <table className="expense-search-table w-full text-sm">
                  <SearchTableColGroup categoryWidth={categoryColumnWidth} />
                  <tbody>
                    {results.map((exp) => {
                      const id = expenseId(exp);
                      const saving = savingCategoryIds.has(id);
                      const saveFailed = categoryErrorIds.has(id);
                      return (
                        <tr
                          key={exp.id}
                          className="border-b border-gray-200 dark:border-gray-600 even:bg-gray-50/50 dark:even:bg-slate-800/50"
                        >
                          <td className="w-32 p-2 align-middle">
                            {exp.date?.substring(0, 10) ?? ""}
                          </td>
                          <td className="p-2 align-middle">{exp.description}</td>
                          <td
                            className={`w-28 p-2 align-middle text-right ${
                              exp.amount < 0 ? "text-blue-600" : ""
                            }`}
                          >
                            {formatCurrency(exp.amount)}
                          </td>
                          <td className="p-2 align-middle">
                            <div
                              className="expense-search-category-cell"
                              title={exp.isSplit ? "Split expenses use the Split category" : undefined}
                            >
                              <ReactSelect
                                inputId={`expense-row-category-${id}`}
                                aria-label={`Category for ${exp.description}`}
                                classNamePrefix="cat-select"
                                isClearable
                                isSearchable
                                isDisabled={saving || (exp.isSplit ?? false)}
                                options={rowCategoryOptions}
                                value={resolveCategorySelectValue(rowCategoryOptions, exp.category)}
                                onChange={(opt: SingleValue<CategoryOption>) => {
                                  void handleRowCategoryChange(
                                    exp,
                                    !opt || opt.value === "" ? null : Number(opt.value)
                                  );
                                }}
                                placeholder="Category"
                                styles={{
                                  container: (base) => ({ ...base, flex: 1, minWidth: 0 }),
                                  menuPortal: (base) => ({ ...base, zIndex: 9999 }),
                                }}
                                menuPortalTarget={document.body}
                              />
                              {saving ? (
                                <span className="expense-search-category-status" title="Saving category">
                                  ⚠
                                </span>
                              ) : null}
                              {saveFailed ? (
                                <span
                                  className="expense-search-category-status expense-search-category-status--error"
                                  title="Failed to save category"
                                >
                                  ❌
                                </span>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
