// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import clsx from "clsx";
import * as jotai from "jotai";
import * as React from "react";
import { formatBytes, formatDuration, formatEventSummary } from "./networkaudit-format";
import type { NetworkAuditViewModel } from "./networkaudit-model";
import type { NetworkAuditEventLike, NetworkAuditRecentResponseLike, NetworkAuditTab } from "./networkaudit-types";
import "./networkaudit.scss";

const TypeOptions = ["", "https", "sse", "websocket", "vdom-request", "shell", "file-read", "mcp", "tool"];

export type NetworkAuditPanelProps = {
    activeTab: NetworkAuditTab;
    autoScroll: boolean;
    error: string | null;
    events: NetworkAuditEventLike[];
    loading: boolean;
    query: string;
    recording: boolean;
    response: NetworkAuditRecentResponseLike;
    scopeFilter: string;
    selectedEvent: NetworkAuditEventLike | null;
    typeFilter: string;
    onActiveTabChange: (tab: NetworkAuditTab) => void;
    onAutoScrollChange: (enabled: boolean) => void;
    onClear: () => void;
    onCopyRawJson: () => void;
    onCopySummary: () => void;
    onOpenRelated: () => void;
    onQueryChange: (query: string) => void;
    onScopeFilterChange: (scope: string) => void;
    onSelectEvent: (id: string) => void;
    onSendToChat: () => void;
    onStart: () => void;
    onPause: () => void;
    onTypeFilterChange: (type: string) => void;
};

export const NetworkAuditView: React.FC<ViewComponentProps<NetworkAuditViewModel>> = React.memo(
    function NetworkAuditView({ model }) {
        const activeTab = jotai.useAtomValue(model.activeTabAtom);
        const autoScroll = jotai.useAtomValue(model.autoScrollAtom);
        const error = jotai.useAtomValue(model.errorAtom);
        const events = jotai.useAtomValue(model.filteredEventsAtom);
        const loading = jotai.useAtomValue(model.loadingAtom);
        const query = jotai.useAtomValue(model.queryAtom);
        const recording = jotai.useAtomValue(model.recordingAtom);
        const response = jotai.useAtomValue(model.responseAtom);
        const scopeFilter = jotai.useAtomValue(model.scopeFilterAtom);
        const selectedEvent = jotai.useAtomValue(model.selectedEventAtom);
        const typeFilter = jotai.useAtomValue(model.typeFilterAtom);

        React.useEffect(() => {
            model.startPolling();
            return () => model.stopPolling();
        }, [model]);

        const copyText = React.useCallback((text: string) => {
            if (!text) return;
            if (typeof navigator !== "undefined" && navigator.clipboard?.writeText != null) {
                void navigator.clipboard.writeText(text);
            }
        }, []);

        return (
            <NetworkAuditPanel
                activeTab={activeTab}
                autoScroll={autoScroll}
                error={error}
                events={events}
                loading={loading}
                query={query}
                recording={recording}
                response={response}
                scopeFilter={scopeFilter}
                selectedEvent={selectedEvent}
                typeFilter={typeFilter}
                onActiveTabChange={(tab) => model.setActiveTab(tab)}
                onAutoScrollChange={(enabled) => model.setAutoScroll(enabled)}
                onClear={() => {
                    if (typeof window !== "undefined" && !window.confirm("Clear the in-memory Network Audit ring?")) {
                        return;
                    }
                    void model.clear();
                }}
                onCopyRawJson={() => copyText(model.copyRawJsonText())}
                onCopySummary={() => copyText(model.copySummaryText())}
                onOpenRelated={() => model.openRelated()}
                onQueryChange={(value) => model.setQuery(value)}
                onScopeFilterChange={(value) => model.setScopeFilter(value)}
                onSelectEvent={(id) => model.selectEvent(id)}
                onSendToChat={() => model.sendSelectionToChat()}
                onStart={() => void model.start()}
                onPause={() => void model.pause()}
                onTypeFilterChange={(value) => model.setTypeFilter(value)}
            />
        );
    }
);
NetworkAuditView.displayName = "NetworkAuditView";

export function NetworkAuditPanel(props: NetworkAuditPanelProps) {
    return (
        <div className="networkaudit">
            <NetworkAuditToolbar {...props} />
            <NetworkAuditScopeNotice scopeFilter={props.scopeFilter} />
            <NetworkAuditTabs
                activeTab={props.activeTab}
                localCount={props.response.summary.local}
                networkCount={props.response.summary.network}
                onActiveTabChange={props.onActiveTabChange}
            />
            {props.error != null && <NetworkAuditErrorState message={props.error} />}
            <div className="networkaudit-main">
                <NetworkAuditEventTable
                    activeTab={props.activeTab}
                    events={props.events}
                    loading={props.loading}
                    onSelectEvent={props.onSelectEvent}
                    onSendToChat={props.onSendToChat}
                    selectedEventId={props.selectedEvent?.id ?? null}
                />
                <NetworkAuditDetail
                    event={props.selectedEvent}
                    onCopyRawJson={props.onCopyRawJson}
                    onCopySummary={props.onCopySummary}
                    onOpenRelated={props.onOpenRelated}
                    onSendToChat={props.onSendToChat}
                />
            </div>
        </div>
    );
}

export function NetworkAuditToolbar(props: NetworkAuditPanelProps) {
    const statusLabel = props.recording ? "Recording" : "Paused";
    return (
        <div className="networkaudit-toolbar">
            <div className={clsx("networkaudit-status", props.recording ? "is-recording" : "is-paused")}>
                <span className="networkaudit-status-dot" />
                {statusLabel}
            </div>
            <button className="networkaudit-toolbutton" type="button" title="Start capture" onClick={props.onStart}>
                <i className="fa-sharp fa-solid fa-play" />
                <span>Start</span>
            </button>
            <button className="networkaudit-toolbutton" type="button" title="Pause capture" onClick={props.onPause}>
                <i className="fa-sharp fa-solid fa-pause" />
                <span>Pause</span>
            </button>
            <button
                className="networkaudit-toolbutton"
                type="button"
                title="Clear current ring"
                onClick={props.onClear}
            >
                <i className="fa-sharp fa-solid fa-trash" />
                <span>Clear</span>
            </button>
            <label className="networkaudit-search">
                <i className="fa-sharp fa-solid fa-magnifying-glass" />
                <input
                    aria-label="Search Network Audit"
                    value={props.query}
                    placeholder="Search host, path, actor, target, id"
                    onChange={(event) => props.onQueryChange(event.target.value)}
                />
            </label>
            <select
                aria-label="Scope filter"
                className="networkaudit-select"
                value={props.scopeFilter}
                onChange={(event) => props.onScopeFilterChange(event.target.value)}
            >
                <option value="app-owned">App-owned scope</option>
                <option value="related">Related scope</option>
            </select>
            <select
                aria-label="Event type filter"
                className="networkaudit-select networkaudit-type-select"
                value={props.typeFilter}
                onChange={(event) => props.onTypeFilterChange(event.target.value)}
            >
                {TypeOptions.map((type) => (
                    <option key={type || "all"} value={type}>
                        {type || "All types"}
                    </option>
                ))}
            </select>
            <label className="networkaudit-toggle" title="Keep newest events in view">
                <input
                    checked={props.autoScroll}
                    type="checkbox"
                    onChange={(event) => props.onAutoScrollChange(event.target.checked)}
                />
                Auto-scroll
            </label>
        </div>
    );
}

export function NetworkAuditScopeNotice({ scopeFilter }: { scopeFilter: string }) {
    return (
        <div className="networkaudit-scope-notice">
            <i className="fa-sharp fa-solid fa-network-wired" />
            <span>
                Phase 1 captures WaveTerm-owned HTTP/SSE/WS/VDOM metadata and local audit events only. Bodies, headers,
                prompts, tool output, raw terminal input, and secrets are not stored.
            </span>
            <span className="networkaudit-scope-chip">
                {scopeFilter === "related" ? "Related events" : "App-owned"}
            </span>
        </div>
    );
}

export function NetworkAuditTabs({
    activeTab,
    localCount,
    networkCount,
    onActiveTabChange,
}: {
    activeTab: NetworkAuditTab;
    localCount: number;
    networkCount: number;
    onActiveTabChange: (tab: NetworkAuditTab) => void;
}) {
    return (
        <div className="networkaudit-tabs" role="tablist" aria-label="Network Audit tabs">
            <button
                className={clsx("networkaudit-tab", activeTab === "network" && "is-active")}
                role="tab"
                type="button"
                aria-selected={activeTab === "network"}
                onClick={() => onActiveTabChange("network")}
            >
                Network Capture <span>{networkCount}</span>
            </button>
            <button
                className={clsx("networkaudit-tab", activeTab === "local" && "is-active")}
                role="tab"
                type="button"
                aria-selected={activeTab === "local"}
                onClick={() => onActiveTabChange("local")}
            >
                Local Activity Audit <span>{localCount}</span>
            </button>
        </div>
    );
}

export function NetworkAuditEventTable({
    activeTab,
    events,
    loading,
    onSelectEvent,
    onSendToChat,
    selectedEventId,
}: {
    activeTab: NetworkAuditTab;
    events: NetworkAuditEventLike[];
    loading: boolean;
    onSelectEvent: (id: string) => void;
    onSendToChat: () => void;
    selectedEventId: string | null;
}) {
    if (events.length === 0 && !loading) {
        return <NetworkAuditEmptyState tab={activeTab} />;
    }
    return (
        <div className="networkaudit-table-pane">
            <div className="networkaudit-table-head">
                <span>Time</span>
                <span>Type</span>
                <span>Actor</span>
                <span>Target</span>
                <span>Status</span>
                <span>Bytes</span>
            </div>
            <div className="networkaudit-table-body">
                {loading && <div className="networkaudit-loading">Loading audit events...</div>}
                {events.map((event) => (
                    <button
                        className={clsx("networkaudit-row", event.id === selectedEventId && "is-selected")}
                        key={event.id}
                        type="button"
                        onClick={() => onSelectEvent(event.id)}
                        onDoubleClick={onSendToChat}
                    >
                        <span className="networkaudit-mono">{formatTimestamp(event.ts)}</span>
                        <span>{event.type}</span>
                        <span>{event.actor || event.process || "-"}</span>
                        <span title={formatEventSummary(event)}>{formatEventSummary(event)}</span>
                        <span>{event.status || "-"}</span>
                        <span className="networkaudit-mono">{formatBytePair(event)}</span>
                    </button>
                ))}
            </div>
        </div>
    );
}

export function NetworkAuditDetail({
    event,
    onCopyRawJson,
    onCopySummary,
    onOpenRelated,
    onSendToChat,
}: {
    event: NetworkAuditEventLike | null;
    onCopyRawJson: () => void;
    onCopySummary: () => void;
    onOpenRelated: () => void;
    onSendToChat: () => void;
}) {
    if (event == null) {
        return (
            <div className="networkaudit-detail">
                <div className="networkaudit-detail-empty">Select an event to inspect redacted metadata.</div>
            </div>
        );
    }
    return (
        <div className="networkaudit-detail">
            <div className="networkaudit-detail-actions">
                <button type="button" onClick={onOpenRelated} disabled={!event.correlationid}>
                    <i className="fa-sharp fa-solid fa-link" />
                    Open Related
                </button>
                <button type="button" onClick={onCopySummary}>
                    <i className="fa-sharp fa-solid fa-copy" />
                    Copy Summary
                </button>
                <button type="button" onClick={onCopyRawJson}>
                    <i className="fa-sharp fa-solid fa-code" />
                    Copy Raw JSON
                </button>
                <button type="button" onClick={onSendToChat}>
                    <i className="fa-sharp fa-solid fa-paper-plane" />
                    Send to Chat
                </button>
            </div>
            <div className="networkaudit-detail-title">
                <span>{event.kind}</span>
                <strong>{formatEventSummary(event)}</strong>
            </div>
            <NetworkAuditFieldGrid event={event} />
            {event.redactions?.length > 0 && (
                <div className="networkaudit-redactions">
                    {event.redactions.map((label) => (
                        <span key={label}>{label}</span>
                    ))}
                </div>
            )}
            {event.preview && (
                <pre className="networkaudit-preview" aria-label="Redacted preview">
                    {event.preview}
                </pre>
            )}
        </div>
    );
}

export function NetworkAuditEmptyState({ tab }: { tab: NetworkAuditTab }) {
    return (
        <div className="networkaudit-empty">
            <i className="fa-sharp fa-solid fa-circle-nodes" />
            <div>No network audit events</div>
            <span>
                {tab === "network" ? "Start capture to collect app-owned metadata." : "Local activity appears here."}
            </span>
        </div>
    );
}

export function NetworkAuditErrorState({ message }: { message: string }) {
    return (
        <div className="networkaudit-error">
            <i className="fa-sharp fa-solid fa-triangle-exclamation" />
            <span>Network Audit unavailable</span>
            <code>{message}</code>
        </div>
    );
}

function NetworkAuditFieldGrid({ event }: { event: NetworkAuditEventLike }) {
    const rows = makeNetworkAuditFieldRows(event);

    return (
        <dl className="networkaudit-fields">
            {rows.map(([label, value]) => (
                <React.Fragment key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                </React.Fragment>
            ))}
        </dl>
    );
}

type NetworkAuditFieldRow = [string, string | null | undefined];

function makeNetworkAuditFieldRows(event: NetworkAuditEventLike): NetworkAuditFieldRow[] {
    const usedMetaKeys = new Set<string>();
    const byteRows = makeByteRows(event, usedMetaKeys);
    const rows: NetworkAuditFieldRow[] = [
        ["id", event.id],
        ["timestamp", event.ts ? new Date(event.ts).toISOString() : ""],
        ["actor", event.actor],
        ["block", event.blockid],
        ["tab", event.tabid],
        ["session", event.sessionid],
        ["correlation", event.correlationid],
        ["method", event.method],
        ["host", event.host],
        ["path", event.path],
        ["status", event.status],
        ["duration", formatDuration(event.durationms)],
        ...byteRows,
        ["target", event.target],
        ["summary", event.summary],
        ["flags", event.flags?.join(", ")],
        ...makeMetaRows(event.meta, usedMetaKeys),
    ];

    return rows.filter(([, value]) => value != null && value !== "");
}

function makeByteRows(event: NetworkAuditEventLike, usedMetaKeys: Set<string>): NetworkAuditFieldRow[] {
    if (event.type !== "websocket") {
        return [
            ["request bytes", formatBytes(event.reqbytes)],
            ["response bytes", formatBytes(event.respbytes)],
        ];
    }
    usedMetaKeys.add("inmessages");
    usedMetaKeys.add("outmessages");
    return [
        ["client->server bytes", formatBytes(event.reqbytes)],
        ["server->client bytes", formatBytes(event.respbytes)],
        ["client->server messages", formatMetaValue(event.meta?.inmessages)],
        ["server->client messages", formatMetaValue(event.meta?.outmessages)],
    ];
}

function makeMetaRows(meta: Record<string, unknown> | undefined, usedMetaKeys: Set<string>): NetworkAuditFieldRow[] {
    if (meta == null) return [];
    return Object.keys(meta)
        .sort()
        .filter((key) => !usedMetaKeys.has(key))
        .map((key) => [key, formatMetaValue(meta[key])] as NetworkAuditFieldRow);
}

function formatMetaValue(value: unknown): string {
    if (value == null) return "";
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (Array.isArray(value))
        return value
            .map((item) => formatMetaValue(item))
            .filter(Boolean)
            .join(", ");
    return JSON.stringify(value);
}

function formatTimestamp(ts?: number): string {
    if (ts == null || ts <= 0) return "-";
    return new Date(ts).toLocaleTimeString([], { hour12: false });
}

function formatBytePair(event: NetworkAuditEventLike): string {
    const req = formatBytes(event.reqbytes);
    const resp = formatBytes(event.respbytes);
    if (!req && !resp) return "-";
    if (event.type === "websocket") {
        return `${req || "?"} c->s/${resp || "?"} s->c`;
    }
    return `${req || "?"}/${resp || "?"}`;
}
