import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./index.css"; // Add this line
import "./i18n";
import Layout from "./components/Layout";
import { SessionProvider, useSession } from "./context/SessionContext";
import { SystemControlProvider } from "./context/SystemControlContext";
import { NavStatusProvider } from "./context/NavStatusContext";

import Registration from "./screens/auth/Registration";
import LoginForm from "./screens/auth/LoginForm";
import Profile from "./screens/auth/Profile";
import CheckBrowser from "./screens/auth/CheckBrowser";
import CompanyMembers from "./screens/company/CompanyMembers";
import CompanyStatics from "./screens/company/CompanyStatics";
import RealEstateUpload from "./screens/realEstate/RealEstateUpload";
import MachinesEquipmentsUpload from "./screens/machines/MachinesEquipmentsUpload";
import GetCompanies from "./screens/auth/GetCompanies";
import Points from "./screens/company/Points";
import CompanyManagement from "./screens/company/CompanyManagement";
import TaqeemAuth from "./screens/auth/TaqeemAuth";
import SystemOperatingStatus from "./screens/admin/SystemOperatingStatus";
import SystemUpdates from "./screens/admin/SystemUpdates";
import Statics from "./screens/admin/Statics";
import Tickets from "./screens/company/Tickets";
import { RamProvider } from "./context/RAMContext";
import ValuationSystem from "./screens/evaluationSources/ValuationSystem";
import WordCopy from "./screens/evaluationSources/WordCopy";
import HarajData from "./screens/evaluationSources/HarajData";
import HarajDataUpdated from "./screens/evaluationSources/HarajDataUpdated";
import HarajScrapeData from "./screens/evaluationSources/HarajScrapeData";
import MobasherData from "./screens/evaluationSources/MobasherData";
import YallaMotor from "./screens/evaluationSources/YallaMotor";
import Apps from "./screens/Apps";
import { ValueNavProvider } from "./context/ValueNavContext";
import ComingSoon from "./screens/ComingSoon";
import { useValueNav } from "./context/ValueNavContext";
import { NotificationProvider } from "./context/NotificationContext";
import {
  AUTH_EXPIRED_EVENT,
  installAuthExpiryInterceptor,
} from "./utils/authInterceptor";
import { canAccessView } from "./utils/viewAccess";

const DEFAULT_VIEW = "apps";

const AppContent = () => {
  const [currentView, setCurrentView] = useState(DEFAULT_VIEW);
  const [pendingProtectedView, setPendingProtectedView] = useState(null);
  const { isAuthenticated, logout, user } = useSession();
  const {
    syncNavForView,
    setActiveTab,
    selectedCompany,
    resetAll,
    resetNavigation,
  } = useValueNav();

  useEffect(() => {
    setActiveTab(null);
    resetNavigation();
    setCurrentView(DEFAULT_VIEW);
    setPendingProtectedView(null);
  }, [resetNavigation, setActiveTab]);

  const handleViewChange = (nextView) => {
    if (nextView === "registration") {
      setPendingProtectedView(null);
      if (syncNavForView) {
        syncNavForView(nextView);
      }
      setActiveTab(null);
      resetNavigation();
      setCurrentView("registration");
      return;
    }

    if (!canAccessView(nextView, user)) {
      setPendingProtectedView(null);
      setActiveTab(null);
      resetNavigation();
      setCurrentView(DEFAULT_VIEW);
      return;
    }

    const protectedViews = ["get-companies"];
    if (!isAuthenticated && protectedViews.includes(nextView)) {
      setPendingProtectedView(nextView);
      setCurrentView("registration");
      return;
    }
    if (syncNavForView) {
      syncNavForView(nextView);
    }
    if (!nextView || nextView === "apps") {
      setActiveTab(null);
      resetNavigation();
    }
    setCurrentView(nextView);
  };

  // Redirect to Apps once a company is auto-selected after login.
  // Keep the login page stable when a flow explicitly navigates to it.
  const hasRedirectedAfterLogin = React.useRef(false);
  React.useEffect(() => {
    if (!isAuthenticated) {
      hasRedirectedAfterLogin.current = false;
      return;
    }
    if (!selectedCompany || hasRedirectedAfterLogin.current) return;
    const canRedirect = currentView === "apps";
    if (!canRedirect) return;
    setActiveTab(null);
    setCurrentView("apps");
    hasRedirectedAfterLogin.current = true;
  }, [currentView, isAuthenticated, selectedCompany, setActiveTab]);

  useEffect(() => {
    if (isAuthenticated && pendingProtectedView) {
      if (!canAccessView(pendingProtectedView, user)) {
        setPendingProtectedView(null);
        setCurrentView(DEFAULT_VIEW);
        return;
      }
      if (syncNavForView) {
        syncNavForView(pendingProtectedView);
      }
      setCurrentView(pendingProtectedView);
      setPendingProtectedView(null);
    }
  }, [isAuthenticated, pendingProtectedView, syncNavForView, user]);

  useEffect(() => {
    try {
      const hash = currentView ? `#/${currentView}` : "#/apps";
      window.history.replaceState(null, "", hash);
    } catch (err) {
      // ignore navigation errors in desktop shell
    }
  }, [currentView]);

  useEffect(() => {
    if (canAccessView(currentView, user)) return;
    setActiveTab(null);
    resetNavigation();
    setCurrentView(DEFAULT_VIEW);
  }, [currentView, resetNavigation, setActiveTab, user]);

  useEffect(() => {
    const cleanupInterceptor = installAuthExpiryInterceptor();
    const handleAuthExpired = () => {
      if (!isAuthenticated) return;
      logout();
      resetAll();
      setActiveTab(null);
      setPendingProtectedView(null);
      setCurrentView(DEFAULT_VIEW);
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
      if (typeof cleanupInterceptor === "function") {
        cleanupInterceptor();
      }
    };
  }, [isAuthenticated, logout, resetAll, setActiveTab]);

  const renderCurrentView = () => {
    switch (currentView) {
      case "apps":
        return <Apps onViewChange={handleViewChange} />;

      case "registration":
        return <Registration onViewChange={handleViewChange} />;

      case "profile":
        return <Profile onViewChange={handleViewChange} />;

      case "login":
        return <LoginForm onViewChange={handleViewChange} />;

      case "taqeem-login":
        return <TaqeemAuth onViewChange={handleViewChange} />;

      case "check-status":
        return <CheckBrowser />;

      case "company-members":
        return <CompanyMembers />;

      case "company-statics":
        return <CompanyStatics />;

      case "get-companies":
        return <GetCompanies onViewChange={handleViewChange} />;

      // Points come from Spark Vision; packages are bought and managed on its website.
      case "packages":
        return <Points />;

      case "company-management":
        return <CompanyManagement />;

      case "tickets":
        return <Tickets onViewChange={handleViewChange} />;

      case "system-status":
        return <SystemOperatingStatus />;

      case "system-updates":
        return <SystemUpdates />;

      case "statics":
        return <Statics />;

      case "real-estate-upload":
        return <RealEstateUpload onViewChange={handleViewChange} />;

      case "machines-equipments-upload":
        return <MachinesEquipmentsUpload onViewChange={handleViewChange} />;

      case "valuation-system":
        return <ValuationSystem />;

      case "word-copy":
        return <WordCopy />;

      case "haraj":
      case "haraj-data":
        return <HarajData />;
      case "haraj-data-updated":
        return <HarajDataUpdated />;
      case "mobasher-data":
        return <MobasherData />;
      case "yalla-motor":
        return <YallaMotor />;
      case "haraj-scrape":
        return <HarajScrapeData />;

      case "coming-soon":
        return <ComingSoon />;

      default:
        return <Apps onViewChange={handleViewChange} />;
    }
  };

  return (
    <Layout currentView={currentView} onViewChange={handleViewChange}>
      {renderCurrentView()}
    </Layout>
  );
};

const App = () => {
  return (
    <SessionProvider>
      <SystemControlProvider>
        <NavStatusProvider>
          <RamProvider>
            <NotificationProvider>
              <ValueNavProvider>
                <AppContent />
              </ValueNavProvider>
            </NotificationProvider>
          </RamProvider>
        </NavStatusProvider>
      </SystemControlProvider>
    </SessionProvider>
  );
};

const container = document.getElementById("root");
const root = createRoot(container);
root.render(<App />);

export default App;
