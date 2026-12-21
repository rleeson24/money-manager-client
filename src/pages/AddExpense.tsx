/**
 * ADD EXPENSE PAGE
 *
 * This page allows users to view and edit their expenses.
 * Users can:
 * - View a list of expenses
 * - Edit individual expenses
 * - Delete expenses
 * - Add new expenses
 */

import { useState, useEffect, useMemo, useRef } from "react";
import type { Expense } from "../types/expense";
import { DEFAULT_EXPENSE_CURRENCY } from "../types/expense";
import { sanitizeAmountInput, formatAmountForBlur } from "../utils/amountInput";
import {
  expenseCurrencyOf,
  formatExpenseAmount,
  EXPENSE_CURRENCIES,
} from "../utils/expenseCurrency";
import ReactSelect, { SingleValue } from "react-select";
import { getCategories, type Category } from "../services/categoryService";
import { getPaymentMethods, type PaymentMethod } from "../services/paymentMethodService";
import {
  createExpense,
  deleteExpense,
  updateExpense,
} from "../services/expenseService";
import {
  getSessionExpenses,
  setSessionExpenses,
} from "../utils/sessionExpenses";
import {
  buildGroupedCategoryOptions,
  getCategoryLabel,
  resolveCategorySelectValue,
} from "../utils/categoryOptions";
import {
  localDateInputToUtc,
  todayUtcExpenseDate,
  utcToLocalDateInput,
} from "../utils/expenseDate";
import PageHeader from "../components/PageHeader";
import "./AddExpense.css";

function expIdNum(exp: Expense | { id: string | number }): number {
  return typeof exp.id === "number" ? exp.id : parseInt(String(exp.id), 10);
}

const DEFAULT_PAYMENT_METHOD_NAME = "discover credit";

function findDefaultPaymentMethodId(methods: PaymentMethod[]): number | null {
  return (
    methods.find(
      (pm) => pm.PaymentMethod.trim().toLowerCase() === DEFAULT_PAYMENT_METHOD_NAME
    )?.id ?? null
  );
}

function blankExpenseForm(paymentMethod: number | null = null): Expense {
  return {
    description: "",
    amount: 0,
    currency: DEFAULT_EXPENSE_CURRENCY,
    category: null,
    date: todayUtcExpenseDate(),
    notes: "",
    paymentMethod,
    datePaid: null,
    id: 0,
  };
}

function AddExpense() {
  const [editingExpenseId, setEditingExpenseId] = useState<number | null>(null);
  const isEditMode = editingExpenseId != null;

  // Expenses added this browser session via this page
  const [expenses, setExpenses] = useState<Expense[]>(() => getSessionExpenses());
  const [error, setError] = useState<string | null>(null);

  // State for form
  const [formData, setFormData] = useState<Expense>(blankExpenseForm);
  const [amountStr, setAmountStr] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [defaultPaymentMethodId, setDefaultPaymentMethodId] = useState<
    number | null
  >(null);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const focusDateAfterSaveRef = useRef(false);

  useEffect(() => {
    Promise.all([getCategories(), getPaymentMethods()])
      .then(([categoriesData, paymentMethodsData]) => {
        setCategories(categoriesData);
        setPaymentMethods(paymentMethodsData);
        const discoverCreditId = findDefaultPaymentMethodId(paymentMethodsData);
        setDefaultPaymentMethodId(discoverCreditId);
        if (discoverCreditId != null) {
          setFormData((prev) =>
            prev.id === 0 && prev.paymentMethod == null
              ? { ...prev, paymentMethod: discoverCreditId }
              : prev
          );
        }
      })
      .catch(console.error);
  }, []);
  useEffect(() => {
    setSessionExpenses(expenses);
  }, [expenses]);

  useEffect(() => {
    if (!isSaving && focusDateAfterSaveRef.current) {
      focusDateAfterSaveRef.current = false;
      dateInputRef.current?.focus();
    }
  }, [isSaving]);

  function populateFormFromExpense(expense: Expense) {
    setEditingExpenseId(expIdNum(expense));
    setFormData({
      description: expense.description,
      amount: expense.amount,
      currency: expenseCurrencyOf(expense),
      category: expense.category,
      date: expense.date,
      notes: expense.notes || "",
      paymentMethod: expense.paymentMethod ?? null,
      datePaid: expense.datePaid || null,
      id: expense.id,
      modifiedDateTime: expense.modifiedDateTime,
    });
    setAmountStr(expense.amount != null ? expense.amount.toFixed(2) : "");
  }

  function getValidatedAmount(): number | null {
    const formatted = formatAmountForBlur(amountStr);
    if (formatted === "" || formatted === "-") return null;
    const amountNum = parseFloat(formatted);
    if (Number.isNaN(amountNum) || amountNum === 0) return null;
    return amountNum;
  }

  function validateForm(): string | null {
    if (!formData.description.trim()) return "Description is required";
    if (getValidatedAmount() == null) return "Amount must be a non-zero number";
    if (formData.category == null || formData.category === undefined) {
      return "Category is required";
    }
    if (!formData.date) return "Date is required";
    return null;
  }

  function buildExpensePayload(amountNum: number): Omit<Expense, "id"> {
    return {
      description: formData.description.trim(),
      amount: amountNum,
      currency: formData.currency ?? DEFAULT_EXPENSE_CURRENCY,
      category: formData.category,
      date: formData.date,
      notes: formData.notes || null,
      paymentMethod: formData.paymentMethod ?? null,
    };
  }

  async function persistFormExpense(amountNum: number): Promise<Expense> {
    const payload = buildExpensePayload(amountNum);

    if (editingExpenseId != null) {
      const updated = await updateExpense(editingExpenseId, {
        ...payload,
        modifiedDateTime: formData.modifiedDateTime,
      });
      setExpenses((prev) =>
        prev.map((exp) => (expIdNum(exp) === editingExpenseId ? updated : exp))
      );
      setFormData((prev) => ({
        ...prev,
        ...updated,
        notes: prev.notes ?? updated.notes ?? "",
      }));
      setAmountStr(updated.amount.toFixed(2));
      return updated;
    }

    if (formData.id && formData.id !== 0) {
      const updated = await updateExpense(expIdNum(formData), {
        ...payload,
        modifiedDateTime: formData.modifiedDateTime,
      });
      setExpenses((prev) =>
        prev.map((exp) => (expIdNum(exp) === expIdNum(updated) ? updated : exp))
      );
      setFormData((prev) => ({
        ...prev,
        ...updated,
        notes: prev.notes ?? updated.notes ?? "",
      }));
      setAmountStr(updated.amount.toFixed(2));
      return updated;
    }

    const created = await createExpense(payload);
    setExpenses((prev) => [...prev, created]);
    setEditingExpenseId(expIdNum(created));
    setFormData((prev) => ({
      ...prev,
      ...created,
      notes: prev.notes ?? created.notes ?? "",
    }));
    setAmountStr(created.amount.toFixed(2));
    return created;
  }

  /**
   * Handle form input changes
   */
  const handleInputChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >
  ) => {
    const { name, value } = e.target;
    if (name === "amount") return; // handled by amount input
    setFormData((prev) => ({
      ...prev,
      [name]:
        name === "category"
          ? (value === "" ? null : Number(value))
          : name === "date"
            ? localDateInputToUtc(value)
            : value,
    }));
  };

  /**
   * Handle form submission
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }
    const amountNum = getValidatedAmount();
    if (amountNum == null) return;

    setIsSaving(true);
    try {
      await persistFormExpense(amountNum);

      setEditingExpenseId(null);
      setFormData(blankExpenseForm(defaultPaymentMethodId));
      setAmountStr("");
      focusDateAfterSaveRef.current = true;
    } catch (err) {
      setError("Failed to save expense. Please try again.");
      console.error("Error saving expense:", err);
    } finally {
      setIsSaving(false);
    }
  };

  /**
   * Handle expense deletion
   */
  const handleDelete = async (expenseId: string | number) => {
    if (!window.confirm("Are you sure you want to delete this expense?")) {
      return;
    }

    try {
      await deleteExpense(expIdNum({ id: expenseId }));
      setExpenses((prev) => prev.filter((exp) => exp.id !== expenseId));
    } catch (err) {
      setError("Failed to delete expense. Please try again.");
      console.error("Error deleting expense:", err);
    }
  };

  /**
   * Start editing an expense
   */
  const handleEdit = (expenseId: string | number) => {
    const expense = expenses.find((exp) => exp.id === expenseId);
    if (!expense) {
      setError("Expense not found");
      return;
    }
    setError(null);
    populateFormFromExpense(expense);
  };

  function resetForm() {
    setEditingExpenseId(null);
    setFormData(blankExpenseForm(defaultPaymentMethodId));
    setAmountStr("");
  }

  const paymentMethodOptions = useMemo(
    () => [
      { value: "", label: "— None —" },
      ...paymentMethods.map((pm) => ({
        value: String(pm.id),
        label: pm.PaymentMethod,
      })),
    ],
    [paymentMethods]
  );

  const categoryOptions = useMemo(
    () =>
      buildGroupedCategoryOptions(categories, {
        excludeNames: ["Split"],
        activeOnly: true,
        includeNone: true,
      }),
    [categories]
  );

  return (
    <>
      <PageHeader title={isEditMode ? "Edit Expense" : "Manage Expenses"} />
      <div className="add-expense-page">

      {error && <div className="error-message">{error}</div>}

      <div className="expenses-container">
        {/* Expense Form */}
        <section className="expense-form-section">
          <h2>{isEditMode ? "Edit Expense" : "Add New Expense"}</h2>

          <form
            onSubmit={handleSubmit}
            className="expense-form"
            aria-busy={isSaving}
          >
            <fieldset disabled={isSaving} className="expense-form-fieldset">
            <div className="form-group">
              <label htmlFor="date">
                Date <span className="required">*</span>
              </label>
              <input
                ref={dateInputRef}
                type="date"
                id="date"
                name="date"
                value={utcToLocalDateInput(formData.date)}
                onChange={handleInputChange}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="description">
                Expense <span className="required">*</span>
              </label>
              <input
                type="text"
                id="description"
                name="description"
                value={formData.description}
                onChange={handleInputChange}
                required
                placeholder="e.g., Groceries, Gas, Rent"
              />
            </div>

            <div className="form-group">
              <label htmlFor="amount">
                Amount <span className="required">*</span>
              </label>
              <input
                type="text"
                id="amount"
                name="amount"
                value={amountStr}
                onChange={(e) => setAmountStr(sanitizeAmountInput(e.target.value))}
                onBlur={() => {
                  const formatted = formatAmountForBlur(amountStr);
                  setAmountStr(formatted);
                  setFormData((prev) => ({
                    ...prev,
                    amount: parseFloat(formatted) || 0,
                  }));
                }}
                required
                placeholder="0.00"
              />
            </div>

            <div className="form-group">
              <label htmlFor="currency">
                Currency <span className="required">*</span>
              </label>
              <select
                id="currency"
                name="currency"
                value={formData.currency ?? DEFAULT_EXPENSE_CURRENCY}
                onChange={handleInputChange}
                required
              >
                <option value="USD">USD</option>
                <option value="COP">COP</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="paymentMethod">Method</label>
              <ReactSelect
                classNamePrefix="pm-select"
                isClearable
                isSearchable
                isDisabled={isSaving}
                options={paymentMethodOptions}
                value={
                  formData.paymentMethod != null
                    ? paymentMethodOptions.find(
                        (o) => o.value === String(formData.paymentMethod)
                      ) ?? null
                    : paymentMethodOptions.find((o) => o.value === "") ?? null
                }
                onChange={(opt: SingleValue<{ value: string; label: string }>) =>
                  setFormData((prev) => ({
                    ...prev,
                    paymentMethod:
                      !opt || opt.value === "" ? null : Number(opt.value),
                  }))
                }
                placeholder="Select a payment method"
              />
            </div>

            <div className="form-group">
              <label htmlFor="category">
                Category <span className="required">*</span>
              </label>
              <ReactSelect
                classNamePrefix="cat-select"
                isClearable
                isSearchable
                isDisabled={isSaving}
                options={categoryOptions}
                value={resolveCategorySelectValue(categoryOptions, formData.category)}
                onChange={(opt: SingleValue<{ value: string; label: string }>) =>
                  setFormData((prev) => ({
                    ...prev,
                    category: !opt || opt.value === "" ? null : Number(opt.value),
                  }))
                }
                placeholder="Select a category"
              />
            </div>

            <div className="form-group">
              <label htmlFor="notes">Notes (Optional)</label>
              <textarea
                id="notes"
                name="notes"
                value={formData.notes || ""}
                onChange={handleInputChange}
                rows={3}
                placeholder="Additional notes about this expense..."
              />
            </div>

            <div className="form-actions">
              <button
                type="submit"
                className="submit-button"
              >
                {isSaving
                  ? "Saving..."
                  : isEditMode
                    ? "Update Expense"
                    : "Add Expense"}
              </button>
              {isEditMode && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="cancel-button"
                >
                  Cancel
                </button>
              )}
            </div>
            </fieldset>
          </form>
        </section>

        {/* Expenses List */}
        <section className="expenses-list-section">
          {EXPENSE_CURRENCIES.map((listCurrency) => {
            const list = expenses.filter(
              (expense) => expenseCurrencyOf(expense) === listCurrency
            );
            return (
              <div key={listCurrency} className="expense-list-group">
                <div className="section-header">
                  <h2>{listCurrency} Expenses</h2>
                </div>
                {list.length === 0 ? (
                  <div className="empty-state">
                    <p>No {listCurrency} expenses yet.</p>
                  </div>
                ) : (
                  <div className="expenses-list">
                    {list.map((expense) => (
                      <div key={expense.id} className="expense-card">
                        <div className="expense-info">
                          <h3>{expense.description}</h3>
                          <div className="expense-details">
                            <span className="expense-amount">
                              {formatExpenseAmount(expense.amount, listCurrency)}
                            </span>
                            <span className="expense-category">
                              {getCategoryLabel(expense.category, categories)}
                            </span>
                            <span className="expense-date">
                              {new Date(expense.date).toLocaleDateString()}
                            </span>
                          </div>
                          {expense.notes && (
                            <p className="expense-notes">{expense.notes}</p>
                          )}
                        </div>
                        <div className="expense-actions">
                          <button
                            onClick={() => handleEdit(expense.id)}
                            className="edit-button"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDelete(expense.id)}
                            className="delete-button"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </div>
    </>
  );
}

export default AddExpense;
