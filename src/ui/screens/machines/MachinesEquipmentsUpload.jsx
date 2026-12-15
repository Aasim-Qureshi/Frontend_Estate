import React, { useEffect, useState } from "react";
import {
  ChevronRight,
  ChevronDown,
  Loader2,
  Cog,
  Info,
  Search,
  RefreshCw,
} from "lucide-react";
import {
  StepProgress,
  ActionDropdown,
  BulkBar,
  TableHeader,
  TaqeemIdCell,
  Field,
  ACTIONS,
  PROGRESS_STATUS_CONFIG,
} from "../realEstate/RealEstateUpload";
import { useValueNav } from "../../context/ValueNavContext";
import { useSession } from "../../context/SessionContext";
import { useNavStatus } from "../../context/NavStatusContext";
import { ensureTaqeemAuthorized } from "../../../shared/helper/taqeemAuthWrap";

// Records come from the Python worker (scripts/equipment/record_map.py).
const AUTH_OK = ["SUCCESS","CHECK","AUTHORIZED","SYNCED","LOGIN_SUCCESS","NORMAL_ACCOUNT","BOOTSTRAP_GRANTED"];

// Auth + company check, then Step 1 fill on Taqeem. Returns { ok, error? }.
async function runStep1(report, ctx) {
  const { selectedCompany, isGuest, login, onViewChange, isTaqeemLoggedIn, setTaqeemStatus } = ctx;
  const facilityId = selectedCompany?.facilityId || selectedCompany?.officeId || null;
  if (!facilityId) return { ok: false, error: "Select a company from the sidebar first." };

  const auth = isTaqeemLoggedIn
    ? { success: true, status: "SUCCESS" }
    : await ensureTaqeemAuthorized(null, onViewChange, isTaqeemLoggedIn, 0, login, setTaqeemStatus, { isGuest });
  const authed = auth === true || auth?.success === true || AUTH_OK.includes(String(auth?.status || "").toUpperCase());
  if (!authed) return { ok: false, error: "Taqeem login/authorization failed." };

  if (!window?.electronAPI?.submitEquipmentStep1) return { ok: false, error: "Equipment submit is not available." };
  const res = await window.electronAPI.submitEquipmentStep1(report.id, facilityId, ctx.assetsMode || "manual");
  if (res?.status !== "SUCCESS") return { ok: false, error: res?.error || `Step 1 failed${res?.step ? ` (${res.step})` : ""}.` };
  return { ok: true };
}

const EDIT_FIELDS = [
  { key: "assetName", label: "Asset Name", type: "text" },
  { key: "manufacturer", label: "Manufacturer", type: "text" },
  { key: "model", label: "Model", type: "text" },
  { key: "serialNo", label: "Serial No.", type: "text" },
  { key: "yearOfManufacture", label: "Year of Manufacture", type: "number" },
  {
    key: "condition",
    label: "Condition",
    type: "select",
    options: ["ممتازة", "جيدة", "متوسطة", "ضعيفة"],
  },
  { key: "quantity", label: "Quantity", type: "number" },
  { key: "location", label: "Location", type: "text" },
  { key: "valuationDate", label: "Valuation Date", type: "date" },
  { key: "finalAssetValue", label: "Final Value", type: "number" },
];

const getProgressStatus = (r) =>
  r.approved ? "APPROVED" : r.sent ? "SENT" : r.submitted || r.taqeemId ? "SUBMITTED" : "NOT_SUBMITTED";

const BADGES = {
  APPROVED: PROGRESS_STATUS_CONFIG.APPROVED,
  SENT: PROGRESS_STATUS_CONFIG.SENT,
  SUBMITTED: PROGRESS_STATUS_CONFIG.SUBMITTED,
  NOT_SUBMITTED: { ...PROGRESS_STATUS_CONFIG.NOT_SUBMITTED, label: "New" },
};

// ─── Row ───────────────────────────────────────────────────────────────────
const MachineRow = ({ report, selected, onToggle, onUpdate, onData, ctx }) => {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(null);
  const [queued, setQueued] = useState([]);
  const [busy, setBusy] = useState(false);
  const [animating, setAnimating] = useState([]);
  const [error, setError] = useState("");

  const badge = BADGES[getProgressStatus(report)];
  const done = new Set();
  if (report.submitted) done.add("submit");
  if (report.sent) done.add("send");
  if (report.approved) done.add("approve");

  // Same lock rule as Real Estate: only "submit" is available.
  const isUnlocked = (id) => id === "submit";
  const toggleAction = (id) =>
    setQueued((prev) =>
      prev.includes(id) ? prev.slice(0, prev.indexOf(id)) : isUnlocked(id) ? [...prev, id] : prev,
    );

  const handleGo = async () => {
    if (!queued.length) return;
    setBusy(true);
    setError("");
    if (queued.includes("submit")) {
      setAnimating(["submitted"]);
      const r = await runStep1(report, ctx);
      if (r.ok) onUpdate(report.id, { submitted: true });
      else setError(r.error);
      setAnimating([]);
    }
    setQueued([]);
    setBusy(false);
  };

  const startEditing = () => {
    setForm({ ...report.data });
    setEditing(true);
  };
  const save = () => {
    onData(report.id, form);
    setEditing(false);
  };

  const d = report.data;

  return (
    <div
      className={`rounded-xl border bg-white transition-all duration-200 ${
        expanded
          ? "border-indigo-200 shadow-[0_4px_20px_rgba(99,102,241,0.08)]"
          : selected
            ? "border-indigo-300 bg-indigo-50/30"
            : "border-slate-200 hover:border-slate-300 hover:shadow-sm"
      }`}
    >
      <div className="px-4 pt-3 pb-2 cursor-pointer select-none" onClick={() => setExpanded((v) => !v)}>
        <div className="flex items-center gap-3">
          <div className="shrink-0 w-5 flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              checked={selected}
              onChange={() => onToggle(report.id)}
              className="h-3.5 w-3.5 rounded border-slate-300 accent-indigo-600 cursor-pointer"
            />
          </div>
          <div className="shrink-0 w-4 text-slate-300">
            {expanded ? <ChevronDown className="w-4 h-4 text-indigo-400" /> : <ChevronRight className="w-4 h-4" />}
          </div>
          <div className="shrink-0 w-24 flex items-center">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${badge.pill}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${badge.dot}`} />
              {badge.label}
            </span>
          </div>
          <div className="shrink-0 w-16">
            <p className="text-[13px] font-black text-slate-800 font-mono">#{report.assignmentNumber}</p>
          </div>
          <div className="shrink-0 w-28 hidden lg:flex justify-center">
            <TaqeemIdCell id={report.taqeemId} />
          </div>
          <div className="flex-1 flex items-center min-w-0" onClick={(e) => e.stopPropagation()}>
            <StepProgress
              submitted={report.submitted}
              sent={report.sent}
              approved={report.approved}
              animating={animating}
            />
          </div>
          <div className="shrink-0 w-48 flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-1 shrink-0">
              <ActionDropdown
                actions={ACTIONS}
                done={done}
                queued={queued}
                onToggle={toggleAction}
                isUnlocked={isUnlocked}
              />
              <button
                type="button"
                disabled={!queued.length || busy}
                onClick={handleGo}
                className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : "Go"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <p className="px-4 pb-2 text-[11px] font-semibold text-rose-600">{error}</p>
      )}

      {expanded && (
        <div className="border-t border-slate-100 bg-white p-5">
          <div className="flex items-center justify-end mb-3 gap-2">
            {editing ? (
              <>
                <button
                  onClick={() => setEditing(false)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={save}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
                >
                  Save
                </button>
              </>
            ) : (
              <button
                onClick={startEditing}
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
            {EDIT_FIELDS.map((f) => {
              if (!editing) {
                const v = d[f.key];
                const shown =
                  f.key === "finalAssetValue" && v ? `SAR ${Number(v).toLocaleString()}` : v;
                return <Field key={f.key} label={f.label} value={shown} />;
              }
              return (
                <div key={f.key}>
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-1">
                    {f.label}
                  </dt>
                  {f.type === "select" ? (
                    <select
                      value={form[f.key] ?? ""}
                      onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[12px]"
                    >
                      <option value="">—</option>
                      {f.options.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={f.type}
                      value={form[f.key] ?? ""}
                      onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[12px]"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Main Screen ───────────────────────────────────────────────────────────
export default function MachinesEquipmentsUpload({ onViewChange }) {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const { selectedCompany } = useValueNav();
  const { login, isGuest } = useSession();
  const { taqeemStatus, setTaqeemStatus } = useNavStatus();
  const [assetsMode, setAssetsMode] = useState("manual");
  const ctx = {
    assetsMode,
    selectedCompany, isGuest, login, onViewChange, setTaqeemStatus,
    isTaqeemLoggedIn: taqeemStatus?.state === "success",
  };

  const loadReports = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await window.electronAPI?.listEquipmentReports?.();
      if (res?.status !== "SUCCESS") throw new Error(res?.error || "Could not load equipment reports.");
      setReports(
        (res.records || []).map((r) => ({
          submitted: false, sent: false, approved: false, taqeemId: null, ...r,
        })),
      );
    } catch (e) {
      setLoadError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadReports();
  }, []);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState(new Set());

  const updateReport = (id, patch) =>
    setReports((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const updateData = (id, data) =>
    setReports((prev) => prev.map((r) => (r.id === id ? { ...r, data } : r)));

  const filtered = reports.filter((r) => {
    if (statusFilter && getProgressStatus(r) !== statusFilter) return false;
    const q = search.toLowerCase();
    if (!q) return true;
    const d = r.data;
    return (
      r.assignmentNumber.includes(q) ||
      [d.assetName, d.manufacturer, d.model, d.serialNo, d.location].some((v) =>
        (v ?? "").toLowerCase().includes(q),
      ) ||
      String(r.taqeemId ?? "").includes(q)
    );
  });

  const filteredIds = filtered.map((r) => r.id);
  const allSelected = filteredIds.length > 0 && filteredIds.every((id) => selectedIds.has(id));

  const toggleOne = (id) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const toggleAll = () =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) filteredIds.forEach((id) => next.delete(id));
      else filteredIds.forEach((id) => next.add(id));
      return next;
    });
  const clearSelection = () => setSelectedIds(new Set());

  // Bulk "Go": run Step 1 one report at a time (one shared Taqeem browser).
  const handleBulkAction = async (actionId, ids) => {
    if (actionId === "submit") {
      setActionError("");
      for (const id of ids) {
        const report = reports.find((r) => r.id === id);
        if (!report || report.submitted) continue;
        const r = await runStep1(report, ctx);
        if (r.ok) updateReport(id, { submitted: true });
        else {
          setActionError(`#${report.assignmentNumber}: ${r.error}`);
          break;
        }
      }
    }
    clearSelection();
  };

  const statusCounts = Object.keys(PROGRESS_STATUS_CONFIG).reduce((acc, k) => {
    acc[k] = reports.filter((r) => getProgressStatus(r) === k).length;
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600">
            <Cog className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-[18px] font-black text-slate-900 leading-tight tracking-tight">
              Machines &amp; Equipments Upload
            </h1>
            <p className="text-[11px] text-slate-400 font-medium">{reports.length} reports (demo data)</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {Object.entries(PROGRESS_STATUS_CONFIG).map(([key, cfg]) => {
            if (!statusCounts[key]) return null;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter((p) => (p === key ? "" : key))}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
                  statusFilter === key
                    ? cfg.pill + " shadow-sm"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
                {cfg.label}
                <span className="ml-0.5 font-mono text-[10px] opacity-70">{statusCounts[key]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search assignment #, asset, manufacturer, serial…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-[12px] text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-300"
          />
        </div>
        <select
          value={assetsMode}
          onChange={(e) => setAssetsMode(e.target.value)}
          title="How Step 2 (assets) is filled on Taqeem"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-200"
        >
          <option value="manual">Assets: manual (one asset)</option>
          <option value="excel">Assets: Excel (multiple assets)</option>
        </select>
        {(statusFilter || search) && (
          <button
            type="button"
            onClick={() => {
              setStatusFilter("");
              setSearch("");
            }}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-500 hover:text-slate-700 hover:border-slate-300 transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
            Clear
          </button>
        )}
      </div>

      {(loadError || actionError) && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] font-semibold text-rose-700">
          {loadError || actionError}
        </p>
      )}

      {selectedIds.size > 0 && (
        <BulkBar
          selected={selectedIds}
          total={filtered.length}
          onSelectAll={toggleAll}
          onClearAll={clearSelection}
          onAction={handleBulkAction}
        />
      )}

      {filtered.length > 0 && <TableHeader allSelected={allSelected} onToggleAll={toggleAll} />}

      <div className="space-y-2">
        {filtered.length ? (
          filtered.map((r) => (
            <MachineRow
              key={r.id}
              report={r}
              selected={selectedIds.has(r.id)}
              onToggle={toggleOne}
              onUpdate={updateReport}
              onData={updateData}
              ctx={ctx}
            />
          ))
        ) : loading ? (
          <div className="flex items-center justify-center py-20 text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            <Info className="w-8 h-8 mb-3" />
            <p className="text-sm font-semibold text-slate-500">No reports match your filters.</p>
            <button
              onClick={() => {
                setStatusFilter("");
                setSearch("");
              }}
              className="mt-3 text-[12px] font-semibold text-indigo-500 hover:text-indigo-700"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
