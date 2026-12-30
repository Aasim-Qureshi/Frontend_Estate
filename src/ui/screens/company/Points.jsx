import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Coins, ExternalLink, RefreshCw } from "lucide-react";
import { blockedCopy, formatPoints, openBillingPage } from "../../components/billing/PointsBlocked";

// The company's Spark Vision points, read only. Packages and points are bought on the
// Spark Vision website; this screen shows the balance and opens that page.

// Which status line fits the check answer from the main process (billingHandlers.check).
const statusOf = (answer) => {
  if (!answer) return "unchecked";
  if (answer.billed === false) return "guest";
  if (answer.unchecked) return "unchecked";
  if (answer.charging === false) return "off";
  if (answer.allowed === false) return "blocked";
  if (["no_package", "exempt", "super_admin"].includes(answer.reason)) return answer.reason;
  if (answer.reason === "free_action" || answer.reason === "not_priced") return "free";
  return "ok";
};

const Points = () => {
  const { t } = useTranslation();
  const [answer, setAnswer] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setAnswer(await window?.electronAPI?.checkBilling?.("re-submit", 1));
    } catch (err) {
      console.warn("[Points] check failed:", err);
      setAnswer(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    // Points bought on the website show up as soon as the user comes back to the app.
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  const status = statusOf(answer);
  const showNumbers = !loading && !["guest", "unchecked", "off"].includes(status);
  const blocked = status === "blocked" ? blockedCopy(t, answer) : null;

  return (
    <div className="mx-auto max-w-2xl p-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800">{t("billing.points.title")}</h1>
          <p className="mt-1 text-[13px] text-slate-500">{t("billing.points.subtitle")}</p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          {t("billing.points.refresh")}
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        {loading ? (
          <p className="text-[13px] text-slate-500">{t("billing.points.loading")}</p>
        ) : (
          <>
            {showNumbers && (
              <div className="mb-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 p-4">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-500">
                    <Coins className="h-3.5 w-3.5" />
                    {t("billing.points.balance")}
                  </div>
                  <p className="mt-1 text-2xl font-bold text-slate-800">
                    {formatPoints(answer.balance)}{" "}
                    <span className="text-[12px] font-medium text-slate-500">{t("billing.points.pointsUnit")}</span>
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4">
                  <div className="text-[12px] font-semibold text-slate-500">{t("billing.points.perSubmission")}</div>
                  <p className="mt-1 text-2xl font-bold text-slate-800">
                    {formatPoints(answer.points)}{" "}
                    <span className="text-[12px] font-medium text-slate-500">{t("billing.points.pointsUnit")}</span>
                  </p>
                </div>
              </div>
            )}

            <p
              className={`text-[13px] font-medium ${
                status === "blocked" || status === "no_package" || status === "unchecked"
                  ? "text-amber-700"
                  : "text-slate-700"
              }`}
            >
              {t(`billing.points.status.${status}`)}
            </p>
            {blocked && (
              <p className="mt-2 text-[12px] text-slate-500">
                <span className="font-semibold text-slate-700">{blocked.title}.</span> {blocked.text} {blocked.next}
              </p>
            )}
          </>
        )}

        {status !== "guest" && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="mb-3 text-[12px] text-slate-500">{t("billing.points.buyNote")}</p>
            <button
              onClick={openBillingPage}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-[12px] font-semibold text-white hover:bg-amber-600"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t("billing.openBilling")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Points;
