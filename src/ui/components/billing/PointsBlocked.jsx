import React from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, ExternalLink } from "lucide-react";

// Billing lives on Spark Vision. Packages and points are bought on its website, never here.

// Always English digits, also in the Arabic UI.
export const formatPoints = (value) => Number(value || 0).toLocaleString("en-US");

const BLOCK_REASONS = ["insufficient_points", "not_covered", "limit_reached", "member_cap_reached", "suspended"];

// Title, explanation and next step for a refusal: { reason, points, balance }.
export const blockedCopy = (t, blocked) => {
  const reason = BLOCK_REASONS.includes(blocked?.reason) ? blocked.reason : "insufficient_points";
  const values = { points: formatPoints(blocked?.points), balance: formatPoints(blocked?.balance) };
  const next =
    reason === "suspended" ? "suspended"
    : reason === "member_cap_reached" ? "member_cap_reached"
    : "buy";
  return {
    reason,
    title: t(`billing.blocked.title.${reason}`),
    text: t(`billing.blocked.text.${reason}`, values),
    next: t(`billing.blocked.next.${next}`),
    // A monthly member cap or a suspension isn't fixed by buying, so there's no button for them.
    canBuy: next === "buy",
  };
};

export const openBillingPage = () => window?.electronAPI?.openBillingPage?.();

// Shown when a submission would be refused for points or the company's package.
// `blocked`: { reason, points, balance } from the billing check, or from a refused hold.
export const PointsBlockedModal = ({ blocked, onClose }) => {
  const { t } = useTranslation();
  const copy = blockedCopy(t, blocked);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-80 rounded-2xl border border-amber-200 bg-white shadow-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 mb-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div>
            <p className="text-[13px] font-bold text-slate-800">{copy.title}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {copy.text} {copy.next}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {copy.canBuy && (
            <button
              onClick={openBillingPage}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-[12px] font-semibold text-white hover:bg-amber-600"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t("billing.openBilling")}
            </button>
          )}
          <button
            onClick={onClose}
            className={
              copy.canBuy
                ? "rounded-lg border border-slate-200 px-3 py-2 text-[12px] font-semibold text-slate-600 hover:bg-slate-50"
                : "w-full rounded-lg bg-amber-500 px-3 py-2 text-[12px] font-semibold text-white hover:bg-amber-600"
            }
          >
            {t("billing.close")}
          </button>
        </div>
      </div>
    </div>
  );
};
