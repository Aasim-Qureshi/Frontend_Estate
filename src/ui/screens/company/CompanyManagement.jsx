import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ScanSearch,
  XCircle,
} from "lucide-react";
import { useValueNav } from "../../context/ValueNavContext";
import { useNavStatus } from "../../context/NavStatusContext";

/**
 * Settings > Company Management.
 *
 * Lists the Taqeem companies saved for the user's Spark Vision company and
 * lets them set each company's report type, by hand or by detecting it on
 * Taqeem (one company or many). Detection is a PROTOTYPE: it creates a draft
 * report on Taqeem for every company it checks, and drafts are not deleted.
 */

const TYPE_OPTIONS = ["unknown", "real-estate", "equipment"];

const companyRowKey = (company) =>
  String(company?._id || company?.officeId || company?.name || "");

const CompanyManagement = () => {
  const { t } = useTranslation();
  const { taqeemStatus } = useNavStatus();
  const {
    companies,
    loadingCompanies,
    companyError,
    loadSavedCompanies,
    setCompanyType,
    detectCompanyTypes,
  } = useValueNav();

  const [selected, setSelected] = useState(() => new Set());
  // rowKey -> { status: "running" | "success" | "failed", error?, draftReportNumber? }
  const [rowState, setRowState] = useState({});
  const [savingKey, setSavingKey] = useState(null);
  const [progress, setProgress] = useState(null);
  const [message, setMessage] = useState(null);

  const busy = Boolean(progress);
  const taqeemOn = taqeemStatus?.state === "success";
  const list = useMemo(() => (Array.isArray(companies) ? companies : []), [companies]);
  const allSelected = list.length > 0 && list.every((c) => selected.has(companyRowKey(c)));

  const typeLabel = (type) =>
    ({
      unknown: t("companyManagement.types.unknown", { defaultValue: "Unknown" }),
      "real-estate": t("companyManagement.types.realEstate", { defaultValue: "Real estate" }),
      equipment: t("companyManagement.types.equipment", { defaultValue: "Equipment" }),
    })[type] || type;

  const sourceBadge = (company) => {
    const type = company?.type || "unknown";
    if (type === "unknown") return null;
    const source = company?.typeSource;
    const map = {
      manual: {
        text: t("companyManagement.source.manual", { defaultValue: "Set manually" }),
        cls: "bg-blue-50 text-blue-700 border-blue-200",
      },
      detected: {
        text: t("companyManagement.source.detected", { defaultValue: "Detected" }),
        cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
      },
    };
    const entry = map[source] || {
      text: t("companyManagement.source.unverified", { defaultValue: "Unverified" }),
      cls: "bg-gray-50 text-gray-600 border-gray-200",
    };
    return (
      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] ${entry.cls}`}>
        {entry.text}
      </span>
    );
  };

  const toggleRow = (key) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(list.map(companyRowKey)));
  };

  const handleTypeChange = async (company, type) => {
    const key = companyRowKey(company);
    setSavingKey(key);
    setMessage(null);
    try {
      await setCompanyType(company, type, { source: "manual" });
    } catch (err) {
      setMessage({ kind: "error", text: err?.message || String(err) });
    } finally {
      setSavingKey(null);
    }
  };

  const runDetection = async (targets) => {
    if (!targets.length || busy) return;
    setMessage(null);
    setRowState((prev) => {
      const next = { ...prev };
      targets.forEach((c) => {
        delete next[companyRowKey(c)];
      });
      return next;
    });
    setProgress({ done: 0, total: targets.length });
    try {
      const results = await detectCompanyTypes(targets, {
        onProgress: (p) => {
          const key = companyRowKey(p.company);
          setRowState((prev) => ({
            ...prev,
            [key]: {
              status: p.status,
              error: p.error,
              draftReportNumber: p.draftReportNumber,
            },
          }));
          if (p.status !== "running") {
            setProgress({ done: p.index + 1, total: p.total });
          }
        },
      });
      const failed = results.filter((r) => r.status !== "success").length;
      setMessage(
        failed
          ? {
              kind: "error",
              text: t("companyManagement.messages.someFailed", {
                defaultValue: "Detection failed for {{failed}} of {{total}} companies.",
                failed,
                total: results.length,
              }),
            }
          : {
              kind: "success",
              text: t("companyManagement.messages.allDone", {
                defaultValue: "Detected the type of {{total}} companies.",
                total: results.length,
              }),
            },
      );
    } catch (err) {
      setMessage({ kind: "error", text: err?.message || String(err) });
    } finally {
      setProgress(null);
    }
  };

  const selectedCompanies = list.filter((c) => selected.has(companyRowKey(c)));
  const unknownCompanies = list.filter((c) => (c?.type || "unknown") === "unknown");

  return (
    <div className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-50">
            <Building2 className="h-5 w-5 text-blue-600" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-gray-800">
              {t("companyManagement.title", { defaultValue: "Company Management" })}
            </h2>
            <p className="text-xs text-gray-500">
              {t("companyManagement.subtitle", {
                defaultValue: "{{count}} Taqeem companies fetched for your company.",
                count: list.length,
              })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadSavedCompanies()}
            disabled={busy || loadingCompanies}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingCompanies ? "animate-spin" : ""}`} />
            {t("companyManagement.actions.refresh", { defaultValue: "Refresh" })}
          </button>
          <button
            type="button"
            onClick={() => runDetection(selectedCompanies)}
            disabled={busy || selectedCompanies.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <ScanSearch className="h-3.5 w-3.5" />
            {t("companyManagement.actions.detectSelected", {
              defaultValue: "Detect type of selected ({{count}})",
              count: selectedCompanies.length,
            })}
          </button>
          <button
            type="button"
            onClick={() => runDetection(unknownCompanies)}
            disabled={busy || unknownCompanies.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-600 bg-white px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
          >
            <ScanSearch className="h-3.5 w-3.5" />
            {t("companyManagement.actions.detectUnknown", {
              defaultValue: "Detect all unknown ({{count}})",
              count: unknownCompanies.length,
            })}
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {t("companyManagement.draftWarning", {
            defaultValue:
              "Detecting a type opens Taqeem's create-report form for that company and saves page 1 with default values. This creates a draft report on Taqeem for every company checked. Drafts are not deleted automatically; the draft's report number is shown next to the company.",
          })}
        </span>
      </div>

      {!taqeemOn && (
        <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600">
          {t("companyManagement.taqeemOff", {
            defaultValue: "Log in to Taqeem before detecting types.",
          })}
        </div>
      )}

      {progress && (
        <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t("companyManagement.progress", {
            defaultValue: "Detecting types: {{done}} of {{total}} done...",
            done: progress.done,
            total: progress.total,
          })}
        </div>
      )}

      {message && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            message.kind === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-green-200 bg-green-50 text-green-800"
          }`}
        >
          {message.text}
        </div>
      )}

      {companyError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {companyError}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-xs uppercase text-gray-500">
            <tr>
              <th className="px-3 py-2 text-start">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  disabled={busy || list.length === 0}
                />
              </th>
              <th className="px-3 py-2 text-start">
                {t("companyManagement.columns.name", { defaultValue: "Company" })}
              </th>
              <th className="px-3 py-2 text-start">
                {t("companyManagement.columns.officeId", { defaultValue: "Office ID" })}
              </th>
              <th className="px-3 py-2 text-start">
                {t("companyManagement.columns.type", { defaultValue: "Type" })}
              </th>
              <th className="px-3 py-2 text-start">
                {t("companyManagement.columns.status", { defaultValue: "Status" })}
              </th>
              <th className="px-3 py-2 text-end">
                {t("companyManagement.columns.actions", { defaultValue: "Actions" })}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {list.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-xs text-gray-500">
                  {loadingCompanies
                    ? t("companyManagement.loading", { defaultValue: "Loading companies..." })
                    : t("companyManagement.empty", {
                        defaultValue:
                          "No companies yet. Use Quick Fetch or Full Fetch in the sidebar to fetch them from Taqeem.",
                      })}
                </td>
              </tr>
            )}
            {list.map((company) => {
              const key = companyRowKey(company);
              const state = rowState[key];
              const type = company?.type || "unknown";
              const draft = state?.draftReportNumber || company?.lastDraftReportNumber;
              const canDetect = Boolean(company?.officeId || company?.office_id);
              return (
                <tr key={key} className="align-top">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selected.has(key)}
                      onChange={() => toggleRow(key)}
                      disabled={busy}
                    />
                  </td>
                  <td className="px-3 py-2 font-medium text-gray-800">{company?.name}</td>
                  <td className="px-3 py-2 text-gray-600">
                    {company?.officeId || company?.office_id || "-"}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-col gap-1">
                      <select
                        value={type}
                        onChange={(e) => handleTypeChange(company, e.target.value)}
                        disabled={busy || savingKey === key || !company?._id}
                        className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-800 disabled:opacity-50"
                      >
                        {TYPE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {typeLabel(opt)}
                          </option>
                        ))}
                      </select>
                      {sourceBadge(company)}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {state?.status === "running" && (
                      <span className="inline-flex items-center gap-1 text-blue-700">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {t("companyManagement.status.running", { defaultValue: "Detecting..." })}
                      </span>
                    )}
                    {state?.status === "success" && (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t("companyManagement.status.success", { defaultValue: "Detected" })}
                      </span>
                    )}
                    {state?.status === "failed" && (
                      <span className="inline-flex items-start gap-1 text-red-700">
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {state.error ||
                          t("companyManagement.status.failed", { defaultValue: "Failed" })}
                      </span>
                    )}
                    {draft && (
                      <div className="mt-1 text-[11px] text-gray-500">
                        {t("companyManagement.draftNumber", {
                          defaultValue: "Taqeem draft: {{number}}",
                          number: draft,
                        })}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-end">
                    <button
                      type="button"
                      onClick={() => runDetection([company])}
                      disabled={busy || !canDetect || !company?._id}
                      className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                      <ScanSearch className="h-3.5 w-3.5" />
                      {t("companyManagement.actions.detect", { defaultValue: "Detect type" })}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default CompanyManagement;
