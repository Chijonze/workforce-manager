"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  BarChart3,
  Check,
  CheckCircle2,
  Download,
  Monitor,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import type { AdminOverview, User } from "@/types/workforce";
import { formatDate } from "@/lib/api";
import { escapeExcelCell, formatRole, toDateKey } from "../shared";

export function AdminOverviewPanel({
  canDownload = false,
  loading,
  overview,
  selectedDate,
  onSelectDate,
  onRunMaintenance,
}: {
  canDownload?: boolean;
  loading: boolean;
  overview: AdminOverview;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onRunMaintenance?: () => void;
}) {
  const [view, setView] = useState<"summary" | "history">("summary");
  const [selectedUserId, setSelectedUserId] = useState("");
  const selectedUser = overview.users.find((item) => item.user._id === selectedUserId) || overview.users[0];

  useEffect(() => {
    if (!overview.users.some((item) => item.user._id === selectedUserId)) {
      setSelectedUserId(overview.users[0]?.user._id || "");
    }
  }, [overview.users, selectedUserId]);

  function downloadOverviewExcel() {
    const rows = overview.users.map((item) => {
      const adherence =
        item.performance.adherenceScore ??
        item.performance.breakdown.activityAdherenceScore ??
        item.performance.breakdown.breakScore;

      return `
        <tr>
          <td>${escapeExcelCell(item.user.name)}</td>
          <td>${escapeExcelCell(item.user.email)}</td>
          <td>${escapeExcelCell(formatRole(item.user.role))}</td>
          <td>${escapeExcelCell(item.performance.status)}</td>
          <td>${escapeExcelCell(item.performance.overallScore)}%</td>
          <td>${escapeExcelCell(adherence)}%</td>
          <td>${escapeExcelCell(item.performance.workedMinutes)}m</td>
          <td>${escapeExcelCell(item.performance.lateMinutes)}m</td>
          <td>${escapeExcelCell(item.performance.overtimeMinutes)}m</td>
        </tr>`;
    });
    const html = `
      <html>
        <head><meta charset="utf-8" /></head>
        <body>
          <table>
            <thead>
              <tr>
                <th>User</th><th>Email</th><th>Role</th><th>Status</th><th>Overall</th>
                <th>Adherence</th><th>Worked</th><th>Late</th><th>Overtime</th>
              </tr>
            </thead>
            <tbody>${rows.join("")}</tbody>
          </table>
        </body>
      </html>`;
    const blob = new Blob([html], { type: "application/vnd.ms-excel" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `admin-execution-overview-${String(overview.date).slice(0, 10)}.xls`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <section className="panel admin-overview">
      <div className="panel-header">
        <div className="panel-title">
          <ShieldCheck size={20} />
          <div>
            <h2>Execution Overview</h2>
            <p className="panel-subtitle">
              Workforce analytics for {formatDate(overview.date)}
            </p>
          </div>
        </div>
        <div className="review-actions">
          {canDownload && (
            <button className="button secondary" type="button" onClick={downloadOverviewExcel}>
              <Download size={17} />
              Download Excel
            </button>
          )}
          {canDownload && (
            <Link className="button secondary" href="/execution-report">
              <BarChart3 size={17} />
              Detailed reports
            </Link>
          )}
          {onRunMaintenance && (
            <button className="button secondary" disabled={loading} type="button" onClick={onRunMaintenance}>
              <RefreshCw size={17} />
              Run maintenance
            </button>
          )}
        </div>
      </div>

      <div className="overview-tabs" role="tablist" aria-label="Execution overview views">
        <button className={`button ${view === "summary" ? "" : "secondary"}`} type="button" onClick={() => setView("summary")}>Summary</button>
        <button className={`button ${view === "history" ? "" : "secondary"}`} type="button" onClick={() => setView("history")}>Activity history</button>
      </div>

      {view === "history" ? (
        <div className="overview-history">
          <div className="overview-filters">
            <label>Activity date
              <input type="date" value={selectedDate} max={toDateKey(new Date())} onChange={(event) => onSelectDate(event.target.value)} />
            </label>
            <label>Team member
              <select value={selectedUser?.user._id || ""} onChange={(event) => setSelectedUserId(event.target.value)}>
                {overview.users.map((item) => <option key={item.user._id} value={item.user._id}>{item.user.name} ({item.user.email})</option>)}
              </select>
            </label>
          </div>
          {selectedUser ? (
            <div className="metrics admin-metrics history-metrics">
              <div className="metric"><span>Status</span><strong>{selectedUser.performance.status}</strong></div>
              <div className="metric"><span>Adherence</span><strong>{selectedUser.performance.adherenceScore ?? selectedUser.performance.breakdown.activityAdherenceScore ?? 0}%</strong></div>
              <div className="metric"><span>Work done</span><strong>{selectedUser.performance.workedMinutes}m</strong></div>
              <div className="metric"><span>Scheduled</span><strong>{selectedUser.performance.scheduledMinutes}m</strong></div>
              <div className="metric"><span>Overall</span><strong>{selectedUser.performance.overallScore}%</strong></div>
              <div className="metric"><span>Breaks</span><strong>{selectedUser.performance.breakMinutes}m</strong></div>
              <div className="metric"><span>Late</span><strong>{selectedUser.performance.lateMinutes}m</strong></div>
              <div className="metric"><span>Overtime</span><strong>{selectedUser.performance.overtimeMinutes}m</strong></div>
            </div>
          ) : <p className="empty-state">No team members are available for this view.</p>}
        </div>
      ) : <>

      <div className="metrics admin-metrics">
        <div className="metric">
          <span>Attendance rate</span>
          <strong>{overview.totals.attendanceRate}%</strong>
        </div>
        <div className="metric">
          <span>Avg performance</span>
          <strong>{overview.totals.averagePerformance}%</strong>
        </div>
        <div className="metric">
          <span>Avg adherence</span>
          <strong>{overview.totals.averageAdherence}%</strong>
        </div>
        <div className="metric">
          <span>Active shifts</span>
          <strong>{overview.totals.active}</strong>
        </div>
        <div className="metric">
          <span>Scheduled</span>
          <strong>{overview.totals.scheduled}</strong>
        </div>
        <div className="metric">
          <span>Present</span>
          <strong>{overview.totals.present}</strong>
        </div>
        <div className="metric">
          <span>Absent</span>
          <strong>{overview.totals.absent}</strong>
        </div>
        <div className="metric">
          <span>Late</span>
          <strong>{overview.totals.late}</strong>
        </div>
        <div className="metric">
          <span>Overtime</span>
          <strong>{overview.totals.overtime}</strong>
        </div>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th>Status</th>
              <th>Overall</th>
              <th>Adherence</th>
              <th>Worked</th>
              <th>Late</th>
              <th>Overtime</th>
            </tr>
          </thead>
          <tbody>
            {overview.users.map((item) => (
              <tr key={item.user._id}>
                <td>
                  <strong>{item.user.name}</strong>
                  <span>{item.user.email}</span>
                </td>
                <td>{formatRole(item.user.role)}</td>
                <td>{item.performance.status}</td>
                <td>{item.performance.overallScore}%</td>
                <td>
                  {item.performance.adherenceScore ??
                    item.performance.breakdown.activityAdherenceScore ??
                    item.performance.breakdown.breakScore}
                  %
                </td>
                <td>{item.performance.workedMinutes}m</td>
                <td>{item.performance.lateMinutes}m</td>
                <td>{item.performance.overtimeMinutes}m</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>}
    </section>
  );
}

export function HiringManagerAgentAllocationPanel({
  loading,
  onAssignAgents,
  users,
}: {
  loading: boolean;
  users: User[];
  onAssignAgents: (user: User, agentIds: string[]) => void;
}) {
  const managers = useMemo(() => users.filter((member) => member.role === "supervisor"), [users]);
  const agents = useMemo(() => users.filter((member) => member.role === "agent"), [users]);
  const [managerId, setManagerId] = useState("");
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([]);
  const manager = managers.find((item) => item._id === managerId) || null;
  const assignedKey = (manager?.assignedAgentIds || []).map(String).join("|");

  useEffect(() => {
    setManagerId((current) =>
      managers.some((item) => item._id === current) ? current : managers[0]?._id || ""
    );
  }, [managers]);

  useEffect(() => {
    setSelectedAgentIds((manager?.assignedAgentIds || []).map(String));
  }, [manager?._id, assignedKey]);

  function toggleAgent(agentId: string, checked: boolean) {
    setSelectedAgentIds((current) =>
      checked ? [...new Set([...current, agentId])] : current.filter((id) => id !== agentId)
    );
  }

  return (
    <section className="panel manager-allocation-panel">
      <div className="panel-header">
        <div className="panel-title">
          <UserRound size={20} />
          <div>
            <h2>Hiring Manager Agent Allocation</h2>
            <p className="panel-subtitle">Assigned agents appear in hiring manager chat, overview, and monitoring</p>
          </div>
        </div>
        <button
          className="button"
          disabled={loading || !manager}
          type="button"
          onClick={() => manager && onAssignAgents(manager, selectedAgentIds)}
        >
          <CheckCircle2 size={17} />
          Save allocation
        </button>
      </div>

      <div className="manager-allocation-grid">
        <div className="field">
          <label htmlFor="allocation-manager">Hiring manager</label>
          <select
            id="allocation-manager"
            disabled={loading || !managers.length}
            value={managerId}
            onChange={(event) => setManagerId(event.target.value)}
          >
            {managers.length ? (
              managers.map((item) => (
                <option key={item._id} value={item._id}>
                  {item.name} ({item.email})
                </option>
              ))
            ) : (
              <option value="">No hiring managers</option>
            )}
          </select>
          <span className="muted">
            {manager ? `${selectedAgentIds.length} of ${agents.length} agents assigned` : "Select a hiring manager"}
          </span>
        </div>

        <div className="agent-allocation-list">
          {agents.length ? (
            agents.map((agent) => (
              <label className="agent-check" key={agent._id}>
                <input
                  type="checkbox"
                  checked={selectedAgentIds.includes(agent._id)}
                  disabled={loading || !manager}
                  onChange={(event) => toggleAgent(agent._id, event.target.checked)}
                />
                <span>
                  <strong>{agent.name}</strong>
                  <small>{agent.email}</small>
                </span>
              </label>
            ))
          ) : (
            <p className="muted">No agents available to assign.</p>
          )}
        </div>
      </div>
    </section>
  );
}

export function UserAccountsPanel({
  currentUserId,
  loading,
  onApproveUser,
  onDeleteUser,
  onUpdateAgentMonitorId,
  users,
}: {
  currentUserId: string;
  loading: boolean;
  onApproveUser: (user: User) => void;
  users: User[];
  onDeleteUser: (user: User) => void;
  onUpdateAgentMonitorId: (user: User, monitorId: string) => void;
}) {
  const agentMonitorKey = users
    .filter((member) => member.role === "agent")
    .map((member) => `${member._id}:${member.monitorId || ""}`)
    .join("|");
  const [monitorIds, setMonitorIds] = useState<Record<string, string>>({});

  useEffect(() => {
    setMonitorIds(
      Object.fromEntries(
        users
          .filter((member) => member.role === "agent")
          .map((member) => [member._id, member.monitorId || ""])
      )
    );
  }, [agentMonitorKey]);

  return (
    <section className="panel user-accounts-panel">
      <div className="panel-header">
        <div className="panel-title">
          <UserRound size={20} />
          <div>
            <h2>User Accounts</h2>
            <p className="panel-subtitle">Manage registered dashboard access</p>
          </div>
        </div>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th>MFA</th>
              <th>Screen Monitor ID</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {users.map((member) => {
              const isCurrentUser = member._id === currentUserId;
              const canDelete = !isCurrentUser && member.role !== "admin";
              const accountStatus = member.accountStatus || "approved";
              const canApprove = member.role === "supervisor" && accountStatus === "pending";

              return (
                <tr key={member._id}>
                  <td>
                    <strong>{member.name}</strong>
                    {isCurrentUser && <span>Signed-in account</span>}
                  </td>
                  <td>{member.email}</td>
                  <td>{formatRole(member.role)}</td>
                  <td>
                    <span className={`pill ${accountStatus === "pending" ? "warn" : ""}`}>
                      {accountStatus}
                    </span>
                  </td>
                  <td>{member.mfaEnabled ? "Enabled" : "Not enabled"}</td>
                  <td>
                    {member.role === "agent" ? (
                      <div className="account-monitor-id-field">
                        <input
                          aria-label={`Screen monitor ID for ${member.name}`}
                          placeholder="agent-id"
                          value={monitorIds[member._id] || ""}
                          onChange={(event) =>
                            setMonitorIds((current) => ({
                              ...current,
                              [member._id]: event.target.value,
                            }))
                          }
                        />
                        <button
                          aria-label={`Save screen monitor ID for ${member.name}`}
                          className="icon-button secondary"
                          disabled={loading || (monitorIds[member._id] || "") === (member.monitorId || "")}
                          title="Save monitor ID"
                          type="button"
                          onClick={() => onUpdateAgentMonitorId(member, monitorIds[member._id] || "")}
                        >
                          <CheckCircle2 size={16} />
                        </button>
                      </div>
                    ) : (
                      <span className="muted">-</span>
                    )}
                  </td>
                  <td>
                    <div className="review-actions account-actions">
                      {canApprove && (
                        <button
                          className="button secondary"
                          disabled={loading}
                          type="button"
                          onClick={() => onApproveUser(member)}
                        >
                          <BadgeCheck size={16} />
                          Approve
                        </button>
                      )}
                      <button
                        className="button danger account-delete-button"
                        disabled={loading || !canDelete}
                        type="button"
                        onClick={() => onDeleteUser(member)}
                      >
                        <Trash2 size={16} />
                        {member.role === "admin" ? "Protected" : "Delete"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function initialsForName(name: string) {
  const initials = String(name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");

  return initials || "?";
}

// Identity of the stored grant, used to reset the draft after a save or when
// the admin switches to another worker.
function grantKeyOf(user: User | null) {
  if (!user) return "";
  const ids = (user.monitorableAgentIds || []).map(String).sort();

  return `${user._id}:${user.screenMonitorAccess ? 1 : 0}:${ids.join(",")}`;
}

export function ScreenMonitorAccessPanel({
  loading,
  onSaveAccess,
  users,
}: {
  loading: boolean;
  users: User[];
  onSaveAccess: (watcher: User, access: boolean, agentIds: string[]) => Promise<void> | void;
}) {
  const agents = useMemo(() => users.filter((member) => member.role === "agent"), [users]);
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState<{ access: boolean; agentIds: string[] }>({
    access: false,
    agentIds: [],
  });
  const [watcherQuery, setWatcherQuery] = useState("");
  const [workerQuery, setWorkerQuery] = useState("");
  const [saving, setSaving] = useState(false);

  const selected = agents.find((member) => member._id === selectedId) || null;
  const storedKey = grantKeyOf(selected);
  const storedAccess = Boolean(selected?.screenMonitorAccess);
  const storedIdsKey = (selected?.monitorableAgentIds || []).map(String).sort().join(",");

  useEffect(() => {
    setSelectedId((current) =>
      agents.some((member) => member._id === current) ? current : agents[0]?._id || ""
    );
  }, [agents]);

  useEffect(() => {
    setDraft({
      access: storedAccess,
      agentIds: (selected?.monitorableAgentIds || []).map(String),
    });
    setWorkerQuery("");
    // The grant key already encodes the identity, permission, and worker set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedKey]);

  const busy = loading || saving;
  const watcherTerm = watcherQuery.trim().toLowerCase();
  const workerTerm = workerQuery.trim().toLowerCase();

  const visibleWatchers = watcherTerm
    ? agents.filter((member) =>
        `${member.name} ${member.email}`.toLowerCase().includes(watcherTerm)
      )
    : agents;

  // A worker cannot be told to watch their own screen.
  const assignableWorkers = useMemo(
    () => agents.filter((member) => member._id !== selected?._id),
    [agents, selected?._id]
  );

  const visibleWorkers = workerTerm
    ? assignableWorkers.filter((member) =>
        `${member.name} ${member.email}`.toLowerCase().includes(workerTerm)
      )
    : assignableWorkers;

  const draftKey = [...draft.agentIds].sort().join(",");
  const dirty = Boolean(selected) && (draft.access !== storedAccess || draftKey !== storedIdsKey);
  const grantedCount = agents.filter((member) => member.screenMonitorAccess).length;

  function toggleWorker(workerId: string) {
    setDraft((current) => ({
      ...current,
      agentIds: current.agentIds.includes(workerId)
        ? current.agentIds.filter((id) => id !== workerId)
        : [...current.agentIds, workerId],
    }));
  }

  function selectAllVisibleWorkers() {
    setDraft((current) => ({
      ...current,
      agentIds: [...new Set([...current.agentIds, ...visibleWorkers.map((member) => member._id)])],
    }));
  }

  function clearSelectedWorkers() {
    setDraft((current) => ({ ...current, agentIds: [] }));
  }

  function discardChanges() {
    setDraft({ access: storedAccess, agentIds: (selected?.monitorableAgentIds || []).map(String) });
  }

  async function saveAccess() {
    if (!selected || !dirty || busy) return;

    setSaving(true);
    try {
      await onSaveAccess(selected, draft.access, draft.agentIds);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel monitor-access-panel">
      <div className="panel-header">
        <div className="panel-title">
          <Monitor size={20} />
          <div>
            <h2>Screen Monitoring Access</h2>
            <p className="panel-subtitle">
              Let a worker watch the screens of the workers you pick for them.
            </p>
          </div>
        </div>
        <div className="monitor-access-header-actions">
          <span className={`monitor-access-badge ${grantedCount ? "is-active" : ""}`}>
            <ShieldCheck size={14} />
            {grantedCount} of {agents.length} granted
          </span>
        </div>
      </div>

      {!agents.length ? (
        <div className="access-empty">
          <UserRound size={20} />
          <strong>No worker accounts yet</strong>
          <span>Worker accounts appear here once they register.</span>
        </div>
      ) : (
        <div className="monitor-access-layout">
          <div className="access-column watcher-column">
            <div className="access-column-head">
              <div>
                <h3>Workers</h3>
                <span className="access-column-hint">Pick who may watch screens</span>
              </div>
              <span className="access-count">{visibleWatchers.length}</span>
            </div>

            <label className="access-search">
              <Search aria-hidden="true" size={15} />
              <input
                aria-label="Search worker accounts"
                disabled={busy}
                placeholder="Search workers"
                type="search"
                value={watcherQuery}
                onChange={(event) => setWatcherQuery(event.target.value)}
              />
            </label>

            <ul className="watcher-list">
              {visibleWatchers.map((member) => {
                const isSelected = member._id === selectedId;
                const watchedCount = member.monitorableAgentIds?.length || 0;

                return (
                  <li key={member._id}>
                    <button
                      aria-pressed={isSelected}
                      className={`watcher-row ${isSelected ? "is-selected" : ""}`}
                      disabled={busy}
                      type="button"
                      onClick={() => setSelectedId(member._id)}
                    >
                      <span aria-hidden="true" className="watcher-avatar">
                        {initialsForName(member.name)}
                      </span>
                      <span className="watcher-copy">
                        <strong>{member.name}</strong>
                        <small>{member.email}</small>
                      </span>
                      <span
                        className={`watcher-state ${member.screenMonitorAccess ? "is-on" : ""}`}
                      >
                        {member.screenMonitorAccess
                          ? `${watchedCount} worker${watchedCount === 1 ? "" : "s"}`
                          : "No access"}
                      </span>
                    </button>
                  </li>
                );
              })}
              {!visibleWatchers.length && (
                <li className="access-empty compact">
                  <span>No worker matches “{watcherQuery.trim()}”.</span>
                </li>
              )}
            </ul>
          </div>

          <div className="access-column scope-column">
            {selected ? (
              <>
                <div className="scope-head">
                  <div className="scope-identity">
                    <span aria-hidden="true" className="watcher-avatar large">
                      {initialsForName(selected.name)}
                    </span>
                    <div>
                      <h3>{selected.name}</h3>
                      <span className="muted">{selected.email}</span>
                    </div>
                  </div>

                  <label className="access-switch">
                    <input
                      checked={draft.access}
                      disabled={busy}
                      type="checkbox"
                      onChange={(event) =>
                        setDraft((current) => ({ ...current, access: event.target.checked }))
                      }
                    />
                    <span aria-hidden="true" className="access-switch-track">
                      <span className="access-switch-thumb" />
                    </span>
                    <span className="access-switch-label">
                      {draft.access ? "Monitoring on" : "No access"}
                    </span>
                  </label>
                </div>

                <div className={`scope-body ${draft.access ? "" : "is-muted"}`}>
                  <div className="scope-toolbar">
                    <label className="access-search">
                      <Search aria-hidden="true" size={15} />
                      <input
                        aria-label="Search assignable workers"
                        disabled={busy || !draft.access}
                        placeholder="Search workers to assign"
                        type="search"
                        value={workerQuery}
                        onChange={(event) => setWorkerQuery(event.target.value)}
                      />
                    </label>
                    <div className="scope-bulk-actions">
                      <button
                        className="button secondary compact"
                        disabled={busy || !draft.access || !visibleWorkers.length}
                        type="button"
                        onClick={selectAllVisibleWorkers}
                      >
                        Select all
                      </button>
                      <button
                        className="button secondary compact"
                        disabled={busy || !draft.agentIds.length}
                        type="button"
                        onClick={clearSelectedWorkers}
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  {visibleWorkers.length ? (
                    <div aria-label="Workers this account may monitor" className="worker-grid" role="group">
                      {visibleWorkers.map((worker) => {
                        const checked = draft.agentIds.includes(worker._id);

                        return (
                          <button
                            aria-checked={checked}
                            className={`worker-card ${checked ? "is-checked" : ""}`}
                            disabled={busy || !draft.access}
                            key={worker._id}
                            role="checkbox"
                            type="button"
                            onClick={() => toggleWorker(worker._id)}
                          >
                            <span aria-hidden="true" className="worker-avatar">
                              {initialsForName(worker.name)}
                            </span>
                            <span className="worker-copy">
                              <strong>{worker.name}</strong>
                              <small>{worker.email}</small>
                            </span>
                            <span aria-hidden="true" className="worker-check">
                              {checked ? <Check size={14} /> : null}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="access-empty compact">
                      <span>
                        {assignableWorkers.length
                          ? `No worker matches “${workerQuery.trim()}”.`
                          : "There is no other worker account to assign yet."}
                      </span>
                    </p>
                  )}

                  {draft.access && !draft.agentIds.length && (
                    <p className="scope-hint">
                      <Monitor size={14} />
                      No workers selected yet — this worker would open an empty monitor.
                    </p>
                  )}
                </div>

                <div className="access-footer">
                  <span className="access-summary">
                    {draft.access
                      ? `${draft.agentIds.length} of ${assignableWorkers.length} workers selected`
                      : "Live screen monitor stays hidden for this worker"}
                    {dirty && <em className="access-dirty">Unsaved changes</em>}
                  </span>
                  <div className="review-actions">
                    <button
                      className="button secondary"
                      disabled={!dirty || busy}
                      type="button"
                      onClick={discardChanges}
                    >
                      <X size={16} />
                      Discard
                    </button>
                    <button
                      className="button"
                      disabled={!dirty || busy}
                      type="button"
                      onClick={() => void saveAccess()}
                    >
                      <Check size={16} />
                      {saving ? "Saving…" : "Save access"}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="access-empty">
                <Monitor size={20} />
                <strong>Select a worker</strong>
                <span>Choose a worker on the left to grant or change screen monitoring access.</span>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}