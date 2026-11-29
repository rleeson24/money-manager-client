/**
 * APP COMPONENT
 *
 * This is your main React component - the root of your component tree.
 * It sets up routing for the application using React Router.
 */

import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import AppLayout from "./components/AppLayout";
import RequireAuth from "./components/RequireAuth";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import AddExpense from "./pages/AddExpense";
import EditExpenses, { EditExpensesLayout } from "./pages/EditExpenses";
import CreditCardExpenses from "./pages/CreditCardExpenses";
import CreditCardComparePage from "./pages/CreditCardComparePage";
import ExpenseSearchPage from "./pages/ExpenseSearchPage";
import AdministrationPage from "./pages/AdministrationPage";
import ImportPage from "./pages/ImportPage";
import CategoriesPage from "./pages/CategoriesPage";
import ReportsPage from "./pages/ReportsPage";
import BudgetReportPage from "./pages/BudgetReportPage";
import { isAuthEnabled } from "./auth/msalConfig";
import { USE_API } from "./config/api";
import "./App.css";

function App() {
  const showLogin = USE_API && isAuthEnabled;

  return (
    <BrowserRouter>
      <Routes>
        {showLogin ? <Route path="/login" element={<LoginPage />} /> : null}
        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/expenses/add" element={<AddExpense />} />
            <Route path="/expenses" element={<EditExpensesLayout />}>
              <Route index element={<EditExpenses currency="USD" />} />
              <Route path="cop" element={<EditExpenses currency="COP" />} />
            </Route>
            <Route path="/expenses/search" element={<ExpenseSearchPage />} />
            <Route path="/expenses/creditcard" element={<CreditCardExpenses />} />
            <Route path="/expenses/creditcard/compare" element={<CreditCardComparePage />} />
            <Route path="/reports" element={<ReportsPage />}>
              <Route index element={<Navigate to="budget" replace />} />
              <Route path="budget" element={<BudgetReportPage currency="USD" />} />
              <Route path="budget-cop" element={<BudgetReportPage currency="COP" />} />
            </Route>
            <Route path="/administration" element={<AdministrationPage />}>
              <Route index element={<Navigate to="import" replace />} />
              <Route path="import" element={<ImportPage />} />
              <Route path="categories" element={<CategoriesPage />} />
            </Route>
            <Route path="/import" element={<Navigate to="/administration/import" replace />} />
            <Route path="/categories" element={<Navigate to="/administration/categories" replace />} />
            <Route path="/expenses/edit/:id" element={<AddExpense />} />
            <Route path="/expenses/edit/new" element={<AddExpense />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

// Export the component so it can be used in other files (like main.tsx)
export default App;
