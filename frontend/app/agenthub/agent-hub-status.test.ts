// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { formatElapsed, getAgentAvatarGlyph, getAgentKind, getStatusLabel } from "./agent-hub-status";

describe("agent-hub-status helpers", () => {
    it("getAgentKind returns claude for claude", () => {
        expect(getAgentKind("claude")).toBe("claude");
    });
    it("getAgentKind returns codex for codex", () => {
        expect(getAgentKind("codex")).toBe("codex");
    });
    it("getAgentKind returns gemini for gemini", () => {
        expect(getAgentKind("gemini")).toBe("gemini");
    });
    it("getAgentKind returns unknown for other names", () => {
        expect(getAgentKind("something")).toBe("unknown");
    });
    it("getAgentKind returns unknown for empty", () => {
        expect(getAgentKind("")).toBe("unknown");
    });
    it("getAgentAvatarGlyph returns C for claude", () => {
        expect(getAgentAvatarGlyph("claude")).toBe("C");
    });
    it("getAgentAvatarGlyph returns ⌥ for codex", () => {
        expect(getAgentAvatarGlyph("codex")).toBe("⌥");
    });
    it("getAgentAvatarGlyph returns G for gemini", () => {
        expect(getAgentAvatarGlyph("gemini")).toBe("G");
    });
    it("getAgentAvatarGlyph returns first char uppercase for unknown", () => {
        expect(getAgentAvatarGlyph("unknown")).toBe("U");
    });
    it("getAgentAvatarGlyph returns ? for empty", () => {
        expect(getAgentAvatarGlyph("")).toBe("?");
    });
    it("getStatusLabel returns display strings", () => {
        expect(getStatusLabel("running")).toBe("运行中");
        expect(getStatusLabel("waiting-approval")).toBe("等待审批");
        expect(getStatusLabel("waiting-input")).toBe("等待输入");
        expect(getStatusLabel("done")).toBe("完成");
    });
    it("formatElapsed < 60s returns seconds", () => {
        expect(formatElapsed(30_000)).toBe("30s");
    });
    it("formatElapsed 90s returns minutes", () => {
        expect(formatElapsed(90_000)).toBe("1m");
    });
    it("formatElapsed > 1h returns hours", () => {
        expect(formatElapsed(3_700_000)).toBe("1h");
    });
});
