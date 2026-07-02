// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import type {
    NetworkAuditEventLike,
    NetworkAuditRecentResponseLike,
} from "@/app/view/networkaudit/networkaudit-types";

export type NetworkAuditPreviewScenario = {
    name: string;
    activeTab: "network" | "local";
    error?: string;
    response: NetworkAuditRecentResponseLike;
    width: string;
};

export const NetworkAuditPreviewBlockId = "preview-networkaudit-block";

export function makeNetworkAuditPreviewEvents(now = Date.now()): NetworkAuditEventLike[] {
    return [
        {
            id: "audit-net-004",
            ts: now - 1200,
            kind: "network",
            type: "sse",
            actor: "waveai",
            method: "POST",
            host: "api.openai.com",
            path: "/...",
            status: "200",
            durationms: 1840,
            reqbytes: 1200,
            respbytes: 38420,
            correlationid: "corr-ai-42",
            flags: ["streaming", "redacted"],
            redactions: ["query redacted", "authorization header redacted", "payload omitted"],
            summary: "OpenAI streaming completion metadata",
        },
        {
            id: "audit-local-003",
            ts: now - 5200,
            kind: "local",
            type: "shell",
            actor: "codex",
            target: "npx vitest run frontend/app/view/networkaudit/",
            summary: "Running focused frontend tests",
            correlationid: "corr-ai-42",
            redactions: ["terminal input omitted"],
        },
        {
            id: "audit-net-002",
            ts: now - 9200,
            kind: "network",
            type: "websocket",
            actor: "waveterm",
            method: "GET",
            host: "localhost",
            path: "/...",
            status: "101",
            durationms: 322,
            respbytes: 912,
            flags: ["local"],
            redactions: ["path redacted"],
            summary: "Local WPS websocket lifecycle",
        },
        {
            id: "audit-local-001",
            ts: now - 14200,
            kind: "local",
            type: "file-read",
            actor: "codex",
            target: "frontend/app/view/networkaudit/networkaudit.tsx",
            summary: "Inspecting Network Audit view source",
            redactions: ["file contents omitted"],
        },
    ];
}

export function makeNetworkAuditPreviewResponse(
    events = makeNetworkAuditPreviewEvents(),
    recording = true
): NetworkAuditRecentResponseLike {
    return {
        events,
        summary: {
            recording,
            total: events.length,
            network: events.filter((event) => event.kind === "network").length,
            local: events.filter((event) => event.kind === "local").length,
            ringmax: 5000,
            previewbytes: 12 * 1024,
            lasteventts: events[0]?.ts,
        },
        totalcount: events.length,
        filteredcount: events.length,
        start: 0,
        limit: 100,
    };
}

export function makeNetworkAuditPreviewScenarios(): NetworkAuditPreviewScenario[] {
    const events = makeNetworkAuditPreviewEvents();
    return [
        {
            name: "active network",
            activeTab: "network",
            response: makeNetworkAuditPreviewResponse(events, true),
            width: "1060px",
        },
        {
            name: "active local",
            activeTab: "local",
            response: makeNetworkAuditPreviewResponse(events, true),
            width: "1060px",
        },
        {
            name: "empty paused",
            activeTab: "network",
            response: makeNetworkAuditPreviewResponse([], false),
            width: "860px",
        },
        {
            name: "error",
            activeTab: "network",
            error: "Network Audit RPC is not available",
            response: makeNetworkAuditPreviewResponse(events, false),
            width: "860px",
        },
        {
            name: "narrow",
            activeTab: "network",
            response: makeNetworkAuditPreviewResponse(events, true),
            width: "520px",
        },
    ];
}
