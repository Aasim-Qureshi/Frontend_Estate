import React, { useState } from "react";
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

// ─── Dummy data (UI only) ──────────────────────────────────────────────────
const DUMMY_REPORTS = [
  {
    id: "me-1001",
    assignmentNumber: "1001",
    taqeemId: null,
    submitted: false,
    sent: false,
    approved: false,
    data: {
      assetName: "Hydraulic Excavator",
      manufacturer: "Caterpillar",
      model: "320 GC",
      serialNo: "CAT0320GCXYZ12345",
      yearOfManufacture: "2019",
      condition: "جيدة",
      quantity: "1",
      location: "Riyadh",
      valuationDate: "2026-12-01",
      finalAssetValue: "450000",
    },
  },
];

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

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── Row ───────────────────────────────────────────────────────────────────
const MachineRow = ({ report, selected, onToggle, onUpdate, onData }) => {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(null);
  const [queued, setQueued] = useState([]);
  const [busy, setBusy] = useState(false);
  const [animating, setAnimating] = useState([]);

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
    if (queued.includes("submit")) {
      setAnimating(["submitted"]);
      await wait(1500);
      onUpdate(report.id, { submitted: true, taqeemId: "3f9c1a2e-7b4d-4c1e-9a8f-1d2e3f4a5b6c" });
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
export default function MachinesEquipmentsUpload() {
  const [reports, setReports] = useState(DUMMY_REPORTS);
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

  // Bulk "Go": dummy — marks selected rows as submitted.
  const handleBulkAction = async (actionId, ids) => {
    if (actionId === "submit") {
      ids.forEach((id) =>
        updateReport(id, { submitted: true, taqeemId: "3f9c1a2e-7b4d-4c1e-9a8f-1d2e3f4a5b6c" }),
      );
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
            />
          ))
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
