// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it } from "vitest";
import { PasteHistoryModel } from "./paste-history-model";

beforeEach(() => {
    PasteHistoryModel.resetInstance();
});

describe("PasteHistoryModel.record", () => {
    it("ignores empty string", () => {
        const m = PasteHistoryModel.getInstance();
        m.record("");
        expect(m.getEntries()).toEqual([]);
    });

    it("ignores whitespace-only string", () => {
        const m = PasteHistoryModel.getInstance();
        m.record("   \n\t  ");
        expect(m.getEntries()).toEqual([]);
    });

    it("records a new entry at the front", () => {
        const m = PasteHistoryModel.getInstance();
        m.record("hello");
        m.record("world");
        const entries = m.getEntries();
        expect(entries[0].text).toBe("world");
        expect(entries[1].text).toBe("hello");
        expect(entries).toHaveLength(2);
    });

    it("deduplicates: existing entry moves to front", () => {
        const m = PasteHistoryModel.getInstance();
        m.record("a");
        m.record("b");
        m.record("a");
        const entries = m.getEntries();
        expect(entries[0].text).toBe("a");
        expect(entries[1].text).toBe("b");
        expect(entries).toHaveLength(2);
    });

    it("caps at 50 entries, dropping oldest", () => {
        const m = PasteHistoryModel.getInstance();
        for (let i = 0; i < 55; i++) {
            m.record(`entry-${i}`);
        }
        const entries = m.getEntries();
        expect(entries).toHaveLength(50);
        expect(entries[0].text).toBe("entry-54");
        expect(entries.find((e) => e.text === "entry-0")).toBeUndefined();
        expect(entries.find((e) => e.text === "entry-4")).toBeUndefined();
    });
});
