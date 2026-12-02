"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { pdf } from "@react-pdf/renderer";
import {
  AlertTriangle,
  BarChart3,
  CalendarRange,
  CheckCircle2,
  Clock3,
  Download,
  FileText,
  Home,
  RefreshCw,
  ScanEye,
  Sparkles,
  Target,
  Users,
} from "lucide-react";
import { apiRequest, formatDate, formatDateTime, getApiUrl } from "@/lib/api";
import type {
  AggregateAnalysis,
  AggregateStoryBeat,
  AnalysisOverview,
  AnalysisRecommendation,
  AnalysisSection,
  AnalysisWorker,
  AnalysisWorkerShift,
  PeriodSections,
  ShiftAnalysis,
  User,
} from "@/types/workforce";
import { dateKeyFromParts, londonDateParts } from "@/components/shared";
import { formatMinutes } from "@/lib/charts";
import { workedCoverageLabel } from "@/lib/analysis";
import { BarChart, PieChart, ScoreDonut } from "@/components/charts/Charts";
import {
  AIAnalysisPDF,
  buildAnalysisPdfData,
  collectAnalysisCaptureIds,
} from "@/components/AIAnalysisPDF";
import {
  AggregateAnalysisPDF,
  buildAggregatePdfData,
  collectAggregateCaptureIds,
} from "@/components/AggregateAnalysisPDF";

const MAX_SHIFT_CAPTURES = 8;
const MAX_AGGREGATE_CAPTURES = 12;

const SECTION_ORDER: { key: keyof AnalysisSection; title: string }[] = [
  { key: "attendance", title: "Attendance & punctuality" },
  { key: "time", title: "Time & schedule adherence" },
  { key: "productivity", title: "Productivity & engagement" },
  { key: "screen", title: "What the screenshots show" },
  { key: "risk", title: "Risks & compliance" },
  { key: "coaching", title: "Coaching plan" },
  { key: "outlook", title: "Outlook" },
];

const PERIOD_SECTION_ORDER: { key: keyof PeriodSections; title: string }[] = [
  { key: "performance", title: "Performance across the period" },
  { key: "attendance", title: "Attendance, punctuality & time" },
  { key: "screenStory", title: "The working story: what the screenshots recorded" },
  { key: "patterns", title: "Working patterns & productivity signals" },
  { key: "risks", title: "Risks, inconsistencies & compliance" },
  { key: "recommendations", title: "Recommendations for the hiring manager" },
  { key: "outlook", title: "Outlook" },
];

async function fetchLogoDataUri(): Promise<string | undefined> {
  try {
    const response = await fetch("/avs-invoice-logo.jpg");
    if (!response.ok) return undefined;
    const blob = await response.blob();
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

async function fetchCaptureDataUri(token: string, captureId: string): Promise<string | undefined> {
  try {
    const response = await fetch(`${getApiUrl()}/api/monitoring/captures/${captureId}/file`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return undefined;
    const blob = await response.blob();
    return await pdfCompatibleDataUri(blob);
  } catch {
    return undefined;
  }
}

function readBlobAsDataUri(blob: Blob): Promise<string | undefined> {
  return new Promise<string | undefined>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : undefined);
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(blob);
  });
}

// Screenshots are stored as WebP to stay under 300KB. @react-pdf/renderer only
// decodes JPEG/PNG, so convert WebP through a canvas before embedding it in a
// report; previews keep using the WebP object/data URI directly.
async function pdfCompatibleDataUri(blob: Blob): Promise<string | undefined> {
  if (blob.type !== "image/webp") return readBlobAsDataUri(blob);

  try {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;

    const context = canvas.getContext("2d");
    if (!context) return readBlobAsDataUri(blob);

    context.drawImage(bitmap, 0, 0);
    bitmap.close?.();

    return canvas.toDataURL("image/jpeg", 0.92);
  } catch {
    return readBlobAsDataUri(blob);
  }
}

async function loadCaptureImages(
  token: string,
  ids: string[],
  cache: Record<string, string>
): Promise<Record<string, string>> {
  const images: Record<string, string> = {};
  for (const captureId of ids) {
    const uri = cache[captureId] || (await fetchCaptureDataUri(token, captureId));
    if (uri) images[captureId] = uri;
  }
  return images;
}

const londonParts = londonDateParts();
const TODAY_KEY = dateKeyFromParts(londonParts.year, londonParts.month, londonParts.day);
const MONTH_START_KEY = dateKeyFromParts(londonParts.year, londonParts.month, 1);

const clockFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const clockLabel = (iso?: string | null) => {
  if (!iso) return "--:--";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "--:--" : clockFormatter.format(date);
};

type AnalysisMode = "shift" | "aggregate";

const priorityClass = (priority: AnalysisRecommendation["priority"]) =>
  `ai-priority ai-priority-${priority}`;

function NarrativeText({ value, className }: { value?: string; className?: string }) {
  if (!value) return null;
  const paragraphs = value.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  return (
    <div className={className || "ai-report-prose"}>
      {(paragraphs.length ? paragraphs : [value]).map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
    </div>
  );
}

export default function AiAnalysisPage() {
  const [token, setToken] = useState<string | null>(null);
  const [role, setRole] = useState<"admin" | "supervisor" | null>(null);
  const [mode, setMode] = useState<AnalysisMode>("shift");

  const [overview, setOverview] = useState<AnalysisOverview | null>(null);
  const [workers, setWorkers] = useState<AnalysisWorker[]>([]);
  const [workerId, setWorkerId] = useState("");
  const [shifts, setShifts] = useState<AnalysisWorkerShift[]>([]);
  const [shiftId, setShiftId] = useState("");
  const [analysis, setAnalysis] = useState<ShiftAnalysis | null>(null);
  const [capturePreviews, setCapturePreviews] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const [aggStart, setAggStart] = useState(MONTH_START_KEY);
  const [aggEnd, setAggEnd] = useState(TODAY_KEY);
  const [aggWorkerId, setAggWorkerId] = useState("");
  const [aggregate, setAggregate] = useState<AggregateAnalysis | null>(null);
  const [aggLoading, setAggLoading] = useState(false);
  const [aggGenerating, setAggGenerating] = useState(false);
  const [aggDownloading, setAggDownloading] = useState(false);
  const [aggCapturePreviews, setAggCapturePreviews] = useState<Record<string, string>>({});

  const [hiringManagers, setHiringManagers] = useState<User[]>([]);
  const [hiringManagerId, setHiringManagerId] = useState("");
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedWorker = useMemo(
    () => workers.find((worker) => worker._id === workerId),
    [workers, workerId]
  );
  const aggSelectedWorker = useMemo(
    () => workers.find((worker) => worker._id === aggWorkerId),
    [workers, aggWorkerId]
  );
  const selectedHiringManager = hiringManagers.find(
    (manager) => manager._id === hiringManagerId
  );
  // Supervisors cannot list other managers, so their own account is the billing
  // party. This keeps the one-click "generate + download" flow working for
  // everyone instead of silently skipping the PDF.
  const reportRecipient = selectedHiringManager || currentUser;

  const loadOverview = useCallback(async (authToken: string) => {
    try {
      setOverview(await apiRequest<AnalysisOverview>("/api/analysis/overview", { token: authToken }));
    } catch {
      /* Header aggregates are non-critical. */
    }
  }, []);

  const loadWorkers = useCallback(async (authToken: string) => {
    const list = await apiRequest<AnalysisWorker[]>("/api/analysis/workers", { token: authToken });
    setWorkers(list);
    return list;
  }, []);

  const loadShifts = useCallback(async (authToken: string, targetWorkerId: string) => {
    const list = await apiRequest<AnalysisWorkerShift[]>(
      `/api/analysis/workers/${targetWorkerId}/shifts`,
      { token: authToken }
    );
    setShifts(list);
    return list;
  }, []);

  const loadAnalysis = useCallback(async (authToken: string, targetShiftId: string) => {
    setCapturePreviews({});
    try {
      const data = await apiRequest<ShiftAnalysis>(`/api/analysis/shift/${targetShiftId}`, {
        token: authToken,
      });
      setAnalysis(data);
      return data;
    } catch (err) {
      if (err instanceof Error && /not found|No analysis/i.test(err.message)) {
        setAnalysis(null);
        return null;
      }
      throw err;
    }
  }, []);

  const loadAggregate = useCallback(
    async (authToken: string, start: string, end: string, targetWorkerId = "") => {
      const data = await apiRequest<AggregateAnalysis>(
        `/api/analysis/aggregate?startDate=${start}&endDate=${end}${targetWorkerId ? `&userId=${targetWorkerId}` : ""}`,
        { token: authToken }
      );
      setAggregate(data);
      return data;
    },
    []
  );

  useEffect(() => {
    const savedToken = window.localStorage.getItem("workforce_token");
    if (!savedToken) {
      setError("Sign in as an admin or hiring manager to view AI analyses.");
      setLoading(false);
      return;
    }

    void (async () => {
      try {
        const currentUser = await apiRequest<User>("/api/auth/me", { token: savedToken });
        if (currentUser.role !== "admin" && currentUser.role !== "supervisor") {
          throw new Error("AI analyses are only available to admins and hiring managers.");
        }
        setToken(savedToken);
        setRole(currentUser.role);
        setCurrentUser(currentUser);
        const [workerList, allUsers] = await Promise.all([
          loadWorkers(savedToken),
          // /api/auth/users is admin-only. Hiring managers can still use the
          // analysis views, but the billing-manager selector is admin-only.
          currentUser.role === "admin"
            ? apiRequest<User[]>("/api/auth/users", { token: savedToken })
            : Promise.resolve<User[]>([]),
        ]);
        setHiringManagers(
          allUsers
            .filter((user) => user.role === "supervisor" && user.accountStatus !== "pending")
            .sort((left, right) => left.name.localeCompare(right.name))
        );
        await loadOverview(savedToken);
        if (workerList.length) {
          setWorkerId(workerList[0]._id);
          const shiftList = await loadShifts(savedToken, workerList[0]._id);
          if (shiftList.length) {
            setShiftId(shiftList[0].shiftId);
            await loadAnalysis(savedToken, shiftList[0].shiftId);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load AI analyses.");
      } finally {
        setLoading(false);
      }
    })();
  }, [loadAnalysis, loadOverview, loadShifts, loadWorkers]);

  // Screenshot thumbnails for the on-screen evidence strip.
  useEffect(() => {
    const ids = analysis ? collectAnalysisCaptureIds(analysis, MAX_SHIFT_CAPTURES) : [];
    if (!token || !ids.length) return;

    let cancelled = false;
    void (async () => {
      const images = await loadCaptureImages(token, ids, capturePreviews);
      if (cancelled) return;
      setCapturePreviews(images);
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, token]);

  // Period screenshot thumbnails.
  useEffect(() => {
    const ids = aggregate ? collectAggregateCaptureIds(aggregate, MAX_AGGREGATE_CAPTURES) : [];
    if (!token || !ids.length) return;

    let cancelled = false;
    void (async () => {
      const images = await loadCaptureImages(token, ids, {});
      if (cancelled) return;
      setAggCapturePreviews(images);
    })();

    return () => {
      cancelled = true;
    };
  }, [aggregate, token]);

  async function selectWorker(nextWorkerId: string) {
    if (!token) return;
    setWorkerId(nextWorkerId);
    setShiftId("");
    setShifts([]);
    setAnalysis(null);
    setError("");
    setLoading(true);
    try {
      const list = await loadShifts(token, nextWorkerId);
      if (list.length) {
        setShiftId(list[0].shiftId);
        await loadAnalysis(token, list[0].shiftId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load shifts for this worker.");
    } finally {
      setLoading(false);
    }
  }

  async function selectShift(nextShiftId: string) {
    if (!token) return;
    setShiftId(nextShiftId);
    setError("");
    setLoading(true);
    try {
      await loadAnalysis(token, nextShiftId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the analysis for this shift.");
    } finally {
      setLoading(false);
    }
  }

  function switchMode(nextMode: AnalysisMode) {
    setMode(nextMode);
    if (nextMode === "aggregate" && token && !aggregate && !aggLoading) {
      void (async () => {
        setAggLoading(true);
        setError("");
        try {
          await loadAggregate(token, aggStart, aggEnd, aggWorkerId);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not load the aggregate analysis.");
        } finally {
          setAggLoading(false);
        }
      })();
    }
  }

  async function applyAggregatePeriod(targetWorkerId = aggWorkerId) {
    if (!token) return;
    setAggLoading(true);
    setError("");
    setNotice("");
    try {
      await loadAggregate(token, aggStart, aggEnd, targetWorkerId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the aggregate analysis.");
    } finally {
      setAggLoading(false);
    }
  }

  async function refreshAll() {
    if (!token) return;
    setLoading(mode === "shift");
    setAggLoading(mode === "aggregate");
    setError("");
    try {
      await Promise.all([loadOverview(token), loadWorkers(token)]);
      if (mode === "shift" && workerId) {
        const list = await loadShifts(token, workerId);
        if (shiftId && list.some((shift) => shift.shiftId === shiftId)) {
          await loadAnalysis(token, shiftId);
        } else if (list.length) {
          setShiftId(list[0].shiftId);
          await loadAnalysis(token, list[0].shiftId);
        } else {
          setShiftId("");
          setAnalysis(null);
        }
      }
      if (mode === "aggregate") {
        await loadAggregate(token, aggStart, aggEnd, aggWorkerId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refresh AI analyses.");
    } finally {
      setLoading(false);
      setAggLoading(false);
    }
  }

  async function generateAnalysis() {
    if (!token || !shiftId) return;
    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const data = await apiRequest<ShiftAnalysis>(`/api/analysis/shift/${shiftId}/generate`, {
        method: "POST",
        token,
        body: { force: true },
      });
      setAnalysis(data);
      await Promise.all([loadOverview(token), loadShifts(token, workerId)]);
      setNotice("Full report generated. Download it below to share the branded PDF.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate the AI analysis.");
    } finally {
      setGenerating(false);
    }
  }

  async function generatePeriodSummary() {
    if (!token) return;
    setAggGenerating(true);
    setError("");
    setNotice("");
    try {
      await apiRequest<AggregateAnalysis["narrative"]>("/api/analysis/aggregate/narrative", {
        method: "POST",
        token,
        body: { startDate: aggStart, endDate: aggEnd, userId: aggWorkerId || undefined, force: true },
      });
      const fresh = await loadAggregate(token, aggStart, aggEnd, aggWorkerId);
      await loadOverview(token);
      setNotice("Period report generated. Preparing the PDF download…");
      // The button is the whole workflow: generate the long-form report and hand
      // the hiring manager the finished PDF in one click.
      await downloadAggregatePdf(fresh);
      setNotice("Period report generated and PDF downloaded.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate the period summary.");
    } finally {
      setAggGenerating(false);
    }
  }

  async function downloadPdf() {
    if (!analysis || !reportRecipient || !token) return;
    setDownloading(true);
    setError("");
    try {
      const logoSrc = await fetchLogoDataUri();
      const ids = collectAnalysisCaptureIds(analysis, MAX_SHIFT_CAPTURES);
      const captureImages = await loadCaptureImages(token, ids, capturePreviews);

      const data = buildAnalysisPdfData({
        analysis,
        worker: selectedWorker
          ? { name: selectedWorker.name, email: selectedWorker.email }
          : { name: "Unknown worker", email: "" },
        hiringManager: reportRecipient,
        logoSrc,
        captureImages,
      });
      const blob = await pdf(<AIAnalysisPDF data={data} />).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `ai-shift-analysis-${analysis.workDate}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build the PDF report.");
    } finally {
      setDownloading(false);
    }
  }

  async function downloadAggregatePdf(source?: AggregateAnalysis) {
    const report = source || aggregate;
    if (!report || !reportRecipient || !token) return;
    setAggDownloading(true);
    setError("");
    try {
      const logoSrc = await fetchLogoDataUri();
      const ids = collectAggregateCaptureIds(report, MAX_AGGREGATE_CAPTURES);
      const captureImages = await loadCaptureImages(token, ids, aggCapturePreviews);
      const data = buildAggregatePdfData({
        aggregate: report,
        worker: aggSelectedWorker ? { name: aggSelectedWorker.name, email: aggSelectedWorker.email } : null,
        hiringManager: reportRecipient,
        logoSrc,
        captureImages,
      });
      const blob = await pdf(<AggregateAnalysisPDF data={data} />).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const workerSlug = aggSelectedWorker ? `-${aggSelectedWorker.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : "";
      link.download = `ai-period-analysis${workerSlug}-${report.startDate}-to-${report.endDate}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build the PDF report.");
    } finally {
      setAggDownloading(false);
    }
  }

  const shiftDownloadReady = Boolean(analysis);
  const aggregateDownloadReady = Boolean(aggregate?.rows.length);
  const downloadDisabled =
    mode === "shift"
      ? !shiftDownloadReady || !reportRecipient || downloading || generating
      : !aggregateDownloadReady || !reportRecipient || aggDownloading || aggGenerating;
  const downloadHint =
    mode === "shift"
      ? shiftDownloadReady
        ? reportRecipient
          ? "Download this analysis as a branded PDF report"
          : "Sign in to download the report"
        : "Select a worker and a concluded shift with a saved analysis"
      : aggregateDownloadReady
        ? reportRecipient
          ? "Download the period analysis as a branded PDF report"
          : "Sign in to download the report"
        : "No analysed shifts in the selected period yet";
  const busy = downloading || aggDownloading;

  const aggregateChartSeries =
    aggregate?.rows.map((row) => ({
      label: row.name.split(" ")[0],
      value: row.averageScore,
    })) || [];

  const periodSections = aggregate?.narrative?.narrative.sections || {};
  const periodWorkerNotes = aggregate?.narrative?.narrative.workerNotes || [];
  const storyBeats: AggregateStoryBeat[] = aggregate?.story || [];
  const aggCaptures = aggregate?.captures || [];

  return (
    <main className="app-shell standalone-page ai-analysis-page">
      <section className="panel">
        <div className="panel-header">
          <div className="panel-title">
            <img alt="" className="panel-title-logo" src="/shiftsync-icon.png" />
            <div>
              <h1>AI Analysis &amp; Summary</h1>
              <p className="panel-subtitle">
                Long-form performance reports for concluded shifts and pay periods
              </p>
            </div>
          </div>
          <div className="review-actions">
            <Link className="button secondary" href="/"><Home size={17} />Dashboard</Link>
            <button className="button secondary" type="button" disabled={(mode === "shift" && loading) || (mode === "aggregate" && aggLoading) || !token} onClick={() => void refreshAll()}>
              <RefreshCw size={17} />Refresh
            </button>
            <button
              className="button"
              type="button"
              disabled={downloadDisabled}
              onClick={() => void (mode === "shift" ? downloadPdf() : downloadAggregatePdf())}
              title={downloadHint}
            >
              <Download size={17} />{busy ? "Preparing PDF…" : "Download PDF"}
            </button>
          </div>
        </div>

        <div className="mode-toggle" role="tablist" aria-label="Analysis mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "shift"}
            className={mode === "shift" ? "active" : ""}
            onClick={() => switchMode("shift")}
          >
            <Sparkles size={15} />Shift analysis
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "aggregate"}
            className={mode === "aggregate" ? "active" : ""}
            onClick={() => switchMode("aggregate")}
          >
            <CalendarRange size={15} />Aggregate report
          </button>
        </div>

        {mode === "shift" ? (
          <div className="form-grid execution-report-filters">
            <div className="field">
              <label htmlFor="analysis-worker">Team member</label>
              <select
                id="analysis-worker"
                value={workerId}
                onChange={(event) => void selectWorker(event.target.value)}
                disabled={loading || !workers.length}
              >
                {!workers.length && <option value="">No workers with concluded shifts</option>}
                {workers.map((worker) => (
                  <option key={worker._id} value={worker._id}>{worker.name} ({worker.email})</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="analysis-shift">Concluded shift</label>
              <select
                id="analysis-shift"
                value={shiftId}
                onChange={(event) => void selectShift(event.target.value)}
                disabled={loading || !shifts.length}
              >
                {!shifts.length && <option value="">No concluded shifts recorded</option>}
                {shifts.map((shift) => (
                  <option key={shift.shiftId} value={shift.shiftId}>
                    {formatDate(shift.workDate)} — {shift.kpiScore}% · {shift.analysis ? shift.analysis.source === "ai" ? "AI report saved" : "summary saved" : "no report yet"}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="analysis-hiring-manager">Report billed to</label>
              <select
                id="analysis-hiring-manager"
                value={hiringManagerId}
                onChange={(event) => setHiringManagerId(event.target.value)}
                disabled={!hiringManagers.length}
              >
                <option value="">Select hiring manager</option>
                {hiringManagers.map((manager) => (
                  <option key={manager._id} value={manager._id}>{manager.name} ({manager.email})</option>
                ))}
              </select>
            </div>
            <button
              className="button secondary"
              type="button"
              disabled={!shiftId || generating}
              onClick={() => void generateAnalysis()}
            >
              <Sparkles size={17} />{generating ? "Analysing shift…" : analysis ? "Regenerate analysis" : "Generate analysis"}
            </button>
          </div>
        ) : (
          <div className="form-grid execution-report-filters">
            <div className="field">
              <label htmlFor="aggregate-worker">Team member</label>
              <select
                id="aggregate-worker"
                value={aggWorkerId}
                onChange={(event) => {
                  setAggWorkerId(event.target.value);
                  void applyAggregatePeriod(event.target.value);
                }}
                disabled={aggLoading || !workers.length}
              >
                <option value="">All team members</option>
                {workers.map((worker) => (
                  <option key={worker._id} value={worker._id}>{worker.name} ({worker.email})</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="aggregate-start">From date</label>
              <input
                id="aggregate-start"
                type="date"
                value={aggStart}
                max={aggEnd}
                onChange={(event) => setAggStart(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="aggregate-end">To date</label>
              <input
                id="aggregate-end"
                type="date"
                value={aggEnd}
                min={aggStart}
                onChange={(event) => setAggEnd(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="aggregate-hiring-manager">Report billed to</label>
              <select
                id="aggregate-hiring-manager"
                value={hiringManagerId}
                onChange={(event) => setHiringManagerId(event.target.value)}
                disabled={!hiringManagers.length}
              >
                <option value="">Select hiring manager</option>
                {hiringManagers.map((manager) => (
                  <option key={manager._id} value={manager._id}>{manager.name} ({manager.email})</option>
                ))}
              </select>
            </div>
            <button className="button secondary" type="button" disabled={aggLoading} onClick={() => void applyAggregatePeriod()}>
              <CalendarRange size={17} />Apply period
            </button>
            <button
              className="button"
              type="button"
              disabled={aggGenerating || aggLoading || !aggregate?.rows.length}
              title={aggregate?.rows.length ? "Generate the long-form report and download the PDF" : "No analysed shifts in this period yet"}
              onClick={() => void generatePeriodSummary()}
            >
              <Sparkles size={17} />{aggGenerating ? "Writing period report…" : "Generate period summary"}
            </button>
          </div>
        )}
        {mode === "aggregate" && (
          <p className="ai-action-hint">
            Generating a period summary writes the full report and downloads the branded PDF in the same click —
            one section per worker, with the screenshots that support it.
          </p>
        )}
      </section>

      {error && <section className="panel"><p className="muted">{error}</p></section>}
      {notice && <section className="panel ai-notice"><p className="muted">{notice}</p></section>}

      {overview && (
        <section className="metrics admin-metrics report-metrics">
          <div className="metric"><span>Reports saved</span><strong>{overview.totalAnalyses}</strong></div>
          <div className="metric"><span>Average score</span><strong>{overview.averageScore}%</strong></div>
          <div className="metric"><span>AI-written</span><strong>{overview.aiAnalyses}</strong></div>
          <div className="metric"><span>Last 7 days</span><strong>{overview.recentAnalyses}</strong></div>
        </section>
      )}

      {mode === "shift" && (
        <>
          {!loading && !workers.length && (
            <section className="panel">
              <p className="muted">No concluded shifts are available yet. Analyses are generated automatically when a shift ends.</p>
            </section>
          )}

          {!loading && workers.length > 0 && !shifts.length && (
            <section className="panel">
              <p className="muted">No concluded shifts for this worker yet.</p>
            </section>
          )}

          {analysis && (
            <>
              <section className="metrics admin-metrics report-metrics">
                <div className="metric"><span>Overall performance</span><strong>{analysis.overallScore}%</strong></div>
                <div className="metric"><span>Adherence</span><strong>{analysis.adherenceScore}%</strong></div>
                <div className="metric">
                  <span>Worked</span>
                  <strong>
                    {formatMinutes(analysis.metrics.workedMinutes)}
                    {analysis.metrics.scheduledMinutes ? ` / ${formatMinutes(analysis.metrics.scheduledMinutes)}` : ""}
                  </strong>
                </div>
                <div className="metric"><span>Punctuality</span><strong>{analysis.metrics.punctualityScore}%</strong></div>
                <div className="metric"><span>Active engagement</span><strong>{analysis.metrics.monitoring.activeSamplePercent}%</strong></div>
                <div className="metric"><span>Screenshots</span><strong>{analysis.metrics.monitoring.captureCount}</strong></div>
              </section>

              <div className="dashboard-grid ai-analysis-grid">
                <section className="panel ai-score-panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <FileText size={20} />
                      <div>
                        <h2>Performance score</h2>
                        <p className="panel-subtitle">Weighted KPI score for this shift</p>
                      </div>
                    </div>
                  </div>
                  <ScoreDonut score={analysis.overallScore} />
                </section>

                <section className="panel ai-narrative-panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <Sparkles size={20} />
                      <div>
                        <h2>AI narrative summary</h2>
                        <p className="panel-subtitle">{analysis.narrative.headline || "Shift analysis"}</p>
                      </div>
                    </div>
                  </div>
                  <div className="stack">
                    <NarrativeText value={analysis.narrative.executiveSummary || analysis.narrative.workerSummary} />
                    {analysis.narrative.verdict && (
                      <div className="ai-verdict">
                        <h3 className="ai-narrative-heading">Analyst verdict</h3>
                        <p>{analysis.narrative.verdict}</p>
                      </div>
                    )}
                    {analysis.narrative.highlights.length > 0 && (
                      <ul className="ai-finding-list">
                        {analysis.narrative.highlights.map((highlight) => (
                          <li key={highlight}><CheckCircle2 size={16} />{highlight}</li>
                        ))}
                      </ul>
                    )}
                    {analysis.narrative.concerns.length > 0 && (
                      <ul className="ai-finding-list concerns">
                        {analysis.narrative.concerns.map((concern) => (
                          <li key={concern}><AlertTriangle size={16} />{concern}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>
              </div>

              {analysis.timeline?.length ? (
                <section className="panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <Clock3 size={20} />
                      <div>
                        <h2>Shift timeline</h2>
                        <p className="panel-subtitle">How the shift unfolded, from the start of the shift onwards</p>
                      </div>
                    </div>
                  </div>
                  <ol className="ai-timeline">
                    {analysis.timeline.map((entry, index) => (
                      <li key={`${entry.time}-${index}`}>
                        <span className="ai-timeline-time">{entry.time}</span>
                        <div>
                          <strong>{entry.title}</strong>
                          <p>{entry.detail}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}

              {(analysis.narrative.sections && Object.values(analysis.narrative.sections).some(Boolean)) ? (
                <section className="panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <FileText size={20} />
                      <div>
                        <h2>Detailed analysis</h2>
                        <p className="panel-subtitle">The full written report, section by section</p>
                      </div>
                    </div>
                  </div>
                  <div className="ai-report-sections">
                    {SECTION_ORDER.map((section) => {
                      const body = analysis.narrative.sections?.[section.key];
                      if (!body) return null;
                      return (
                        <article key={section.key} className="ai-report-section">
                          <h3>{section.title}</h3>
                          <NarrativeText value={body} />
                        </article>
                      );
                    })}
                  </div>
                </section>
              ) : (
                <section className="panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <FileText size={20} />
                      <div>
                        <h2>Work done</h2>
                        <p className="panel-subtitle">Summary of the recorded activity</p>
                      </div>
                    </div>
                  </div>
                  <NarrativeText value={analysis.narrative.workSummary} />
                </section>
              )}

              {analysis.derived && (
                <section className="panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <Target size={20} />
                      <div>
                        <h2>Measured behaviour</h2>
                        <p className="panel-subtitle">Deterministic figures behind the narrative</p>
                      </div>
                    </div>
                  </div>
                  <div className="ai-measure-grid">
                    {[
                      ["Time utilisation", `${analysis.derived.timeUtilisationPercent}%`],
                      ["Break share", `${analysis.derived.breakSharePercent}%`],
                      ["Overtime", formatMinutes(analysis.metrics.overtimeMinutes)],
                      ["Active vs worked", `${analysis.derived.activeToWorkedPercent}%`],
                      ["Tracked minutes", `${analysis.derived.trackedMinutes}`],
                      ["Active minutes", `${analysis.derived.activeMinutes}`],
                      ["Peak hour", analysis.derived.peakHour || "—"],
                      ["Longest gap", analysis.derived.longestGapMinutes ? formatMinutes(analysis.derived.longestGapMinutes) : "None"],
                      ["Screen windows", `${analysis.derived.screenBlocks}`],
                      ["Focused windows", `${analysis.derived.focusedBlocks}`],
                    ].map(([label, value]) => (
                      <div key={label} className="ai-measure"><span>{label}</span><strong>{value}</strong></div>
                    ))}
                  </div>
                  {analysis.derived.topApps.length > 0 && (
                    <p className="ai-chip-row">
                      {analysis.derived.topApps.map((app) => (
                        <span key={app} className="ai-chip">{app}</span>
                      ))}
                    </p>
                  )}
                </section>
              )}

              <div className="dashboard-grid ai-analysis-grid">
                <section className="panel">
                  <BarChart
                    title={analysis.charts.bar.title || "Activity volume"}
                    unit={analysis.charts.bar.unit}
                    series={analysis.charts.bar.series}
                  />
                </section>
                <section className="panel">
                  <PieChart
                    title={analysis.charts.pie.title || "Shift volume mix"}
                    unit={analysis.charts.pie.unit}
                    segments={analysis.charts.pie.segments}
                  />
                </section>
              </div>

              {analysis.recommendations?.length ? (
                <section className="panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <CheckCircle2 size={20} />
                      <div>
                        <h2>Recommended actions</h2>
                        <p className="panel-subtitle">What the hiring manager should do next</p>
                      </div>
                    </div>
                  </div>
                  <div className="ai-recommendations">
                    {analysis.recommendations.map((recommendation, index) => (
                      <article key={`${recommendation.title}-${index}`} className="ai-recommendation">
                        <header>
                          <strong>{recommendation.title}</strong>
                          <span className={priorityClass(recommendation.priority)}>{recommendation.priority}</span>
                        </header>
                        <p>{recommendation.detail}</p>
                      </article>
                    ))}
                  </div>
                </section>
              ) : null}

              {(analysis.screenActivity?.blocks.length || analysis.metrics.captures.length) ? (
                <section className="panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <ScanEye size={20} />
                      <div>
                        <h2>Screenshot evidence</h2>
                        <p className="panel-subtitle">
                          {analysis.screenActivity?.blocks.length
                            ? `${analysis.screenActivity.blocks.length} narrated window(s) from ${analysis.metrics.monitoring.captureCount} periodic captures`
                            : `Latest ${Math.min(MAX_SHIFT_CAPTURES, analysis.metrics.captures.length)} of ${analysis.metrics.monitoring.captureCount} periodic captures`}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="ai-story-list">
                    {(analysis.screenActivity?.blocks || []).slice(0, 6).map((block) => (
                      <article key={`${block.index}-${block.startedAt}`} className="ai-story-beat">
                        <header>
                          <span className="ai-story-time">{clockLabel(block.startedAt)}–{clockLabel(block.endedAt)}</span>
                          <span className="ai-story-activity">{block.activity}</span>
                        </header>
                        <p>{block.summary}</p>
                        {block.apps.length > 0 && (
                          <p className="ai-chip-row">{block.apps.map((app) => <span key={app} className="ai-chip">{app}</span>)}</p>
                        )}
                      </article>
                    ))}
                  </div>
                  <div className="ai-capture-strip">
                    {Object.entries(capturePreviews).slice(0, MAX_SHIFT_CAPTURES).map(([captureId, uri]) => {
                      const block = analysis.screenActivity?.blocks.find((item) => item.captureId === captureId);
                      const capture = analysis.metrics.captures.find((item) => item.captureId === captureId);
                      return (
                        <figure key={captureId} className="ai-capture-card">
                          <img alt="Captured screenshot" src={uri} />
                          <figcaption>{formatDateTime(block?.startedAt || capture?.capturedAt)}</figcaption>
                        </figure>
                      );
                    })}
                    {!Object.keys(capturePreviews).length && analysis.metrics.captures.slice(-4).map((capture) => (
                      <figure key={capture.captureId} className="ai-capture-card">
                        <div className="ai-capture-placeholder">Loading…</div>
                        <figcaption>{formatDateTime(capture.capturedAt)}</figcaption>
                      </figure>
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          )}

          {workerId && shiftId && !analysis && !loading && (
            <section className="panel">
              <p className="muted">
                No analysis has been generated for this concluded shift yet. Use “Generate analysis” to create one now — new shifts are analysed automatically when they end.
              </p>
            </section>
          )}
        </>
      )}

      {mode === "aggregate" && (
        <>
          {aggregate && aggregate.rows.length > 0 && (
            <>
              <section className="metrics admin-metrics report-metrics">
                <div className="metric"><span>Workers</span><strong>{aggregate.totals.workers}</strong></div>
                <div className="metric"><span>Shifts analysed</span><strong>{aggregate.totals.analyses}</strong></div>
                <div className="metric"><span>Average score</span><strong>{aggregate.totals.averageScore}%</strong></div>
                <div className="metric"><span>Avg adherence</span><strong>{aggregate.totals.averageAdherence}%</strong></div>
                <div className="metric">
                  <span>Time on schedule</span>
                  <strong>{workedCoverageLabel(aggregate.totals.workedMinutes, aggregate.totals.scheduledMinutes)}</strong>
                </div>
                <div className="metric"><span>Absent shifts</span><strong>{aggregate.totals.absentCount}</strong></div>
              </section>

              <div className="dashboard-grid ai-analysis-grid">
                <section className="panel ai-score-panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <FileText size={20} />
                      <div>
                        <h2>Period performance</h2>
                        <p className="panel-subtitle">Average weighted score across the period</p>
                      </div>
                    </div>
                  </div>
                  <ScoreDonut score={aggregate.totals.averageScore} />
                </section>

                <section className="panel ai-narrative-panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <Sparkles size={20} />
                      <div>
                        <h2>AI period summary</h2>
                        <p className="panel-subtitle">
                          {aggregate.narrative?.narrative.headline ||
                            (aggSelectedWorker
                              ? `Activities by ${aggSelectedWorker.name} · ${formatDate(aggregate.startDate)} — ${formatDate(aggregate.endDate)}`
                              : `${formatDate(aggregate.startDate)} — ${formatDate(aggregate.endDate)}`)}
                        </p>
                      </div>
                    </div>
                  </div>
                  {aggregate.narrative ? (
                    <div className="stack">
                      <NarrativeText
                        value={
                          aggregate.narrative.narrative.executiveSummary ||
                          aggregate.narrative.narrative.summary
                        }
                      />
                      {aggregate.narrative.narrative.verdict && (
                        <div className="ai-verdict">
                          <h3 className="ai-narrative-heading">Analyst verdict</h3>
                          <p>{aggregate.narrative.narrative.verdict}</p>
                        </div>
                      )}
                      {aggregate.narrative.narrative.highlights.length > 0 && (
                        <ul className="ai-finding-list">
                          {aggregate.narrative.narrative.highlights.map((highlight) => (
                            <li key={highlight}><CheckCircle2 size={16} />{highlight}</li>
                          ))}
                        </ul>
                      )}
                      {aggregate.narrative.narrative.concerns.length > 0 && (
                        <ul className="ai-finding-list concerns">
                          {aggregate.narrative.narrative.concerns.map((concern) => (
                            <li key={concern}><AlertTriangle size={16} />{concern}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : (
                    <p className="muted">
                      No narrative yet for this period. Press “Generate period summary” to write the long-form report and
                      download the PDF in one step — it is saved and reused until you regenerate it.
                    </p>
                  )}
                </section>
              </div>

              <div className="dashboard-grid ai-analysis-grid">
                <section className="panel">
                  <BarChart
                    title="Average performance score per worker"
                    unit="%"
                    series={aggregateChartSeries}
                  />
                </section>
                <section className="panel">
                  <BarChart
                    title="Average score by week"
                    unit="%"
                    series={(aggregate.period?.weeklyTrend || []).map((week) => ({ label: week.label.slice(5), value: week.averageScore }))}
                  />
                </section>
              </div>

              {aggregate.period && (
              <section className="panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <BarChart3 size={20} />
                    <div>
                      <h2>Period at a glance</h2>
                      <p className="panel-subtitle">Attendance, time and screen coverage across the period</p>
                    </div>
                  </div>
                </div>
                <div className="ai-measure-grid">
                  {[
                    ["Calendar days", `${aggregate.period.dayCount}`],
                    ["Days recorded", `${aggregate.period.recordedDays}`],
                    ["Utilisation", `${aggregate.period.utilisationPercent}%`],
                    ["Presence", `${aggregate.period.presencePercent}%`],
                    ["On time", `${aggregate.period.attendance.onTime}`],
                    ["Late", `${aggregate.period.attendance.late}`],
                    ["Very late", `${aggregate.period.attendance.veryLate}`],
                    ["Absent", `${aggregate.period.attendance.absent}`],
                    ["Overtime shifts", `${aggregate.period.attendance.overtime}`],
                    ["Screenshots stored", `${aggregate.period.screen.screenshots}`],
                    ["Narrated shifts", `${aggregate.period.screen.narratedShifts}`],
                    ["Screen windows", `${aggregate.period.screen.blocks}`],
                  ].map(([label, value]) => (
                    <div key={label} className="ai-measure"><span>{label}</span><strong>{value}</strong></div>
                  ))}
                </div>
                {aggregate.period.topApps.length > 0 && (
                  <p className="ai-chip-row">
                    {aggregate.period.topApps.map((app) => (
                      <span key={app.name} className="ai-chip">{app.name} · {app.count}</span>
                    ))}
                  </p>
                )}
              </section>
              )}

              {(aggregate.narrative?.narrative.sections && Object.values(aggregate.narrative.narrative.sections).some(Boolean)) ? (
                <section className="panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <FileText size={20} />
                      <div>
                        <h2>Detailed period report</h2>
                        <p className="panel-subtitle">The full written report, section by section</p>
                      </div>
                    </div>
                  </div>
                  <div className="ai-report-sections">
                    {PERIOD_SECTION_ORDER.map((section) => {
                      const body = periodSections[section.key];
                      if (!body) return null;
                      return (
                        <article key={section.key} className="ai-report-section">
                          <h3>{section.title}</h3>
                          <NarrativeText value={body} />
                        </article>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {periodWorkerNotes.length > 0 && (
                <section className="panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <Users size={20} />
                      <div>
                        <h2>Individual worker profiles</h2>
                        <p className="panel-subtitle">A written profile and next step for every worker in the period</p>
                      </div>
                    </div>
                  </div>
                  <div className="ai-worker-profiles">
                    {periodWorkerNotes.map((note) => (
                      <article key={note.name} className="ai-worker-profile">
                        <header>
                          <strong>{note.name}</strong>
                        </header>
                        <NarrativeText value={note.summary} />
                        {note.strengths.length > 0 && (
                          <ul className="ai-finding-list">
                            {note.strengths.map((item) => <li key={item}><CheckCircle2 size={15} />{item}</li>)}
                          </ul>
                        )}
                        {note.watchouts.length > 0 && (
                          <ul className="ai-finding-list concerns">
                            {note.watchouts.map((item) => <li key={item}><AlertTriangle size={15} />{item}</li>)}
                          </ul>
                        )}
                        <p className="ai-worker-next"><strong>Next step:</strong> {note.recommendation}</p>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {storyBeats.length > 0 && (
                <section className="panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <Clock3 size={20} />
                      <div>
                        <h2>The working story</h2>
                        <p className="panel-subtitle">
                          {storyBeats.length} chronological windows narrated from the stored screenshots
                        </p>
                      </div>
                    </div>
                  </div>
                  <ol className="ai-timeline">
                    {storyBeats.map((beat, index) => (
                      <li key={`${beat.shiftId}-${beat.at}-${index}`}>
                        <span className="ai-timeline-time">{beat.date.slice(5)} · {beat.label || beat.at.slice(11, 16)}</span>
                        <div>
                          <strong>{beat.worker} · {beat.activity}</strong>
                          <p>{beat.summary}</p>
                          {beat.apps.length > 0 && (
                            <p className="ai-chip-row">{beat.apps.slice(0, 4).map((app) => <span key={app} className="ai-chip">{app}</span>)}</p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {aggCaptures.length > 0 && (
                <section className="panel">
                  <div className="panel-header">
                    <div className="panel-title">
                      <ScanEye size={20} />
                      <div>
                        <h2>Screenshot evidence</h2>
                        <p className="panel-subtitle">
                          {aggCaptures.length} captures across the period (included in the PDF)
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="ai-capture-strip">
                    {aggCaptures.map((capture) => (
                      <figure key={capture.captureId} className="ai-capture-card">
                        {aggCapturePreviews[capture.captureId]
                          ? <img alt={`${capture.worker} screenshot`} src={aggCapturePreviews[capture.captureId]} />
                          : <div className="ai-capture-placeholder">Loading…</div>}
                        <figcaption>{capture.worker} · {formatDateTime(capture.capturedAt)}</figcaption>
                      </figure>
                    ))}
                  </div>
                </section>
              )}

              <section className="panel">
                <div className="panel-header">
                    <div className="panel-title">
                      <Users size={20} />
                      <div>
                        <h2>Worker breakdown</h2>
                        <p className="panel-subtitle">
                          {aggSelectedWorker
                            ? `${aggSelectedWorker.name}'s analysed shifts · ${formatDate(aggregate.startDate)} — ${formatDate(aggregate.endDate)}`
                            : `Concluded shifts analysed per worker · ${formatDate(aggregate.startDate)} — ${formatDate(aggregate.endDate)}`}
                        </p>
                      </div>
                    </div>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr><th>Worker</th><th>Shifts</th><th>Absent</th><th>Avg score</th><th>Adherence</th><th>Screen windows</th></tr>
                    </thead>
                    <tbody>
                      {aggregate.rows.map((row) => (
                        <tr key={row.userId}>
                          <td><strong>{row.name}</strong><span>{row.email}</span></td>
                          <td>{row.shiftCount}</td>
                          <td>{row.absentCount}</td>
                          <td>{row.averageScore}%</td>
                          <td>{row.averageAdherence}%</td>
                          <td>{row.screenBlocks}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {aggregate && !aggregate.rows.length && (
            <section className="panel">
              <p className="muted">
                No analyzed concluded shifts fall within {formatDate(aggregate.startDate)} — {formatDate(aggregate.endDate)}. Widen the period or generate shift analyses first.
              </p>
            </section>
          )}

          {!aggregate && !aggLoading && !error && (
            <section className="panel">
              <p className="muted">Pick a period and press “Apply period” to roll up every analyzed concluded shift per worker.</p>
            </section>
          )}

          {aggLoading && (
            <section className="panel"><p className="muted">Loading aggregate analysis…</p></section>
          )}
        </>
      )}
    </main>
  );
}
