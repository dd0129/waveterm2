// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

export type NetworkAuditTab = "network" | "local";

export type NetworkAuditEventKind = NetworkAuditTab;

export type NetworkAuditEventLike = {
    id: string;
    ts: number;
    kind: NetworkAuditEventKind;
    type: string;
    actor?: string;
    blockid?: string;
    tabid?: string;
    sessionid?: string;
    correlationid?: string;
    process?: string;
    pid?: number;
    method?: string;
    host?: string;
    port?: number;
    path?: string;
    status?: string;
    durationms?: number;
    reqbytes?: number;
    respbytes?: number;
    target?: string;
    summary?: string;
    preview?: string;
    redactions?: string[];
    flags?: string[];
    meta?: Record<string, unknown>;
};

export type NetworkAuditFilter = {
    tab: NetworkAuditTab;
    query?: string;
    type?: string;
    correlationid?: string;
};

export type NetworkAuditSummaryLike = {
    recording: boolean;
    total: number;
    network: number;
    local: number;
    ringmax: number;
    previewbytes: number;
    lasteventts?: number;
};

export type NetworkAuditRecentResponseLike = {
    events: NetworkAuditEventLike[];
    summary: NetworkAuditSummaryLike;
    totalcount: number;
    filteredcount: number;
    start: number;
    limit: number;
};

export type NetworkAuditConfigRequestLike = {
    recording?: boolean;
};

export type NetworkAuditRpc = {
    NetworkAuditRecentCommand?: (
        client: unknown,
        data: {
            kind?: NetworkAuditTab;
            query?: string;
            type?: string;
            correlationid?: string;
            start?: number;
            limit?: number;
        },
        opts?: unknown
    ) => Promise<NetworkAuditRecentResponseLike>;
    NetworkAuditConfigCommand?: (
        client: unknown,
        data: NetworkAuditConfigRequestLike,
        opts?: unknown
    ) => Promise<NetworkAuditSummaryLike>;
    NetworkAuditClearCommand?: (client: unknown, opts?: unknown) => Promise<NetworkAuditSummaryLike>;
};

export const EmptyNetworkAuditSummary: NetworkAuditSummaryLike = {
    recording: false,
    total: 0,
    network: 0,
    local: 0,
    ringmax: 5000,
    previewbytes: 12 * 1024,
};

export const EmptyNetworkAuditResponse: NetworkAuditRecentResponseLike = {
    events: [],
    summary: EmptyNetworkAuditSummary,
    totalcount: 0,
    filteredcount: 0,
    start: 0,
    limit: 100,
};
