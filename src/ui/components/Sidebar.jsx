import React, { useState } from "react";
import {
  AppWindow,
  CircleDot,
  Wrench,
  Truck,
  Loader2,
  AlertCircle,
  Home,
  MonitorDot,
  Settings,
  BarChart3,
  Users,
  ShieldCheck,
  Building2,
  Database,
  MessageCircle,
} from "lucide-react";
import { useSystemControl } from "../context/SystemControlContext";
import { useValueNav } from "../context/ValueNavContext";
import { useSession } from "../context/SessionContext";
import { useNavStatus } from "../context/NavStatusContext";
import navigation from "../constants/navigation";
import {
  canAccessGroup,
  filterTabsByAccess,
  getFirstAccessibleTabId,
} from "../utils/viewAccess";
import { useTranslation } from "react-i18next";


const { valueSystemGroups } = navigation;

const getCompanyIdentity = (company) => {
  if (!company) return "";
  return String(
    company.officeId ||
      company.office_id ||
      company.url ||
      company.id ||
      company.name ||
      "",
  );
};

const Sidebar = ({ currentView, onViewChange }) => {
  const { t, i18n } = useTranslation();
  const dir = i18n?.dir?.(i18n?.resolvedLanguage || i18n?.language) || "ltr";
  const railEdgeClass = dir === "rtl" ? "right-1" : "left-1";
  const sidebarBorderClass = dir === "rtl" ? "border-l" : "border-r";
  const { isFeatureBlocked, isAdmin } = useSystemControl();
  const { user, isAuthenticated, token, login } = useSession();
  const { taqeemStatus, setTaqeemStatus, setCompanyStatus } = useNavStatus();
  const {
    selectedCard,
    selectedCompany,
    companies,
    visibleCompanies: tabCompanies,
    activeCompanyType,
    hiddenUnknownCount,
    loadingCompanies,
    companyError,
    activeGroup,
    setActiveGroup,
    setActiveTab,
    resetNavigation,
    chooseCard,
    ensureCompaniesLoaded,
    autoSelectDefaultCompany,
    replaceCompanies,
    setSelectedCompany,
    syncCompanies,
    detectCompanyTypes,
  } = useValueNav();
  const [fetchProgress, setFetchProgress] = useState(null);

  const isAppsActive = currentView === "apps";
  const isSettingsActive = activeGroup === "settings";
  const settingsBlocked = isFeatureBlocked("settings");
  const ticketsBlocked = isFeatureBlocked("tickets");
  const isCompanyHead =
    user?.type === "company" || user?.role === "company-head";
  const clickDelayMs = 160;
  const delayViewChange = (nextView) => {
    if (!onViewChange) return;
    setTimeout(() => onViewChange(nextView), clickDelayMs);
  };


  const mainLinks = [
    { id: "uploadReports", label: "Upload Reports" },
    ...(isAdmin ? [{ id: "taqeemInfo", label: "Taqeem Info" }] : []),
  ];

  const adminLinks = [
    { id: "system-status", label: "System Operating Status", icon: MonitorDot },
    { id: "system-updates", label: "System Updates", icon: Wrench },
    { id: "statics", label: "Statics", icon: BarChart3 },
  ];

  const companyLinks = [
    { id: "company-members", label: "Company Members", icon: Users },
    { id: "company-statics", label: "Company Statics", icon: BarChart3 },
  ];

  const dashboardLinks = [
    ...(isCompanyHead
      ? [
          {
            id: "company-console",
            label: "Company Dashboard",
            icon: Building2,
            groupId: "companyConsole",
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            id: "admin-console",
            label: "Super Admin",
            icon: ShieldCheck,
            groupId: "adminConsole",
          },
        ]
      : []),
  ];

  const goToRealEstateUpload = async () => {
    chooseCard("uploading-reports");
    setActiveGroup("uploadReports");
    delayViewChange("real-estate-upload"); // match whatever view id renders RealEstateUpload

    if (!selectedCompany) {
      (async () => {
        try {
          const loadedCompanies = await ensureCompaniesLoaded();
          await autoSelectDefaultCompany({
            skipNavigation: true,
            companiesList: loadedCompanies,
          });
        } catch (err) {
          console.warn("Failed to prepare companies", err);
        }
      })();
    }
  };

  // mode "quick": list the companies (what fetching always did).
  // mode "full": also detect each company's type. PROTOTYPE: detection creates
  // a Taqeem draft report per company. Companies whose type was already set
  // (manually or by an earlier detection) are skipped.
  const handleTaqeemLogin = async (mode = "quick") => {
    const alreadyLoggedIn = taqeemStatus?.state === "success";
    const waitForManualLogin = async (timeoutMs = 180000, intervalMs = 2000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const res = await window.electronAPI.checkStatus();
        const statusText = String(res?.status || "").toUpperCase();
        const loggedIn = res?.browserOpen && statusText.includes("SUCCESS");
        const notLogged = statusText.includes("NOT_LOGGED_IN");
        if (loggedIn) return res;
        if (!res?.browserOpen && !notLogged) {
          throw new Error(
            t("sidebar.company.loginClosed", {
              defaultValue: "Login window closed.",
            }),
          );
        }
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
      throw new Error(
        t("sidebar.company.loginTimeout", {
          defaultValue: "Timed out waiting for Taqeem login.",
        }),
      );
    };

    try {
      setTaqeemStatus(
        "info",
        t("sidebar.company.loginStarting", {
          defaultValue: "Opening Taqeem login...",
        }),
      );
      setCompanyStatus(
        "info",
        t("sidebar.company.loginPrompt", {
          defaultValue: "Login to Taqeem to list your companies.",
        }),
      );

      if (!window?.electronAPI?.openTaqeemLogin) {
        throw new Error(
          t("sidebar.company.loginUnavailable", {
            defaultValue: "Login handler unavailable.",
          }),
        );
      }

      const loginResult = await window.electronAPI.openTaqeemLogin({
        automationOnly: true,
        onlyIfClosed: true,
        navigateIfOpen: false,
      });
      if (loginResult?.status !== "SUCCESS") {
        throw new Error(
          loginResult?.error ||
            t("sidebar.company.loginFailed", {
              defaultValue: "Taqeem login failed.",
            }),
        );
      }

      setTaqeemStatus(
        "info",
        t("sidebar.company.waitingForLogin", {
          defaultValue: "Waiting for you to finish login...",
        }),
      );
      await waitForManualLogin();

      setTaqeemStatus(
        "success",
        t("sidebar.company.loginSuccess", { defaultValue: "Taqeem login: On" }),
      );
      setCompanyStatus(
        "info",
        t("sidebar.company.fetching", {
          defaultValue: "Fetching companies from Taqeem...",
        }),
      );

      if (!window?.electronAPI?.getCompanies) {
        throw new Error(
          t("sidebar.company.fetchUnavailable", {
            defaultValue: "Company fetch unavailable.",
          }),
        );
      }

      const data = await window.electronAPI.getCompanies();
      const fetched =
        data?.status === "SUCCESS" && Array.isArray(data.data) ? data.data : [];

      if (fetched.length === 0) {
        setCompanyStatus(
          "error",
          data?.error ||
            t("sidebar.company.empty", { defaultValue: "No companies found." }),
        );
        return;
      }

      let synced = fetched;
      try {
        const res = await syncCompanies(fetched, {
          userId: user?.id || user?._id,
        });
        if (Array.isArray(res) && res.length > 0) synced = res;
      } catch (err) {
        console.warn("Failed to sync companies after Taqeem login", err);
      }

      await replaceCompanies(synced, { quiet: true, autoSelect: true });

      if (mode === "full") {
        const needType = synced.filter(
          (c) => !["manual", "detected"].includes(c?.typeSource),
        );
        if (needType.length > 0) {
          const results = await detectCompanyTypes(needType, {
            onProgress: (p) => {
              setFetchProgress({ done: p.index + (p.status === "running" ? 0 : 1), total: p.total });
              if (p.status === "running") {
                setCompanyStatus(
                  "info",
                  t("sidebar.company.detectingType", {
                    defaultValue: "Detecting company type {{current}}/{{total}}: {{name}}",
                    current: p.index + 1,
                    total: p.total,
                    name: p.company?.name || "",
                  }),
                );
              }
            },
          });
          const failed = results.filter((r) => r.status !== "success").length;
          if (failed > 0) {
            setCompanyStatus(
              "error",
              t("sidebar.company.detectTypeSomeFailed", {
                defaultValue: "Type detection failed for {{failed}} of {{total}} companies. Set them in Settings > Company Management.",
                failed,
                total: results.length,
              }),
            );
            setFetchProgress(null);
            return;
          }
        }
        setFetchProgress(null);
      }

      setCompanyStatus(
        "info",
        t("sidebar.company.selectToContinue", {
          defaultValue: "Select a company to view main links.",
        }),
      );
    } catch (err) {
      const message =
        err?.message ||
        t("sidebar.company.loginFailed", {
          defaultValue: "Taqeem login failed.",
        });
      setFetchProgress(null);
      setTaqeemStatus("error", message);
      setCompanyStatus("error", message);
      alert(message);
    }
  };

  const renderCompanyList = () => {
    if (selectedCard !== "uploading-reports") return null;
    // Empty list => always offer the Taqeem fetch, even if a stale company is
    // still selected or the Taqeem browser is already logged in (the handler
    // skips the login step in that case and just fetches).
    const showPlaceholder =
      !loadingCompanies && (!companies || companies.length === 0);
    // Only the companies of the current upload tab's type.
    const visibleCompanies = tabCompanies;
    const hasCompanies = visibleCompanies && visibleCompanies.length > 0;
    const noneOfThisType =
      !loadingCompanies && !showPlaceholder && !hasCompanies && Boolean(activeCompanyType);
    return (
      <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 px-2.5 py-2 space-y-1.5 ">
        {loadingCompanies && (
          <div className="flex items-center gap-2 text-[10px] text-slate-100 bg-slate-900/70 border border-slate-800 rounded-md px-2 py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>{t("sidebar.company.loading")}</span>
          </div>
        )}
        {companyError && (
          <div className="flex items-center gap-2 text-[10px] text-amber-100 bg-amber-900/40 border border-amber-800 rounded-md px-2 py-1">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>{companyError}</span>
          </div>
        )}
        {noneOfThisType && (
          <div className="space-y-1.5 rounded-md border border-slate-800 bg-slate-950/60 px-2.5 py-2 text-[10px] text-slate-200">
            <div>
              {activeCompanyType === "real-estate"
                ? t("sidebar.company.noRealEstate", {
                    defaultValue: "No real estate companies.",
                  })
                : t("sidebar.company.noEquipment", {
                    defaultValue: "No equipment companies.",
                  })}
            </div>
            {hiddenUnknownCount > 0 && (
              <div className="text-slate-400">
                {t("sidebar.company.unknownTypeHint", {
                  defaultValue:
                    "{{count}} companies have an unknown type. Set their type in Settings > Company Management.",
                  count: hiddenUnknownCount,
                })}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setActiveGroup("settings");
                setActiveTab("company-management");
                delayViewChange("company-management");
              }}
              className="w-full rounded-md border border-cyan-500/50 px-2 py-1.5 text-[10px] font-semibold text-cyan-100 hover:bg-slate-800"
            >
              {t("sidebar.company.openCompanyManagement", {
                defaultValue: "Open Company Management",
              })}
            </button>
          </div>
        )}
        {showPlaceholder && (
          <div className="space-y-2 bg-gradient-to-br from-slate-950/70 via-slate-900/70 to-slate-900/50 border border-slate-800 rounded-md px-2.5 py-2 ">
            <div className="flex items-start gap-2 rounded-md border border-cyan-400/20 bg-cyan-950/40 px-2.5 py-2 text-[10px] text-cyan-100">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 text-cyan-200" />
              <div className="text-[9px] font-semibold text-cyan-100">
                {t("sidebar.company.loginPrompt", {
                  defaultValue: "Login to Taqeem to list your companies.",
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleTaqeemLogin("quick")}
              disabled={Boolean(fetchProgress)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-[10px] font-semibold text-white shadow-[0_12px_24px_rgba(16,185,129,0.35)] hover:bg-emerald-700 disabled:opacity-60"
            >
              {t("sidebar.company.quickFetch", {
                defaultValue: "Quick Fetch (companies only)",
              })}
            </button>
            <button
              type="button"
              onClick={() => handleTaqeemLogin("full")}
              disabled={Boolean(fetchProgress)}
              title={t("sidebar.company.fullFetchHint", {
                defaultValue: "Also detects each company's type. Creates a draft report on Taqeem for every company checked.",
              })}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-emerald-500/60 bg-slate-900 px-3 py-2 text-[10px] font-semibold text-emerald-100 hover:bg-slate-800 disabled:opacity-60"
            >
              {fetchProgress
                ? t("sidebar.company.fullFetchProgress", {
                    defaultValue: "Detecting types {{done}}/{{total}}...",
                    done: fetchProgress.done,
                    total: fetchProgress.total,
                  })
                : t("sidebar.company.fullFetch", {
                    defaultValue: "Full Fetch (companies + type)",
                  })}
            </button>
          </div>
        )}
        {hasCompanies && (
          <ul className="space-y-1">
            {visibleCompanies.map((company, index) => {
              const isActive =
                getCompanyIdentity(selectedCompany) ===
                getCompanyIdentity(company);
              return (
                <li
                  key={`${getCompanyIdentity(company) || company.name || "company"}-${index}`}
                >
                  <button
                    onClick={async () => {
                      await setSelectedCompany(company);
                    }}
                    className={`group relative w-full text-start px-2.5 py-1.5 rounded-md flex flex-col gap-0.5 ${
                      isActive
                        ? "bg-cyan-600/25 text-white shadow-[0_8px_20px_rgba(14,116,144,0.2)]"
                        : "bg-slate-900/80 text-slate-100 hover:bg-slate-800"
                    }`}
                  >
                    <span
                      className={`absolute ${railEdgeClass} top-1/2 h-3.5 w-0.5 -translate-y-1/2 rounded-full ${
                        isActive
                          ? "bg-cyan-200"
                          : "bg-transparent group-hover:bg-cyan-300/50"
                      }`}
                    />
                    <div className="text-[11px] font-semibold truncate">
                      {company.name || t("sidebar.company.fallback")}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  const renderMainLinks = () => {
    if (selectedCard !== "uploading-reports") return null;
    const hasCompanies = companies && companies.length > 0;
    if (hasCompanies && !selectedCompany) {
      return (
        <div className="rounded-xl border border-amber-500/40 bg-amber-900/35 px-3 py-2 text-[11px] text-amber-100 ">
          {t("sidebar.company.selectToContinue", {
            defaultValue: "Select a company to view main links.",
          })}
        </div>
      );
    }
    return (
      <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 px-2.5 py-2 ">
        <ul className="space-y-1">
          {mainLinks.map((item, index) => {
            if (!canAccessGroup(item.id, user)) return null;
            const blocked = isFeatureBlocked(item.id);
            const isActive = activeGroup === item.id;
            const groupTabs = filterTabsByAccess(
              valueSystemGroups[item.id]?.tabs || [],
              user,
            );
            const firstTab = groupTabs?.[0]?.id;
            return (
              <li key={item.id}>
                <button
                  onClick={() => {
                    if (blocked) return;
                    if (item.id === "uploadReports") {
                      goToRealEstateUpload();
                      return;
                    }
                    setActiveGroup(item.id);
                    // Automatically set and navigate to the first tab immediately if it exists
                    if (firstTab) {
                      setActiveTab(firstTab);
                      // Navigate immediately without delay to skip intermediate apps view
                      if (onViewChange) {
                        onViewChange(firstTab);
                      }
                    } else {
                      setActiveTab(null);
                      delayViewChange("apps");
                    }
                  }}
                  disabled={blocked}
                  className={`group relative w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-start transition-none text-[11px] ${
                    isActive
                      ? "bg-cyan-600 text-white border border-cyan-500/70"
                      : "bg-slate-900/80 text-slate-200 hover:bg-slate-800"
                  } ${blocked ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  <span
                    className={`absolute ${railEdgeClass} top-1/2 h-3.5 w-0.5 -translate-y-1/2 rounded-full ${
                      isActive
                        ? "bg-cyan-200"
                        : "bg-transparent group-hover:bg-cyan-300/50"
                    }`}
                  />
                  <span className="font-medium">
                    {t(`navigation.groups.${item.id}.title`, {
                      defaultValue:
                        valueSystemGroups[item.id]?.title || item.label,
                    })}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  const renderEvaluationSourcesLinks = () => {
    if (selectedCard !== "evaluation-sources") return null;
    const evaluationLinks = [
      { id: "yalla-motor", label: "Yalla Motor", icon: Database },
      { id: "haraj", label: "Haraj Data", icon: Database },
      { id: "haraj-scrape", label: "Haraj Scrape Data", icon: Database },
      { id: "haraj-data-updated", label: "Haraj Data Updated", icon: Database },
      { id: "mobasher-data", label: "Mobasher Data", icon: Database },
    ];
    return (
      <div className="rounded-xl border border-emerald-500/35 bg-slate-900/80 px-2.5 py-2 ">
        <div className="px-2 pb-1 text-[9px] font-semibold uppercase tracking-wide text-emerald-200">
          {t("sidebar.evaluationSources.title", {
            defaultValue: "Evaluation Sources",
          })}
        </div>
        <ul className="space-y-1">
          {evaluationLinks.map((item, index) => {
            const Icon = item.icon;
            const blocked = isFeatureBlocked(item.id);
            const isActive =
              currentView === item.id ||
              (item.id === "haraj" && currentView === "haraj-data");
            return (
              <li key={item.id}>
                <button
                  onClick={() => {
                    if (blocked) return;
                    setActiveGroup("evaluationSources");
                    delayViewChange(item.id);
                  }}
                  disabled={blocked}
                  className={`group relative w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-start transition-none text-[11px] ${
                    isActive
                      ? "bg-emerald-600 text-white border border-emerald-500/70"
                      : "bg-slate-900/80 text-slate-200 hover:bg-slate-800"
                  } ${blocked ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  <span
                    className={`absolute ${railEdgeClass} top-1/2 h-3.5 w-0.5 -translate-y-1/2 rounded-full ${
                      isActive
                        ? "bg-emerald-200"
                        : "bg-transparent group-hover:bg-emerald-300/50"
                    }`}
                  />
                  <Icon className="w-3.5 h-3.5 opacity-90" />
                  <span className="font-medium">
                    {t(`navigation.tabs.${item.id}.label`, {
                      defaultValue: item.label,
                    })}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  const renderAdminLinks = () => {
    if (!isAdmin || selectedCard !== "admin-console") return null;
    return (
      <div className="rounded-xl border border-amber-500/35 bg-slate-900/80 px-2 py-2 ">
        <div className="px-2 pb-1 text-[9px] font-semibold uppercase tracking-wide text-amber-200">
          {t("sidebar.admin.title")}
        </div>
        <ul className="space-y-1">
          {adminLinks.map((item, index) => {
            const Icon = item.icon;
            const blocked = isFeatureBlocked(item.id);
            const isActive = currentView === item.id;
            return (
              <li key={item.id}>
                <button
                  onClick={() => {
                    if (blocked) return;
                    delayViewChange(item.id);
                  }}
                  disabled={blocked}
                  className={`group relative w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-start transition-none text-[11px] ${
                    isActive
                      ? "bg-amber-600 text-white border border-amber-500/70"
                      : "bg-slate-900/80 text-slate-200 hover:bg-slate-800"
                  } ${blocked ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  <span
                    className={`absolute ${railEdgeClass} top-1/2 h-3.5 w-0.5 -translate-y-1/2 rounded-full ${
                      isActive
                        ? "bg-amber-200"
                        : "bg-transparent group-hover:bg-amber-300/50"
                    }`}
                  />
                  <Icon className="w-3.5 h-3.5 opacity-90" />
                  <span className="font-medium">
                    {t(`sidebar.admin.links.${item.id}`, {
                      defaultValue: item.label,
                    })}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  const renderCompanyLinks = () => {
    if (!isCompanyHead || selectedCard !== "company-console") return null;
    return (
      <div className="rounded-xl border border-emerald-500/35 bg-slate-900/80 px-2 py-2 ">
        <div className="px-2 pb-1 text-[9px] font-semibold uppercase tracking-wide text-emerald-200">
          {t("sidebar.company.title")}
        </div>
        <ul className="space-y-1">
          {companyLinks.map((item, index) => {
            const Icon = item.icon;
            const blocked = isFeatureBlocked(item.id);
            const isActive = currentView === item.id;
            return (
              <li key={item.id}>
                <button
                  onClick={() => {
                    if (blocked) return;
                    delayViewChange(item.id);
                  }}
                  disabled={blocked}
                  className={`group relative w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-start transition-none text-[11px] ${
                    isActive
                      ? "bg-emerald-600 text-white border border-emerald-500/70"
                      : "bg-slate-900/80 text-slate-200 hover:bg-slate-800"
                  } ${blocked ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  <span
                    className={`absolute ${railEdgeClass} top-1/2 h-3.5 w-0.5 -translate-y-1/2 rounded-full ${
                      isActive
                        ? "bg-emerald-200"
                        : "bg-transparent group-hover:bg-emerald-300/50"
                    }`}
                  />
                  <Icon className="w-3.5 h-3.5 opacity-90" />
                  <span className="font-medium">
                    {t(`sidebar.company.links.${item.id}`, {
                      defaultValue: item.label,
                    })}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  const renderDashboardLinks = () => {
    if (dashboardLinks.length === 0) return null;
    return (
      <div className="px-2.5 py-2">
        <div className="px-1 pb-1 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
          {t("sidebar.dashboards.title")}
        </div>
        <div className="space-y-1">
          {dashboardLinks.map((item, index) => {
            const Icon = item.icon;
            const blocked = isFeatureBlocked(item.groupId);
            const isActive = activeGroup === item.groupId;
            const groupTabs = valueSystemGroups[item.groupId]?.tabs || [];
            const firstTab = groupTabs?.[0]?.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  if (blocked) return;
                  chooseCard(item.id);
                  setActiveGroup(item.groupId);
                  if (firstTab) {
                    setActiveTab(firstTab);
                    if (onViewChange) onViewChange(firstTab);
                  } else {
                    if (setActiveTab) setActiveTab(null);
                    delayViewChange("apps");
                  }
                }}
                disabled={blocked}
                className={`group relative w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-start transition-none text-[11px] ${
                  isActive
                    ? "bg-cyan-600 text-white border border-cyan-500/70"
                    : "bg-slate-900/80 text-slate-100 hover:bg-slate-800"
                } ${blocked ? "opacity-50 cursor-not-allowed" : ""}`}
              >
                <span
                  className={`absolute ${railEdgeClass} top-1/2 h-3.5 w-0.5 -translate-y-1/2 rounded-full ${
                    isActive
                      ? "bg-cyan-200"
                      : "bg-transparent group-hover:bg-cyan-300/50"
                  }`}
                />
                <Icon className="w-3.5 h-3.5 opacity-90" />
                <span className="font-medium">
                  {t(`sidebar.dashboards.links.${item.groupId}`, {
                    defaultValue: item.label,
                  })}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div
      dir={dir}
      className={`relative w-[228px] min-w-[228px] h-screen text-white text-[11px] overflow-hidden ${sidebarBorderClass} border-slate-800 bg-slate-950`}
    >
      <div className="relative flex h-full flex-col">
        <div className="px-3 py-3 border-b border-slate-800 bg-slate-950">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
              <div>
                <h1 className="text-[12px] font-semibold tracking-wide">
                  {t("sidebar.brand.name")}
                </h1>
                <p className="text-[9px] text-slate-400 leading-tight">
                  {t("sidebar.brand.subtitle")}
                </p>
              </div>
            </div>
            <span className="px-1.5 py-0.5 text-[9px] rounded-full border border-cyan-300/30 bg-cyan-900/40 text-cyan-100">
              {t("sidebar.brand.status")}
            </span>
          </div>

          <div className="mt-1.5 flex gap-1">
            <button
              onClick={() => {
                resetNavigation();
                chooseCard(null);
                delayViewChange("apps");
              }}
              className={`flex-1 inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-start transition-none ${
                isAppsActive
                  ? "bg-cyan-600 text-white border border-cyan-500/70"
                  : "bg-slate-900/80 text-slate-100 hover:bg-slate-800"
              }`}
            >
              <AppWindow className="w-3.5 h-3.5" />
              <div className="flex flex-col leading-tight">
                <span className="font-semibold text-[11px]">
                  {t("sidebar.apps.title")}
                </span>
                <span className="text-[9px] text-slate-300">
                  {t("sidebar.apps.subtitle")}
                </span>
              </div>
            </button>
          </div>
        </div>

        <nav className="flex-1 px-2.5 py-2 overflow-y-auto space-y-2">
          {renderCompanyList()}
          {renderCompanyLinks()}
          {renderAdminLinks()}
          {renderMainLinks()}
          {renderEvaluationSourcesLinks()}
        </nav>

        {renderDashboardLinks()}

        <div className="px-2.5 py-2">
          <button
            onClick={() => {
              if (ticketsBlocked) return;
              setActiveGroup(null);
              setActiveTab(null);
              if (onViewChange) onViewChange("tickets");
            }}
            disabled={ticketsBlocked}
            className={`group relative w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-start transition-none text-[11px] ${
              currentView === "tickets"
                ? "bg-cyan-600 text-white border border-cyan-500/70"
                : "bg-slate-900/80 text-slate-100 hover:bg-slate-800"
            } ${ticketsBlocked ? "opacity-50 cursor-not-allowed" : ""}`}
          >
            <span
              className={`absolute ${railEdgeClass} top-1/2 h-3.5 w-0.5 -translate-y-1/2 rounded-full ${
                currentView === "tickets"
                  ? "bg-cyan-200"
                  : "bg-transparent group-hover:bg-cyan-300/50"
              }`}
            />
            <MessageCircle className="w-3.5 h-3.5 opacity-90" />
            <span className="font-medium">{t("sidebar.tickets")}</span>
          </button>
          <button
            onClick={() => {
              if (settingsBlocked) return;
              setActiveGroup("settings");
              const groupTabs = valueSystemGroups.settings?.tabs || [];
              const firstTab = groupTabs?.[0]?.id;
              if (firstTab) {
                setActiveTab(firstTab);
                if (onViewChange) onViewChange(firstTab);
              } else {
                setActiveTab(null);
                delayViewChange("apps");
              }
            }}
            disabled={settingsBlocked}
            className={`group relative w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-start transition-none text-[11px] ${
              isSettingsActive
                ? "bg-cyan-600 text-white border border-cyan-500/70"
                : "bg-slate-900/80 text-slate-100 hover:bg-slate-800"
            } ${settingsBlocked ? "opacity-50 cursor-not-allowed" : ""}`}
          >
            <span
              className={`absolute ${railEdgeClass} top-1/2 h-3.5 w-0.5 -translate-y-1/2 rounded-full ${
                isSettingsActive
                  ? "bg-cyan-200"
                  : "bg-transparent group-hover:bg-cyan-300/50"
              }`}
            />
            <Settings className="w-3.5 h-3.5 opacity-90" />
            <span className="font-medium">{t("sidebar.settings")}</span>
          </button>
        </div>

        <div className="px-3 py-2 border-t border-slate-800 text-[9px] text-slate-400 flex items-center gap-1.5 bg-slate-950">
          <CircleDot className="w-3 h-3 text-emerald-400" />
          <span>{t("sidebar.systemOnline")}</span>
        </div>
      </div>
    </div>
  );
};

export default Sidebar;
