// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";

import { computeTabStatus } from "./tab-agent-status";

function agent(status: string, ts = 0): AgentStatusData {
    return { blockid: "b", status, ts } as AgentStatusData;
}

describe("computeTabStatus", () => {
    it("returns none for empty/missing blockids or agents", () => {
        expect(computeTabStatus([], {})).toBe("none");
        expect(computeTabStatus(null as any, {})).toBe("none");
        expect(computeTabStatus(["b1"], null as any)).toBe("none");
    });

    it("returns none when blocks have no agent", () => {
        expect(computeTabStatus(["b1", "b2"], { other: agent("running") })).toBe("none");
    });

    it("returns running when any block is running", () => {
        expect(computeTabStatus(["b1"], { b1: agent("running") })).toBe("running");
    });

    it("treats waiting-input / waiting-approval as running", () => {
        expect(computeTabStatus(["b1"], { b1: agent("waiting-input") })).toBe("running");
        expect(computeTabStatus(["b1"], { b1: agent("waiting-approval") })).toBe("running");
    });

    it("returns none for a done block — done no longer surfaces a tab indicator", () => {
        expect(computeTabStatus(["b1"], { b1: agent("done", 100) })).toBe("none");
    });

    it("running wins over done in the same tab", () => {
        const agents = { b1: agent("done", 100), b2: agent("running", 200) };
        expect(computeTabStatus(["b1", "b2"], agents)).toBe("running");
    });
});
