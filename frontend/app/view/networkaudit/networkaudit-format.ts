// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import type { NetworkAuditEventLike, NetworkAuditFilter } from "./networkaudit-types";

export function formatBytes(bytes?: number): string {
    if (bytes == null || Number.isNaN(bytes)) return "";
    if (bytes < 1024) return `${bytes} B`;
    const units = ["KB", "MB", "GB"];
    let value = bytes / 1024;
    for (const unit of units) {
        if (value < 1024) {
            return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${unit}`;
        }
        value /= 1024;
    }
    return `${value.toFixed(1)} TB`;
}

export function formatDuration(durationMs?: number): string {
    if (durationMs == null || Number.isNaN(durationMs)) return "";
    if (durationMs < 1000) return `${durationMs}ms`;
    return `${(durationMs / 1000).toFixed(durationMs < 10000 ? 1 : 0)}s`;
}

export function formatEventSummary(event: NetworkAuditEventLike): string {
    if (event.kind === "network") {
        const target = formatNetworkTarget(event);
        const parts = [
            [event.method, target].filter(Boolean).join(" "),
            event.status,
            formatDuration(event.durationms),
            event.flags?.join(", "),
        ].filter(Boolean);
        return parts.join(" | ");
    }

    const localTarget = event.target || event.summary || event.type;
    return [event.type, event.actor, localTarget].filter(Boolean).join(" | ");
}

export function formatEventForChat(event: NetworkAuditEventLike): string {
    const lines = [
        "Network Audit Event",
        `id: ${event.id}`,
        `kind: ${event.kind}`,
        `type: ${event.type}`,
        event.actor ? `actor: ${event.actor}` : null,
        event.method || event.host || event.path
            ? `network: ${[event.method, formatNetworkTarget(event)].filter(Boolean).join(" ")}`
            : null,
        event.status ? `status: ${event.status}` : null,
        event.durationms != null ? `duration: ${formatDuration(event.durationms)}` : null,
        formatEventBytesForChat(event),
        formatWebSocketMessagesForChat(event),
        event.target ? `target: ${event.target}` : null,
        event.summary ? `summary: ${event.summary}` : null,
        event.correlationid ? `correlation id: ${event.correlationid}` : null,
        event.flags?.length ? `flags: ${event.flags.join(", ")}` : null,
        event.redactions?.length ? `redactions: ${event.redactions.join(", ")}` : null,
    ];

    return lines.filter(Boolean).join("\n");
}

function formatEventBytesForChat(event: NetworkAuditEventLike): string | null {
    if (event.reqbytes == null && event.respbytes == null) return null;
    if (event.type === "websocket") {
        return `bytes: client->server=${formatBytes(event.reqbytes) || "unknown"}, server->client=${formatBytes(event.respbytes) || "unknown"}`;
    }
    return `bytes: request=${formatBytes(event.reqbytes) || "unknown"}, response=${formatBytes(event.respbytes) || "unknown"}`;
}

function formatWebSocketMessagesForChat(event: NetworkAuditEventLike): string | null {
    if (event.type !== "websocket") return null;
    const inMessages = getMetaNumber(event, "inmessages");
    const outMessages = getMetaNumber(event, "outmessages");
    if (inMessages == null && outMessages == null) return null;
    return `messages: client->server=${inMessages ?? "unknown"}, server->client=${outMessages ?? "unknown"}`;
}

function getMetaNumber(event: NetworkAuditEventLike, key: string): number | null {
    const value = event.meta?.[key];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function filterEvents(events: NetworkAuditEventLike[], filter: NetworkAuditFilter): NetworkAuditEventLike[] {
    const query = filter.query?.trim().toLowerCase();
    const type = filter.type?.trim().toLowerCase();
    const correlationId = filter.correlationid?.trim().toLowerCase();

    return events.filter((event) => {
        if (event.kind !== filter.tab) return false;
        if (type && event.type.toLowerCase() !== type) return false;
        if (correlationId && (event.correlationid ?? "").toLowerCase() !== correlationId) return false;
        if (query && !makeSearchText(event).includes(query)) return false;
        return true;
    });
}

export function sortEventsNewestFirst(events: NetworkAuditEventLike[]): NetworkAuditEventLike[] {
    return [...events].sort((a, b) => {
        const tsDiff = (b.ts ?? 0) - (a.ts ?? 0);
        if (tsDiff !== 0) return tsDiff;
        return (b.id ?? "").localeCompare(a.id ?? "");
    });
}

function formatNetworkTarget(event: NetworkAuditEventLike): string {
    if (event.host && event.path) {
        return `${event.host}${event.path.startsWith("/") ? event.path : `/${event.path}`}`;
    }
    return event.host || event.path || event.target || "";
}

function makeSearchText(event: NetworkAuditEventLike): string {
    const values: unknown[] = [
        event.id,
        event.kind,
        event.type,
        event.actor,
        event.blockid,
        event.tabid,
        event.sessionid,
        event.correlationid,
        event.process,
        event.pid,
        event.method,
        event.host,
        event.port,
        event.path,
        event.status,
        event.target,
        event.summary,
        event.preview,
        event.redactions?.join(" "),
        event.flags?.join(" "),
    ];
    return values
        .filter((value) => value != null)
        .map((value) => String(value).toLowerCase())
        .join(" ");
}
