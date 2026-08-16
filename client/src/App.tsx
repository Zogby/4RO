import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OperationalHelp } from "@/components/OperationalHelp";
import type { OperationalHelpTopic } from "@/lib/operationalHelp";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import DashboardLayout from "./components/DashboardLayout";
import SyncManager from "./components/SyncManager";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import CustomersPage from "./pages/CustomersPage";
import CustomerDetailPage from "./pages/CustomerDetailPage";
import AppointmentsPage from "./pages/AppointmentsPage";
import FinancePage from "./pages/FinancePage";
import ExpensesPage from "./pages/ExpensesPage";
import Home from "./pages/Home";
import InventoryPage from "./pages/InventoryPage";
import LoginPage from "./pages/LoginPage";
import MaintenancePage from "./pages/MaintenancePage";
import MaintenanceDetailPage from "./pages/MaintenanceDetailPage";
import ProjectsPage from "./pages/ProjectsPage";
import ProjectDetailPage from "./pages/ProjectDetailPage";
import CustomerPortalPage from "./pages/CustomerPortalPage";
import ReportsPage from "./pages/ReportsPage";
import SettingsPage from "./pages/SettingsPage";
import AccessPage from "./pages/AccessPage";
import InvoicePrintPage from "./pages/InvoicePrintPage";
import TelegramMiniAppPage from "./pages/TelegramMiniAppPage";

function DashboardScreen({ children, helpTopic }: { children: React.ReactNode; helpTopic?: OperationalHelpTopic }) {
  return <DashboardLayout>{helpTopic ? <div className="space-y-4"><OperationalHelp topic={helpTopic} />{children}</div> : children}</DashboardLayout>;
}

function Router() {
  // make sure to consider if you need authentication for certain routes
  return (
    <Switch>
      <Route path={"/login"} component={LoginPage} />
      <Route path={"/"}>{() => <DashboardLayout><Home /></DashboardLayout>}</Route>
      <Route path={"/customers"}>{() => <DashboardLayout><CustomersPage /></DashboardLayout>}</Route>
      <Route path={"/customers/:externalId"}>{() => <DashboardLayout><CustomerDetailPage /></DashboardLayout>}</Route>
      <Route path={"/maintenance"}>{() => <DashboardLayout><MaintenancePage /></DashboardLayout>}</Route>
      <Route path={"/maintenance/:externalId"}>{() => <DashboardLayout><MaintenanceDetailPage /></DashboardLayout>}</Route>
      <Route path={"/appointments"}>{() => <DashboardScreen helpTopic="appointments"><AppointmentsPage /></DashboardScreen>}</Route>
      <Route path={"/inventory"}>{() => <DashboardScreen helpTopic="inventory"><InventoryPage /></DashboardScreen>}</Route>
      <Route path={"/finance"}>{() => <DashboardScreen helpTopic="payments"><FinancePage /></DashboardScreen>}</Route>
      <Route path={"/expenses"}>{() => <DashboardLayout><ExpensesPage /></DashboardLayout>}</Route>
      <Route path={"/projects"}>{() => <DashboardLayout><ProjectsPage /></DashboardLayout>}</Route>
      <Route path={"/projects/:externalId"}>{() => <DashboardLayout><ProjectDetailPage /></DashboardLayout>}</Route>
      <Route path={"/portal"} component={CustomerPortalPage} />
      <Route path={"/telegram-mini"} component={TelegramMiniAppPage} />
      <Route path={"/invoices/:externalId/print"} component={InvoicePrintPage} />
      <Route path={"/reports"}>{() => <DashboardLayout><ReportsPage /></DashboardLayout>}</Route>
      <Route path={"/settings"}>{() => <DashboardScreen helpTopic="settings"><SettingsPage /></DashboardScreen>}</Route>
      <Route path={"/access"}>{() => <DashboardLayout><AccessPage /></DashboardLayout>}</Route>
      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider
        defaultTheme="light"
        // switchable
      >
        <TooltipProvider>
          <Toaster />
          <SyncManager />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
