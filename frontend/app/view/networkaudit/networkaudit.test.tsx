// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { NetworkAuditErrorState, NetworkAuditPanel } from "./networkaudit";
import type { NetworkAuditRecentResponseLike } from "./networkaudit-types";

const emptyResponse: NetworkAuditRecentResponseLike = {
    events: [],
    summary: {
        recording: false,
        total: 0,
        network: 0,
        local: 0,
        ringmax: 5000,
        previewbytes: 12 * 1024,
    },
    totalcount: 0,
    filteredcount: 0,
    start: 0,
    limit: 100,
};

const noop = () => {};

describe("NetworkAuditPanel", () => {
    test("renders scope notice, tabs, controls, and empty state", () => {
        const markup = renderToStaticMarkup(
            <NetworkAuditPanel
                activeTab="network"
                autoScroll={true}
                error={null}
                events={[]}
                loading={false}
                query=""
                recording={false}
                response={emptyResponse}
                scopeFilter="app-owned"
                selectedEvent={null}
                typeFilter=""
                onActiveTabChange={noop}
                onAutoScrollChange={noop}
                onClear={noop}
                onCopyRawJson={noop}
                onCopySummary={noop}
                onOpenRelated={noop}
                onQueryChange={noop}
                onScopeFilterChange={noop}
                onSelectEvent={noop}
                onSendToChat={noop}
                onStart={noop}
                onPause={noop}
                onTypeFilterChange={noop}
            />
        );

        expect(markup).toContain("WaveTerm-owned HTTP/SSE/WS/VDOM");
        expect(markup).toContain("Network Capture");
        expect(markup).toContain("Local Activity Audit");
        expect(markup).toContain("Start");
        expect(markup).toContain("Pause");
        expect(markup).toContain("Clear");
        expect(markup).toContain("No network audit events");
    });

    test("renders event details and action controls", () => {
        const response: NetworkAuditRecentResponseLike = {
            ...emptyResponse,
            events: [
                {
                    id: "evt-1",
                    ts: 1,
                    kind: "network",
                    type: "sse",
                    method: "POST",
                    host: "api.openai.com",
                    path: "/...",
                    status: "200",
                    redactions: ["query redacted"],
                },
            ],
            totalcount: 1,
            filteredcount: 1,
        };
        const selectedEvent = response.events[0];
        const markup = renderToStaticMarkup(
            <NetworkAuditPanel
                activeTab="network"
                autoScroll={false}
                error={null}
                events={response.events}
                loading={false}
                query="openai"
                recording={true}
                response={response}
                scopeFilter="app-owned"
                selectedEvent={selectedEvent}
                typeFilter=""
                onActiveTabChange={noop}
                onAutoScrollChange={noop}
                onClear={noop}
                onCopyRawJson={noop}
                onCopySummary={noop}
                onOpenRelated={noop}
                onQueryChange={noop}
                onScopeFilterChange={noop}
                onSelectEvent={noop}
                onSendToChat={noop}
                onStart={noop}
                onPause={noop}
                onTypeFilterChange={noop}
            />
        );

        expect(markup).toContain("api.openai.com/...");
        expect(markup).toContain("query redacted");
        expect(markup).toContain("Open Related");
        expect(markup).toContain("Copy Summary");
        expect(markup).toContain("Copy Raw JSON");
        expect(markup).toContain("Send to Chat");
    });

    test("renders websocket details with directional byte and message labels", () => {
        const response: NetworkAuditRecentResponseLike = {
            ...emptyResponse,
            events: [
                {
                    id: "evt-ws",
                    ts: 1,
                    kind: "network",
                    type: "websocket",
                    actor: "waveterm",
                    target: "tab:abc",
                    reqbytes: 4096,
                    respbytes: 14 * 1024 * 1024,
                    meta: {
                        phase: "closed",
                        inmessages: 3,
                        outmessages: 12,
                    },
                },
            ],
            totalcount: 1,
            filteredcount: 1,
        };
        const selectedEvent = response.events[0];

        const markup = renderToStaticMarkup(
            <NetworkAuditPanel
                activeTab="network"
                autoScroll={false}
                error={null}
                events={response.events}
                loading={false}
                query=""
                recording={true}
                response={response}
                scopeFilter="app-owned"
                selectedEvent={selectedEvent}
                typeFilter=""
                onActiveTabChange={noop}
                onAutoScrollChange={noop}
                onClear={noop}
                onCopyRawJson={noop}
                onCopySummary={noop}
                onOpenRelated={noop}
                onQueryChange={noop}
                onScopeFilterChange={noop}
                onSelectEvent={noop}
                onSendToChat={noop}
                onStart={noop}
                onPause={noop}
                onTypeFilterChange={noop}
            />
        );

        expect(markup).toContain("client-&gt;server bytes");
        expect(markup).toContain("server-&gt;client bytes");
        expect(markup).toContain("4.0 KB c-&gt;s/14 MB s-&gt;c");
        expect(markup).not.toContain("4.0 KB in/14 MB out");
        expect(markup).toContain("14 MB");
        expect(markup).toContain("client-&gt;server messages");
        expect(markup).toContain("server-&gt;client messages");
        expect(markup).toContain("phase");
    });

    test("renders an error state", () => {
        const markup = renderToStaticMarkup(<NetworkAuditErrorState message="RPC unavailable" />);

        expect(markup).toContain("Network Audit unavailable");
        expect(markup).toContain("RPC unavailable");
    });
});
