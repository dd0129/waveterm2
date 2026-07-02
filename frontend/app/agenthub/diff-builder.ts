// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

export interface DiffLine {
    kind: "add" | "del" | "ctx";
    lineNo: number;
    text: string;
}

function splitLines(s: string): string[] {
    if (s === "") return [];
    const lines = s.split("\n");
    // Drop trailing empty string produced by a trailing newline
    if (lines.length > 0 && lines[lines.length - 1] === "") {
        lines.pop();
    }
    return lines;
}

// LCS via Myers-style DP on lines, returning the length table.
function lcsTable(a: string[], b: string[]): number[][] {
    const m = a.length;
    const n = b.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
            if (a[i - 1] === b[j - 1]) {
                dp[i][j] = dp[i - 1][j - 1] + 1;
            } else {
                dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
            }
        }
    }
    return dp;
}

// Produce diff by back-tracking the LCS table.
function diffFromLcs(a: string[], b: string[]): DiffLine[] {
    const dp = lcsTable(a, b);
    const result: DiffLine[] = [];
    let i = a.length;
    let j = b.length;
    // Collect in reverse, then flip
    const raw: Array<{ kind: "add" | "del" | "ctx"; origIdx: number; modIdx: number; text: string }> = [];

    while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
            raw.push({ kind: "ctx", origIdx: i, modIdx: j, text: a[i - 1] });
            i--;
            j--;
        } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
            raw.push({ kind: "add", origIdx: i, modIdx: j, text: b[j - 1] });
            j--;
        } else {
            raw.push({ kind: "del", origIdx: i, modIdx: j, text: a[i - 1] });
            i--;
        }
    }

    raw.reverse();

    // Assign line numbers: for ctx/add use modified line number; for del use original line number
    let origLineNo = 1;
    let modLineNo = 1;
    for (const entry of raw) {
        if (entry.kind === "ctx") {
            result.push({ kind: "ctx", lineNo: modLineNo, text: entry.text });
            origLineNo++;
            modLineNo++;
        } else if (entry.kind === "add") {
            result.push({ kind: "add", lineNo: modLineNo, text: entry.text });
            modLineNo++;
        } else {
            result.push({ kind: "del", lineNo: origLineNo, text: entry.text });
            origLineNo++;
        }
    }

    return result;
}

export function buildDiffLines(original: string, modified: string): DiffLine[] {
    const aLines = splitLines(original);
    const bLines = splitLines(modified);
    if (aLines.length === 0 && bLines.length === 0) return [];
    return diffFromLcs(aLines, bLines);
}

export function countAddDel(lines: DiffLine[]): { addCount: number; delCount: number } {
    let addCount = 0;
    let delCount = 0;
    for (const line of lines) {
        if (line.kind === "add") addCount++;
        if (line.kind === "del") delCount++;
    }
    return { addCount, delCount };
}
