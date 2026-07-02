// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test } from "vitest";
import { filterEvents, formatEventForChat, formatEventSummary, sortEventsNewestFirst } from "./networkaudit-format";
import type { NetworkAuditEventLike } from "./networkaudit-types";

const networkEvent: NetworkAuditEventLike = {
    id: "evt-1",
    ts: 1,
    kind: "network",
    type: "sse",
    actor: "waveai",
    method: "POST",
    host: "api.openai.com",
    path: "/...",
    status: "200",
    durationms: 123,
    reqbytes: 12,
    respbytes: 34,
    flags: ["streaming"],
    redactions: ["query redacted"],
};

describe("network audit formatting", () => {
    test("formatEventSummary renders compact network metadata", () => {
        expect(formatEventSummary(networkEvent)).toContain("POST api.openai.com/...");
        expect(formatEventSummary(networkEvent)).toContain("200");
        expect(formatEventSummary(networkEvent)).toContain("123ms");
    });

    test("formatEventForChat includes redaction labels and does not auto-submit text", () => {
        const text = formatEventForChat(networkEvent);
        expect(text).toContain("Network Audit Event");
        expect(text).toContain("query redacted");
        expect(text).not.toContain("Authorization");
    });

    test("formatEventForChat labels websocket byte direction and message counts", () => {
        const websocketEvent: NetworkAuditEventLike = {
            id: "evt-ws",
            ts: 1,
            kind: "network",
            type: "websocket",
            actor: "waveterm",
            target: "tab:abc",
            reqbytes: 4096,
            respbytes: 14 * 1024 * 1024,
            meta: {
                inmessages: 3,
                outmessages: 12,
            },
        };

        const text = formatEventForChat(websocketEvent);

        expect(text).toContain("bytes: client->server=4.0 KB, server->client=14 MB");
        expect(text).toContain("messages: client->server=3, server->client=12");
        expect(text).not.toContain("request=4.0 KB");
    });

    test("filterEvents filters by tab and query", () => {
        const localEvent: NetworkAuditEventLike = {
            id: "evt-2",
            ts: 2,
            kind: "local",
            type: "shell",
            target: "npm test",
        };
        expect(filterEvents([networkEvent, localEvent], { tab: "network", query: "openai" })).toEqual([networkEvent]);
        expect(filterEvents([networkEvent, localEvent], { tab: "local", query: "npm" })).toEqual([localEvent]);
    });

    test("sortEventsNewestFirst orders newest rows first without mutating the source", () => {
        const oldest: NetworkAuditEventLike = { id: "old", ts: 10, kind: "local", type: "shell" };
        const newest: NetworkAuditEventLike = { id: "new", ts: 20, kind: "network", type: "https" };
        const events = [oldest, newest];

        expect(sortEventsNewestFirst(events)).toEqual([newest, oldest]);
        expect(events).toEqual([oldest, newest]);
    });
});
