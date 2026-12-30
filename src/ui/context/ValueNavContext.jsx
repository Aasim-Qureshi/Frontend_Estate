import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import navigation from "../constants/navigation";
import { useSession } from "./SessionContext";
import { useTranslation } from "react-i18next";
import { useNavStatus } from "./NavStatusContext";
import usePersistentState from "../hooks/usePersistentState";

const { valueSystemCards, valueSystemGroups, findTabInfo } = navigation;

const ValueNavContext = createContext(null);

export const useValueNav = () => {
  const ctx = useContext(ValueNavContext);
  if (!ctx) {
    throw new Error("useValueNav must be used within ValueNavProvider");
  }
  return ctx;
};

const findCardForGroup = (groupId) =>
  valueSystemCards.find(
    (card) => Array.isArray(card.groups) && card.groups.includes(groupId),
  );

const repairMojibake = (value) => {
  if (!value || typeof value !== "string") return value;
  if (!/[\u00c3\u00c2\u00d8\u00d9]/.test(value)) return value;
  try {
    const bytes = Uint8Array.from(value, (ch) => ch.charCodeAt(0));
    return new TextDecoder("utf-8").decode(bytes);
  } catch (err) {
    return value;
  }
};

const normalizeCompany = (company) => {
  if (!company) return company;
  const fixedName = repairMojibake(company.name);
  if (fixedName === company.name) return company;
  return { ...company, name: fixedName };
};

const getCompanyKey = (company) => {
  if (!company) return "";
  const officeId = company.officeId || company.office_id;
  if (officeId !== undefined && officeId !== null) {
    return String(officeId);
  }
  return company.url || company.id || company.name || "";
};

const getCompanyOfficeId = (company) => {
  if (!company) return "";
  const officeId = company.officeId || company.office_id || "";
  return String(officeId || "").trim();
};

const getUserDefaultCompanyOfficeId = (user) => {
  const direct = user?.defaultCompanyOfficeId;
  if (direct !== undefined && direct !== null && String(direct).trim()) {
    return String(direct).trim();
  }
  const nested = user?.taqeem?.defaultCompanyOfficeId;
  if (nested !== undefined && nested !== null && String(nested).trim()) {
    return String(nested).trim();
  }
  return "";
};

// Spark Vision company active in the session (PublicUser.companyId).
const getSparkCompanyId = (user) => {
  const raw = user?.companyId;
  const text = raw === undefined || raw === null ? "" : String(raw).trim();
  return text || null;
};

// Upload tab -> the company type it works with. Outside these tabs every
// company is listed.
const TAB_COMPANY_TYPE = {
  "real-estate-upload": "real-estate",
  "machines-equipments-upload": "equipment",
};

const resolvePreferredCompanyStorageKey = (user, isGuest) => {
  const taqeemIdentifier = user?.taqeemUser || user?.taqeem?.username || null;
  if (taqeemIdentifier) {
    return `nav:preferred-company-url:taqeem:${String(taqeemIdentifier).trim()}`;
  }

  const identifier =
    user?.phone ||
    user?.id ||
    user?._id ||
    user?.userId ||
    user?.user?._id ||
    null;
  if (identifier) {
    return `nav:preferred-company-url:${identifier}`;
  }
  if (isGuest) {
    return "nav:preferred-company-url:guest";
  }
  return "nav:preferred-company-url:anonymous";
};

export const ValueNavProvider = ({ children }) => {
const { user, isGuest, isLoading: sessionLoading } = useSession();
  const { t } = useTranslation();
  const { taqeemStatus, setCompanyStatus, setTaqeemStatus } = useNavStatus();
  const [selectedCard, setSelectedCard] = useState(null);
  const [selectedDomain, setSelectedDomain] = useState(null);
  const [selectedCompany, setSelectedCompanyState] = usePersistentState(
    "nav:selected-company",
    null,
    {
      storage: "session",
      revive: (value) => normalizeCompany(value),
    },
  );
  const preferredCompanyStorageKey = useMemo(
    () => resolvePreferredCompanyStorageKey(user, isGuest),
    [isGuest, user],
  );
  const [preferredCompanyKey, setPreferredCompanyKey] = usePersistentState(
    preferredCompanyStorageKey,
    "",
    {
      storage: "local",
    },
  );
  const [companies, setCompanies] = useState([]);
  const companiesRef = useRef(companies);
  useEffect(() => { companiesRef.current = companies; }, [companies]);

  const [loadingCompanies, setLoadingCompanies] = useState(false);
  const [companyError, setCompanyError] = useState("");
  const [activeGroup, setActiveGroup] = useState(null);
  const [activeTab, setActiveTab] = useState(null);
  const [defaultCompanyOfficeId, setDefaultCompanyOfficeId] = useState(
    getUserDefaultCompanyOfficeId(user),
  );
  const [companySyncDone, setCompanySyncDone] = useState(false);

  // The selected company lives in sessionStorage, which outlives a logout.
  // When a different user (or Spark Vision company) logs in, drop the previous
  // owner's selection and list so their company never shows up for someone
  // else. A reload with the same user keeps the selection.
  const companyOwnerKey = user
    ? `${user?.id || user?._id || ""}|${getSparkCompanyId(user) || ""}`
    : "";
  useEffect(() => {
    if (sessionLoading) return;
    const storage = typeof window !== "undefined" ? window.sessionStorage : null;
    const OWNER_KEY = "nav:selected-company-owner";
    let previousOwner = null;
    try {
      previousOwner = storage?.getItem(OWNER_KEY) ?? null;
    } catch (err) {
      previousOwner = null;
    }
    if (previousOwner === companyOwnerKey) return;
    setSelectedCompanyState(null);
    setCompanies([]);
    setDefaultCompanyOfficeId("");
    try {
      if (companyOwnerKey) storage?.setItem(OWNER_KEY, companyOwnerKey);
      else storage?.removeItem(OWNER_KEY);
    } catch (err) {
      // ignore storage errors
    }
  }, [companyOwnerKey, sessionLoading, setSelectedCompanyState]);


  useEffect(() => {
    setDefaultCompanyOfficeId(getUserDefaultCompanyOfficeId(user));
  }, [
    user?._id,
    user?.id,
    user?.defaultCompanyOfficeId,
    user?.taqeem?.defaultCompanyOfficeId,
  ]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.localStorage) return;
    console.log("[syncCompanies] user at call time:", user);
    if (!user && !isGuest) return;
    if (preferredCompanyKey) return;
    const legacyKey = "nav:preferred-company-url";
    try {
      const raw = window.localStorage.getItem(legacyKey);
      if (raw === null || raw === undefined) return;
      const parsed = JSON.parse(raw);
      if (!parsed) return;
      setPreferredCompanyKey(String(parsed));
      window.localStorage.removeItem(legacyKey);
    } catch (err) {
      // ignore legacy migration errors
    }
  }, [isGuest, preferredCompanyKey, setPreferredCompanyKey, user]);


  const preferredCompanyMatches = useCallback(
    (company) => {
      if (!preferredCompanyKey || !company) return false;
      const candidates = [
        getCompanyKey(company),
        company.url,
        company.id,
        company.officeId,
        company.office_id,
        company.name,
      ]
        .filter(
          (value) => value !== undefined && value !== null && value !== "",
        )
        .map((value) => String(value));
      return candidates.includes(String(preferredCompanyKey));
    },
    [preferredCompanyKey],
  );

  const preferredCompany = useMemo(() => {
    if (!preferredCompanyKey) return null;
    const match = companies.find((c) => preferredCompanyMatches(c));
    return match ? normalizeCompany(match) : null;
  }, [companies, preferredCompanyKey, preferredCompanyMatches]);

  // Companies offered in the current upload tab: real-estate companies on the
  // Real Estate tab, equipment companies on the Equipment tab. Companies whose
  // type is still unknown are hidden there (counted in hiddenUnknownCount so
  // the UI can point to Settings > Company Management).
  const activeCompanyType = TAB_COMPANY_TYPE[activeTab] || null;
  const matchesActiveType = useCallback(
    (company) =>
      !activeCompanyType || (company?.type || "unknown") === activeCompanyType,
    [activeCompanyType],
  );
  const visibleCompanies = useMemo(
    () => (activeCompanyType ? companies.filter(matchesActiveType) : companies),
    [activeCompanyType, companies, matchesActiveType],
  );
  const hiddenUnknownCount = useMemo(
    () =>
      activeCompanyType
        ? companies.filter((c) => (c?.type || "unknown") === "unknown").length
        : 0,
    [activeCompanyType, companies],
  );

  const getCardLabel = useCallback(
    (cardId) => {
      const card = valueSystemCards.find((c) => c.id === cardId);
      return t(`navigation.cards.${cardId}.title`, {
        defaultValue: card?.title || cardId,
      });
    },
    [t],
  );

  const getDomainLabel = useCallback(
    (domainId) => {
      const fallbacks = {
        "real-estate": "Real Estate",
        equipments: "Equipment",
      };
      return t(`sidebar.domains.${domainId}`, {
        defaultValue: fallbacks[domainId] || domainId,
      });
    },
    [t],
  );


  const normalizeCompanyList = useCallback((payload) => {
    if (!payload) return [];
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload.data)) return payload.data;
    if (Array.isArray(payload.items)) return payload.items;
    if (Array.isArray(payload.results)) return payload.results;
    if (Array.isArray(payload?.data?.data)) return payload.data.data;
    return [];
  }, []);

  const extractCompaniesMeta = useCallback((payload) => {
    if (!payload || typeof payload !== "object") return null;
    if (payload.meta && typeof payload.meta === "object") return payload.meta;
    if (payload.data?.meta && typeof payload.data.meta === "object")
      return payload.data.meta;
    return null;
  }, []);

  const applyCompaniesMeta = useCallback((meta) => {
    if (!meta || typeof meta !== "object") return;
    if (Object.prototype.hasOwnProperty.call(meta, "defaultCompanyOfficeId")) {
      const raw = meta.defaultCompanyOfficeId;
      const normalized =
        raw === undefined || raw === null ? "" : String(raw).trim();
      setDefaultCompanyOfficeId(normalized);
    }
  }, []);

  const resetNavigation = useCallback(() => {
    setSelectedCard(null);
    setSelectedDomain(null);
    setActiveGroup(null);
    setActiveTab(null);
  }, []);

  const resetAll = useCallback(() => {
    resetNavigation();
    setSelectedCompanyState(null);
    setCompanies([]);
    setCompanyError("");
    setDefaultCompanyOfficeId("");
  }, [resetNavigation, setSelectedCompanyState]);

  const chooseCard = useCallback((cardId) => {
    setSelectedCard(cardId);
    setSelectedDomain(null);
    setActiveGroup(null);
    setActiveTab(null);
  }, []);

  const chooseDomain = useCallback((domainId) => {
    setSelectedDomain(domainId);
    setActiveGroup(null);
    setActiveTab(null);
  }, []);

  const loadSavedCompanies = useCallback(
    async (overrides = {}) => {
      const effectiveUserId = overrides?.userId || user?.id || user?._id;
      const effectiveCompanyId =
        overrides?.companyId || getSparkCompanyId(user);

      if (!effectiveUserId || isGuest) {
        setCompanyError("");
        return companiesRef.current;
      }
      if (!window?.electronAPI?.apiRequest) {
        setCompanyError(t("navigation.companyFetchUnavailable"));
        return [];
      }

      setLoadingCompanies(true);
      setCompanyError("");
      try {
        // Companies are owned by the Spark Vision company, so every member
        // gets the list one teammate fetched from Taqeem.
        const params = new URLSearchParams({ userId: String(effectiveUserId) });
        if (effectiveCompanyId) params.set("companyId", String(effectiveCompanyId));
        const res = await window.electronAPI.apiRequest(
          "GET",
          `/api/companes/me?${params.toString()}`,
        );
        applyCompaniesMeta(extractCompaniesMeta(res));
        const list = normalizeCompanyList(res).map(normalizeCompany);
        if (list.length > 0 || companiesRef.current.length > 0) setCompanies(list);
        return list;
      } catch (err) {
        setCompanyError(
          err?.response?.data?.message ||
            err?.message ||
            t("navigation.loadCompaniesFailed"),
        );
        return [];
      } finally {
        setLoadingCompanies(false);
      }
    },
    [applyCompaniesMeta, extractCompaniesMeta, normalizeCompanyList, t, user, isGuest],
  );

  const syncCompanies = useCallback(
    async (items = [], overrides = {}) => {
      if (!window?.electronAPI?.apiRequest) {
        throw new Error(t("navigation.companySyncUnavailable"));
      }
      const effectiveUserId = overrides?.userId || user?.id || user?._id;
      const effectiveCompanyId =
        overrides?.companyId || getSparkCompanyId(user);
      if (!effectiveUserId) {
        throw new Error(t("navigation.loginRequiredToSaveCompanies"));
      }

      const res = await window.electronAPI.apiRequest(
        "POST",
        "/api/companes/sync",
        {
          userId: effectiveUserId,
          companyId: effectiveCompanyId || null,
          companies: items,
        },
      );
      applyCompaniesMeta(extractCompaniesMeta(res));
      const list = normalizeCompanyList(res);
      const fresh = await loadSavedCompanies({
        userId: effectiveUserId,
        companyId: effectiveCompanyId,
      });
      if (fresh.length === 0 && list.length > 0) {
        setCompanies(list.map(normalizeCompany));
      }
      return list;
    },
    [applyCompaniesMeta, extractCompaniesMeta, loadSavedCompanies, normalizeCompanyList, t, user],
  );

  // Set one saved company's type ("real-estate" | "equipment" | "unknown").
  // `source` is "manual" (picked by the user) or "detected" (Full Fetch).
  const setCompanyType = useCallback(
    async (company, type, { source = "manual", draftReportNumber = null } = {}) => {
      const docId = company?._id;
      if (!docId) throw new Error("This company has not been saved yet.");
      if (!window?.electronAPI?.apiRequest) {
        throw new Error(t("navigation.companySyncUnavailable"));
      }
      const res = await window.electronAPI.apiRequest(
        "PATCH",
        `/api/companes/${encodeURIComponent(docId)}/type`,
        {
          userId: user?.id || user?._id,
          companyId: getSparkCompanyId(user),
          type,
          source,
          draftReportNumber,
        },
      );
      const updated = res?.data ? normalizeCompany(res.data) : null;
      if (updated) {
        setCompanies((prev) =>
          prev.map((c) => (String(c._id) === String(updated._id) ? updated : c)),
        );
      }
      return updated;
    },
    [t, user],
  );

  // Full Fetch type detection, one company after another (the Taqeem browser
  // can only do one at a time). Each detection creates a Taqeem DRAFT report
  // for that company (prototype; drafts are not deleted). The type is saved
  // as soon as each company is done, so a later failure keeps earlier results.
  // onProgress({ index, total, company, status, type?, error?, draftReportNumber? })
  const detectCompanyTypes = useCallback(
    async (list = [], { onProgress } = {}) => {
      if (!window?.electronAPI?.detectCompanyType) {
        throw new Error("Company type detection is unavailable.");
      }
      const targets = list.filter((c) => c && (c.officeId || c.office_id));
      const results = [];
      for (let i = 0; i < targets.length; i += 1) {
        const company = targets[i];
        const facilityId = String(company.officeId || company.office_id);
        onProgress?.({ index: i, total: targets.length, company, status: "running" });
        let entry;
        try {
          const res = await window.electronAPI.detectCompanyType(facilityId);
          if (res?.status === "SUCCESS" && res.type) {
            await setCompanyType(company, res.type, {
              source: "detected",
              draftReportNumber: res.draftReportNumber,
            });
            entry = {
              company,
              status: "success",
              type: res.type,
              draftReportNumber: res.draftReportNumber || null,
            };
          } else {
            entry = {
              company,
              status: "failed",
              error: res?.error || "Type not detected",
              draftReportNumber: res?.draftReportNumber || null,
            };
          }
        } catch (err) {
          entry = { company, status: "failed", error: err?.message || String(err) };
        }
        results.push(entry);
        onProgress?.({ index: i, total: targets.length, ...entry });
      }
      return results;
    },
    [setCompanyType],
  );

  useEffect(() => {
    if (sessionLoading) return;
    if (user && !isGuest) {
      loadSavedCompanies();
    } else {
      setCompanies([]);
      setCompanyError("");
    }
  }, [user, isGuest, loadSavedCompanies, sessionLoading]);

  const dbLoadAttempted = useRef(false);
  useEffect(() => {
    if (sessionLoading || isGuest) return;
    if (taqeemStatus?.state === "success" && companies.length === 0 && !dbLoadAttempted.current) {
      dbLoadAttempted.current = true;
      loadSavedCompanies();
    }
  }, [sessionLoading, isGuest, companies, loadSavedCompanies, taqeemStatus?.state]);
  useEffect(() => {
    if (taqeemStatus?.state !== "success") {
      return;
    }
    if (!window?.electronAPI?.checkStatus) return;
    let cancelled = false;

    const heartbeat = async () => {
      if (cancelled) return;
      try {
        const res = await window.electronAPI.checkStatus();
        const statusCode = String(res?.status || "").toUpperCase();
        const browserClosed =
          res?.browserOpen === false || statusCode.includes("CLOSED");
        const notLogged = statusCode.includes("NOT_LOGGED_IN");
        const sessionLikelyAlive =
          res?.browserOpen === true && !browserClosed && !notLogged;
        if (browserClosed || notLogged) {
          setTaqeemStatus("info", "Taqeem login: Off");
          setCompanyStatus(
            "info",
            t("layout.status.companyDefault", {
              defaultValue: "No company selected",
            }),
          );
        } else if (sessionLikelyAlive) {
          setTaqeemStatus("success", "Taqeem login: On");
        }
      } catch (err) {
        console.warn(
          "Taqeem heartbeat check failed; keeping current session state.",
          err,
        );
      } finally {
        if (!cancelled) {
          setTimeout(heartbeat, 8000);
        }
      }
    };

    heartbeat();
    return () => {
      cancelled = true;
    };
  }, [setCompanyStatus, setTaqeemStatus, taqeemStatus?.state, t]);


  const persistDefaultCompany = useCallback(
    async (officeId) => {
      const normalizedOffice = String(officeId || "").trim();
      if (!normalizedOffice) return null;

      const effectiveUserId = user?.id || user?._id;
      if (!effectiveUserId || !window?.electronAPI?.apiRequest) return normalizedOffice;

      try {
        const response = await window.electronAPI.apiRequest(
          "POST",
          "/api/users/taqeem/default-company",
          { userId: effectiveUserId, officeId: normalizedOffice },
        );
        const resolved = String(response?.officeId || normalizedOffice).trim();
        setDefaultCompanyOfficeId(resolved);
        return resolved;
      } catch (err) {
        const msg =
          err?.response?.data?.message ||
          err?.message ||
          t("navigation.loadCompaniesFailed");
        setCompanyStatus("error", msg);
        return null;
      }
    },
    [setCompanyStatus, t, user],
  );

  const setSelectedCompany = useCallback(
    async (company, options = {}) => {
      const {
        skipNavigation = true,
        quiet = false,
        setAsDefault = false,
        onlyIfUnset = false,
        persistDefault = false,
      } = options;
      if (!company) {
        setSelectedCompanyState(null);
        if (!quiet) {
          setCompanyStatus(
            "info",
            t("layout.status.companyDefault", {
              defaultValue: "No company selected",
            }),
          );
        }
        return null;
      }
      const normalized = normalizeCompany(company);
      const preferredKey = getCompanyKey(normalized);
      const selectedOfficeId = getCompanyOfficeId(normalized);

      setSelectedCompanyState(normalized);
      if (setAsDefault) {
        const hasPreferred = Boolean(preferredCompanyKey);
        if (!hasPreferred || !onlyIfUnset) {
          setPreferredCompanyKey(preferredKey);
        }
        if (persistDefault && selectedOfficeId) {
          await persistDefaultCompany(selectedOfficeId);
        }
      }
      if (!quiet) {
        setCompanyStatus(
          "success",
          `Company: ${normalized.name || t("sidebar.company.fallback")}`,
        );
      }
      return normalized;
    },
    [
      persistDefaultCompany,
      preferredCompanyKey,
      setCompanyStatus,
      setPreferredCompanyKey,
      setSelectedCompanyState,
      t,
    ],
  );

  const setPreferredCompany = useCallback(
    async (company, options = {}) => {
      const {
        applySelection = true,
        quiet = false,
        persistDefault = false,
      } = options;
      const normalized = company ? normalizeCompany(company) : null;
      setPreferredCompanyKey(getCompanyKey(normalized));
      if (!normalized) {
        if (applySelection) {
          await setSelectedCompany(null, { quiet });
        }
        return null;
      }

      if (!applySelection) {
        if (persistDefault) {
          const officeId = getCompanyOfficeId(normalized);
          if (officeId) {
            await persistDefaultCompany(officeId);
          }
        }
        return normalized;
      }

      if (applySelection) {
        await setSelectedCompany(normalized, {
          quiet,
          setAsDefault: true,
          onlyIfUnset: false,
          persistDefault,
        });
      }
      return normalized;
    },
    [persistDefaultCompany, setPreferredCompanyKey, setSelectedCompany],
  );

  const replaceCompanies = useCallback(
    async (list = [], options = {}) => {
      const normalized = Array.isArray(list) ? list.map(normalizeCompany) : [];
      setCompanies(normalized);
      setCompanyError("");
      const autoSelect = options.autoSelect !== false;
      const selectable = normalized.filter(matchesActiveType);
      if (autoSelect && selectable.length > 0) {
        const serverDefault = defaultCompanyOfficeId
          ? selectable.find(
              (c) => getCompanyOfficeId(c) === defaultCompanyOfficeId,
            )
          : null;
        const preferred =
          selectable.find((c) => preferredCompanyMatches(c)) || null;
        const candidate = serverDefault || preferred;
        if (candidate) {
          await setSelectedCompany(candidate, {
            skipNavigation: options.skipNavigation !== false,
            quiet: options.quiet || false,
          });
        }
      }
      return normalized;
    },
    [
      defaultCompanyOfficeId,
      matchesActiveType,
      preferredCompanyMatches,
      setSelectedCompany,
    ],
  );

  // useEffect(() => {
  //   const type = domainToType(selectedDomain);
  //   const currentList = companiesByType[type] || [];
  //   const shouldAutoFetch =
  //     taqeemStatus?.state === "success" &&
  //     !loadingCompanies &&
  //     !autoLoadedCompanies[type] &&
  //     currentList.length === 0;
  //   if (!shouldAutoFetch) return;

  //   const fetcher =
  //     type === "real-estate"
  //       ? window?.electronAPI?.getCompaniesRealEstate
  //       : window?.electronAPI?.getCompanies;
  //   if (!fetcher) return;

  //   setAutoLoadedCompanies((prev) => ({ ...prev, [type]: true }));
  //   (async () => {
  //     setLoadingCompanies(true);
  //     setCompanyError("");
  //     try {
  //       const data = await fetcher();
  //       if (data?.status === "SUCCESS") {
  //         const normalized = (data.data || []).map(normalizeCompany);
  //         let synced = normalized;
  //         if (syncCompanies && normalized.length > 0) {
  //           try {
  //             const syncedRes = await syncCompanies(
  //               normalized.map((c) => ({ ...c, type: c.type || type })),
  //               type,
  //             );
  //             if (Array.isArray(syncedRes) && syncedRes.length > 0) {
  //               synced = syncedRes.map(normalizeCompany);
  //             }
  //           } catch (err) {
  //             console.warn("Failed to sync companies", err);
  //           }
  //         }
  //         await replaceCompanies(synced, {
  //           quiet: true,
  //           skipNavigation: true,
  //           autoSelect: true,
  //           type,
  //         });
  //         setCompanyStatus(
  //           "info",
  //           t("sidebar.company.selectToContinue", {
  //             defaultValue: "Select a company to view main links.",
  //           }),
  //         );
  //       } else {
  //         setCompanyError(data?.error || t("navigation.loadCompaniesFailed"));
  //       }
  //     } catch (err) {
  //       setCompanyError(err?.message || t("navigation.loadCompaniesFailed"));
  //     } finally {
  //       setLoadingCompanies(false);
  //     }
  //   })();
  // }, [
  //   autoLoadedCompanies,
  //   companiesByType,
  //   loadingCompanies,
  //   replaceCompanies,
  //   selectedDomain,
  //   setCompanyStatus,
  //   syncCompanies,
  //   taqeemStatus?.state,
  //   t,
  // ]);

  useEffect(() => {
    if (taqeemStatus?.state !== "success") {
      setCompanySyncDone(false);
      return;
    }
    if (selectedCompany && !companySyncDone) {
      setCompanySyncDone(true);
      setSelectedCompany(selectedCompany, { quiet: true });
    }
  }, [
    companySyncDone,
    selectedCompany,
    setSelectedCompany,
    taqeemStatus?.state,
  ]);


  const ensureCompaniesLoaded = useCallback(
    async (overrides = {}) => {
      if (companiesRef.current.length > 0) return companiesRef.current;
      return loadSavedCompanies(overrides);
    },
    [loadSavedCompanies],
  );

  const autoSelectDefaultCompany = useCallback(
    async (options = {}) => {
      const { skipNavigation = true, quiet = false, companiesList = null } = options;
      const availableCompanies = (
        companiesList && companiesList.length > 0
          ? companiesList
          : companiesRef.current.length > 0
            ? companiesRef.current
            : await ensureCompaniesLoaded()
      ).filter(matchesActiveType);
      const normalizedOfficeId = String(defaultCompanyOfficeId || "").trim();
      const defaultCompany = normalizedOfficeId
        ? availableCompanies.find((c) => getCompanyOfficeId(c) === normalizedOfficeId)
        : null;
      const preferredCandidate =
        availableCompanies.find((c) => preferredCompanyMatches(c)) || null;
      const candidate = defaultCompany || preferredCandidate;
      if (!candidate) return null;
      return setSelectedCompany(candidate, { skipNavigation, quiet });
    },
    [defaultCompanyOfficeId, ensureCompaniesLoaded, matchesActiveType, preferredCompanyMatches, setSelectedCompany],
  );

  useEffect(() => {
    if (!visibleCompanies || visibleCompanies.length === 0) return;
    if (selectedCompany) return;
    autoSelectDefaultCompany({
      skipNavigation: true,
      quiet: true,
    }).catch(() => {});
  }, [autoSelectDefaultCompany, visibleCompanies, selectedCompany]);

  // Drop the selection when it isn't offered here: the company is gone, or it
  // is not of the current tab's type (e.g. an equipment company selected
  // before switching to the Real Estate tab).
  useEffect(() => {
    if (!selectedCompany || companies.length === 0) return;
    const key = getCompanyKey(selectedCompany);
    const current = companies.find((c) => getCompanyKey(c) === key);
    if (!current || !matchesActiveType(current)) {
      setSelectedCompanyState(null);
    }
  }, [companies, matchesActiveType, selectedCompany, setSelectedCompanyState]);

  const syncNavForView = useCallback(
    (viewId) => {
      const info = findTabInfo(viewId);
      if (!info) {
        setActiveTab(null);
        return;
      }
      const owningCard = findCardForGroup(info.groupId);
      if (owningCard?.id) {
        setSelectedCard(owningCard.id);
      }

      if (owningCard?.id === "uploading-reports") {
        // preserve existing domain/company if already set; otherwise default to equipments
        if (!selectedDomain) {
          setSelectedDomain("equipments");
        }
      } else {
        setSelectedDomain(null);
      }
      setActiveGroup(info.groupId);
      setActiveTab(viewId);
    },
    [selectedDomain],
  );

  const breadcrumbs = useMemo(() => {
    const items = [{ label: t("navigation.apps"), key: "apps" }];
    if (selectedCard) {
      items.push({
        label: getCardLabel(selectedCard),
        key: selectedCard,
        kind: "card",
      });
    }
    if (selectedDomain) {
      items.push({
        label: getDomainLabel(selectedDomain),
        key: selectedDomain,
        kind: "domain",
      });
    }
    if (selectedCompany) {
      items.push({
        label: selectedCompany.name || t("sidebar.company.fallback"),
        key: selectedCompany.name || "company",
        kind: "company",
        value: selectedCompany,
      });
    }
    if (activeGroup) {
      const group = valueSystemGroups[activeGroup];
      items.push({
        label: t(`navigation.groups.${activeGroup}.title`, {
          defaultValue: group?.title || activeGroup,
        }),
        key: activeGroup,
        kind: "group",
      });
    }
    if (activeTab) {
      const info = findTabInfo(activeTab);
      if (info?.tab) {
        items.push({
          label: t(`navigation.tabs.${activeTab}.label`, {
            defaultValue: info.tab.label,
          }),
          key: activeTab,
          kind: "tab",
        });
      }
    }
    return items;
  }, [
    activeGroup,
    activeTab,
    getCardLabel,
    getDomainLabel,
    selectedCard,
    selectedCompany,
    selectedDomain,
    t,
  ]);

  return (
    <ValueNavContext.Provider
      value={{
        selectedCard,
        selectedDomain,
        selectedCompany,
        preferredCompany,
        preferredCompanyKey,
        defaultCompanyOfficeId,
        companies,
        visibleCompanies,
        activeCompanyType,
        hiddenUnknownCount,
        loadingCompanies,
        companyError,
        activeGroup,
        activeTab,
        setActiveGroup,
        setActiveTab,
        resetAll,
        chooseCard,
        chooseDomain,
        loadSavedCompanies,
        ensureCompaniesLoaded,
        autoSelectDefaultCompany,
        syncCompanies,
        setCompanyType,
        detectCompanyTypes,
        replaceCompanies,
        setSelectedCompany,
        setPreferredCompany,
        syncNavForView,
        breadcrumbs,
        valueSystemCards,
        valueSystemGroups,
        resetNavigation,
      }}
    >
      {children}
    </ValueNavContext.Provider>
  );
};

export default ValueNavContext;
