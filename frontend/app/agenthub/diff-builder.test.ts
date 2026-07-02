// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { buildDiffLines, countAddDel } from "./diff-builder";

describe("buildDiffLines", () => {
    it("empty original and modified returns empty array", () => {
        const result = buildDiffLines("", "");
        expect(result).toEqual([]);
    });

    it("single line added (empty original)", () => {
        const result = buildDiffLines("", "console.log('hello');");
        expect(result).toHaveLength(1);
        expect(result[0].kind).toBe("add");
        expect(result[0].text).toBe("console.log('hello');");
        expect(result[0].lineNo).toBe(1);
    });

    it("single line deleted (empty modified)", () => {
        const result = buildDiffLines("console.log('old');", "");
        expect(result).toHaveLength(1);
        expect(result[0].kind).toBe("del");
        expect(result[0].text).toBe("console.log('old');");
        expect(result[0].lineNo).toBe(1);
    });

    it("identical input returns all ctx lines with zero add/del", () => {
        const result = buildDiffLines("line1\nline2\nline3", "line1\nline2\nline3");
        const { addCount, delCount } = countAddDel(result);
        expect(addCount).toBe(0);
        expect(delCount).toBe(0);
        expect(result.every((l) => l.kind === "ctx")).toBe(true);
    });

    it("changed line = 1 del + 1 add with context", () => {
        const result = buildDiffLines("line1\nline2\nline3", "line1\nNEW\nline3");
        const dels = result.filter((l) => l.kind === "del");
        const adds = result.filter((l) => l.kind === "add");
        const ctxs = result.filter((l) => l.kind === "ctx");
        expect(dels).toHaveLength(1);
        expect(adds).toHaveLength(1);
        expect(dels[0].text).toBe("line2");
        expect(adds[0].text).toBe("NEW");
        expect(ctxs.length).toBeGreaterThan(0);
    });

    it("multiline addition", () => {
        const result = buildDiffLines("start", "start\nmiddle1\nmiddle2\nend");
        const adds = result.filter((l) => l.kind === "add");
        expect(adds.length).toBe(3);
    });

    it("trailing newline does not produce phantom empty line", () => {
        const result = buildDiffLines("a\n", "a\n");
        const { addCount, delCount } = countAddDel(result);
        expect(addCount).toBe(0);
        expect(delCount).toBe(0);
    });

    it("pure addition counts match add lines", () => {
        const result = buildDiffLines("", "a\nb\nc");
        const { addCount, delCount } = countAddDel(result);
        expect(addCount).toBe(3);
        expect(delCount).toBe(0);
    });

    it("pure deletion counts match del lines", () => {
        const result = buildDiffLines("x\ny", "");
        const { addCount, delCount } = countAddDel(result);
        expect(addCount).toBe(0);
        expect(delCount).toBe(2);
    });
});
