// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import type { ILink, ILinkProvider } from "@xterm/xterm";
import { PLATFORM, PlatformMacOS } from "@/util/platformutil";

export type FilePathToken = { text: string; startX: number; length: number };

export type StatResult = { exists: boolean; isdir: boolean };

export type BufferCellLike = { getWidth(): number; getChars(): string };

export type BufferLineLike = { length: number; isWrapped: boolean; getCell(x: number): BufferCellLike | undefined };

export type BufferPos = { y: number; x: number };

export type FileLinkProviderOpts = {
    getCwd: () => string;
    getLineText: (bufferLineNumber: number) => string;
    getBufferLine?: (bufferLineNumber: number) => BufferLineLike | undefined;
    statPath: (resolved: string) => Promise<StatResult>;
    openPath: (resolved: string) => void;
    onHover: (uri: string, x: number, y: number) => void;
    onLeave: () => void;
};

// ILink ranges are buffer cell columns, but tokenizeFilePaths indexes the translateToString
// text where a wide (CJK) char counts as 1 even though it spans 2 cells. Walk the cells the
// same way translateToString does — width-0 trailing cells emit nothing, null cells emit one
// space — to map a string index back to a buffer position, crossing wrapped rows like the
// official web-links addon's _mapStrIdx. y is the 1-based buffer line, x the 0-based column.
export function mapStringIndexToBufferPos(
    getLine: (lineNumber: number) => BufferLineLike | undefined,
    lineNumber: number,
    startCol: number,
    stringIndex: number
): BufferPos | null {
    let start = startCol;
    let remaining = stringIndex;
    while (remaining) {
        const line = getLine(lineNumber);
        if (line == null) return null;
        for (let x = start; x < line.length; x++) {
            const cell = line.getCell(x);
            if (cell == null) break;
            const chars = cell.getChars();
            if (cell.getWidth() !== 0) {
                remaining -= chars.length || 1;
                // translateToString(true) trims the empty spacer cell left behind when a wide
                // char wraps early to the next row; add that cell back so columns stay aligned.
                if (x === line.length - 1 && chars === "") {
                    const next = getLine(lineNumber + 1);
                    if (next != null && next.isWrapped && next.getCell(0)?.getWidth() === 2) {
                        remaining += 1;
                    }
                }
            }
            if (remaining < 0) return { y: lineNumber, x };
        }
        lineNumber++;
        start = 0;
    }
    return { y: lineNumber, x: start };
}

export function stringIndexToCellX(line: BufferLineLike, stringIndex: number): number {
    const pos = mapStringIndexToBufferPos((n) => (n === 1 ? line : undefined), 1, 0, stringIndex);
    if (pos == null || pos.y > 1) return line.length;
    return pos.x;
}

const TrailingPunct = /[.,:;\]}\'"。]+$/;

// Matches POSIX shell single-quoted strings, including the \' escape for a literal single-quote.
// Each \' between segments (e.g. '/a/b'\''c.txt') is treated as one escaped apostrophe.
const SingleQuotedRe = /('[^']*'(?:(?:\\'|'[^']*'))*)/g;

// Matches a path token that may contain backslash-escaped spaces (e.g. /foo/My\ Bar/x.txt).
// \p{L}\p{N} (not just ASCII) so CJK file names tokenize; fullwidth punctuation around a
// path (：（）。) stays outside the class and still terminates the token.
const EscapedSpaceRe = /[\p{L}\p{N}._~/+@-]+(?:\\ [\p{L}\p{N}._~/+@-]+)+/gu;

function unescapeBackslashSpaces(raw: string): string {
    return raw.replace(/\\ /g, " ");
}

// Parens are allowed inside tokens so "报告(1).pdf" works, but a paren that never balances
// within the token is prose punctuation wrapping the path — "(/tmp/x)然后" or "….xlsx（8" —
// so cut the token at the first unmatched open or close paren (ASCII and fullwidth).
function cutUnbalancedParens(raw: string): string {
    const openStack: number[] = [];
    const fullStack: number[] = [];
    for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        if (ch === "(") {
            openStack.push(i);
        } else if (ch === ")") {
            if (openStack.length === 0) return cutUnbalancedParens(raw.slice(0, i));
            openStack.pop();
        } else if (ch === "（") {
            fullStack.push(i);
        } else if (ch === "）") {
            if (fullStack.length === 0) return cutUnbalancedParens(raw.slice(0, i));
            fullStack.pop();
        }
    }
    if (openStack.length === 0 && fullStack.length === 0) return raw;
    return raw.slice(0, Math.min(...openStack, ...fullStack));
}

// A paren before the token's first slash glues leading prose to the path ("看（/tmp/x）"),
// so it can't be a filename char — cut there and let the caller rescan past it.
function cutParenBeforeSlash(raw: string): string {
    const slashIdx = raw.indexOf("/");
    if (slashIdx === -1) return raw;
    for (let i = 0; i < slashIdx; i++) {
        const ch = raw[i];
        if (ch === "(" || ch === ")" || ch === "（" || ch === "）") return raw.slice(0, i);
    }
    return raw;
}

// Decode a POSIX shell single-quoted expression (e.g. '/a/b'\''c.txt' → /a/b'c.txt).
// Splits on \' (the outside-of-quotes backslash-escape for a literal '), strips
// surrounding quotes from each segment, and rejoins with the literal apostrophe.
function decodeSingleQuoted(raw: string): string {
    return raw.split("\\'").map((seg) => seg.replace(/^'|'$/g, "")).join("'");
}

// PureDigitsRe matches tokens that are purely numeric (e.g. ls size column "1632").
// These are never filenames and skipping them avoids needless stat calls.
const PureDigitsRe = /^\d+$/;

// HasAlphanumRe ensures the token contains at least one letter or digit.
// Tokens consisting entirely of punctuation/symbols are not filenames.
const HasAlphanumRe = /[\p{L}\p{N}]/u;

// Determines whether a token is worth treating as a path/filename candidate.
// Bare names (no slash) need at least length 2 and must not be pure numbers or
// pure punctuation — those are almost never filenames and would trigger stat on
// every `ls -l` column (size, date fields, etc.).
function isCandidateToken(text: string): boolean {
    if (text.length <= 1) return false;
    if (PureDigitsRe.test(text)) return false;
    if (!HasAlphanumRe.test(text)) return false;
    return true;
}

export function tokenizeFilePaths(line: string): FilePathToken[] {
    // blank out URLs so their path-like segments aren't captured
    const masked = line.replace(/\w+:\/\/\S+/g, (m) => " ".repeat(m.length));

    const results: FilePathToken[] = [];

    // Track ranges consumed by pass-1/2 so pass-3 doesn't double-emit sub-tokens.
    const excludedRanges: Array<{ start: number; end: number }> = [];

    // Pass 1 — single-quoted paths (includes bare filenames with spaces, e.g. 'My Report.pdf')
    SingleQuotedRe.lastIndex = 0;
    let sq: RegExpExecArray | null;
    while ((sq = SingleQuotedRe.exec(masked)) !== null) {
        const raw = sq[0];
        const text = decodeSingleQuoted(raw);
        if (!isCandidateToken(text)) continue;
        excludedRanges.push({ start: sq.index, end: sq.index + raw.length });
        results.push({ text, startX: sq.index, length: raw.length });
    }

    // Pass 2 — backslash-escaped-space paths (includes bare filenames, e.g. My\ Report.pdf)
    EscapedSpaceRe.lastIndex = 0;
    let es: RegExpExecArray | null;
    while ((es = EscapedSpaceRe.exec(masked)) !== null) {
        const raw = es[0];
        const text = unescapeBackslashSpaces(raw);
        if (!isCandidateToken(text)) continue;
        excludedRanges.push({ start: es.index, end: es.index + raw.length });
        results.push({ text, startX: es.index, length: raw.length });
    }

    // Pass 3 — plain tokens (original logic), skipping positions covered by earlier passes.
    // Bare filenames (no slash) are now accepted as candidates and resolved via cwd+stat in
    // provideLinks — only the stat check prevents false positives.
    // first char excludes parens so "(/tmp/x)" tokenizes from the slash
    const tokenRe = /[\p{L}\p{N}._~/+@-][\p{L}\p{N}._~/+@()（）-]*/gu;
    let match: RegExpExecArray | null;

    while ((match = tokenRe.exec(masked)) !== null) {
        const start = match.index;
        const end = start + match[0].length;
        const excluded = excludedRanges.some((r) => start >= r.start && end <= r.end);
        if (excluded) continue;

        const raw = match[0];
        if (!isCandidateToken(raw)) continue;

        // Paren-cutting only applies when the token contains a slash (bare names have no parens to cut).
        let text: string;
        if (raw.includes("/")) {
            text = cutUnbalancedParens(cutParenBeforeSlash(raw));
            while (text.length > 0) {
                const m = text.match(TrailingPunct);
                if (!m) break;
                text = text.slice(0, text.length - m[0].length);
            }

            // rescan the clipped remainder — the path may start after the paren we cut at
            if (text.length < raw.length) {
                tokenRe.lastIndex = start + Math.max(text.length, 1);
            }

            if (text.length === 0 || !text.includes("/")) continue;
        } else {
            // bare filename — strip trailing punctuation only
            text = raw;
            while (text.length > 0) {
                const m = text.match(TrailingPunct);
                if (!m) break;
                text = text.slice(0, text.length - m[0].length);
            }
            if (text.length === 0 || !isCandidateToken(text)) continue;
        }

        results.push({
            text,
            startX: start,
            length: text.length,
        });
    }

    results.sort((a, b) => a.startX - b.startX);
    return results;
}

export function resolvePath(token: string, cwd: string): string | null {
    if (token.startsWith("/")) return token;
    if (token === "~" || token.startsWith("~/")) return token;
    if (cwd == null || cwd === "") return null;
    const base = cwd.replace(/\/+$/, "");
    return base + "/" + token;
}

const StatCache = new Map<string, { v: StatResult; ts: number }>();
const StatCacheTTL = 5000;
const MaxLogicalLineChars = 2048;
const MaxHardWrapJoinDepth = 3;
// Guard against stat storms on pathological lines (e.g. a line of 200 tokens).
// Bare-name expansion can produce many more candidates than slash-only mode did.
const MaxCandidatesPerLine = 64;

async function statCached(path: string, statPath: (p: string) => Promise<StatResult>): Promise<StatResult> {
    const now = Date.now();
    const cached = StatCache.get(path);
    if (cached != null && now - cached.ts < StatCacheTTL) return cached.v;
    const v = await statPath(path);
    StatCache.set(path, { v, ts: now });
    return v;
}

export function clearStatCache(): void {
    StatCache.clear();
}

// Result of a hard-wrap join attempt: segments keyed by the buffer row they occupy,
// each carrying the full resolved path so activate/hover can open the right file.
type HardWrapSegment = {
    rowNumber: number;
    // 0-based start column within the row's text (string index, not cell index)
    textStartX: number;
    // character count within this row's text
    textLength: number;
    resolvedPath: string;
    fullText: string;
};

// Return true when the last occupied cell of bufferLine is non-empty (not a space/NUL),
// which indicates the TUI wrote all the way to the terminal edge — a hard-wrap candidate.
// A wide (CJK) char at the very end leaves a width-0 trailing spacer cell (chars="") at
// position length-1; in that case check the preceding cell (the wide char body) instead.
function isRowFilledToEdge(line: BufferLineLike): boolean {
    if (line.length === 0) return false;
    const lastCell = line.getCell(line.length - 1);
    if (lastCell == null) return false;
    if (lastCell.getWidth() === 0 && lastCell.getChars() === "") {
        const prevCell = line.getCell(line.length - 2);
        if (prevCell == null) return false;
        const prevChars = prevCell.getChars();
        return prevChars !== "" && prevChars !== " ";
    }
    const chars = lastCell.getChars();
    return chars !== "" && chars !== " ";
}

function findPathSeparatorTailToken(lineText: string): FilePathToken | null {
    const trimmedLen = lineText.trimEnd().length;
    return (
        tokenizeFilePaths(lineText).find(
            (t) => t.text.includes("/") && t.text.endsWith("/") && t.startX + t.length >= trimmedLen
        ) ?? null
    );
}

export class FileLinkProvider implements ILinkProvider {
    private opts: FileLinkProviderOpts;

    constructor(opts: FileLinkProviderOpts) {
        this.opts = opts;
    }

    // Assemble the logical (unwrapped) line containing bufferLineNumber so paths that wrap
    // across rows tokenize as one string. Rows are trimRight'ed like the official addon;
    // mapStringIndexToBufferPos compensates for the early-wrapped wide char spacer.
    private collectLogicalLine(bufferLineNumber: number): { text: string; startLineNumber: number } {
        const getBufferLine = this.opts.getBufferLine!;
        const rows: string[] = [this.opts.getLineText(bufferLineNumber)];
        let startLineNumber = bufferLineNumber;
        let len = 0;
        while (startLineNumber > 1 && len < MaxLogicalLineChars) {
            const cur = getBufferLine(startLineNumber);
            if (cur == null || !cur.isWrapped) break;
            const text = this.opts.getLineText(startLineNumber - 1);
            startLineNumber--;
            len += text.length;
            rows.unshift(text);
        }
        let bottom = bufferLineNumber;
        len = 0;
        while (len < MaxLogicalLineChars) {
            const next = getBufferLine(bottom + 1);
            if (next == null || !next.isWrapped) break;
            const text = this.opts.getLineText(bottom + 1);
            bottom++;
            len += text.length;
            rows.push(text);
        }
        return { text: rows.join(""), startLineNumber };
    }

    // Try to join a tail token (one whose text ends at the row's last non-space character)
    // with tokens from subsequent rows that are NOT isWrapped continuations (hard-wrap case).
    // Returns segments for every participating row when a joined path stat-exists; null otherwise.
    // joined path takes priority over individual row paths so the user always gets the full file.
    private async tryHardWrapJoin(
        tailToken: FilePathToken,
        tailRowNumber: number,
        tailLineText: string
    ): Promise<HardWrapSegment[] | null> {
        const getBufferLine = this.opts.getBufferLine!;
        // A bare-name token (no slash) can never start a hard-wrapped path chain, so skip the
        // buffer-line reads entirely — otherwise every filename in an `ls` row triggers a join attempt.
        if (!tailToken.text.includes("/")) return null;
        const tailLine = getBufferLine(tailRowNumber);
        if (tailLine == null) return null;

        // Only attempt if the tail token reaches the very end of the line text
        // (token text ends exactly at or beyond the last non-space char).
        if (tailToken.startX + tailToken.length < tailLineText.trimEnd().length) return null;

        // Rows that visually hard-wrap must reach the terminal edge. A token ending in '/'
        // is an explicit path separator, so allow it to continue across an intentional newline.
        if (!tailToken.text.endsWith("/") && !isRowFilledToEdge(tailLine)) return null;

        const cwd = this.opts.getCwd();
        const segments: HardWrapSegment[] = [
            {
                rowNumber: tailRowNumber,
                textStartX: tailToken.startX,
                textLength: tailToken.length,
                resolvedPath: "", // filled in after join succeeds
                fullText: "",
            },
        ];

        let joinedText = tailToken.text;
        let currentRow = tailRowNumber;

        for (let depth = 0; depth < MaxHardWrapJoinDepth; depth++) {
            const nextRow = currentRow + 1;
            const nextBufLine = getBufferLine(nextRow);
            // Stop if next row doesn't exist or is itself a soft-wrap continuation
            // (soft-wrap is handled by collectLogicalLine; don't double-process).
            if (nextBufLine == null || nextBufLine.isWrapped) break;

            const nextLineText = this.opts.getLineText(nextRow);
            if (!nextLineText) break;

            // Grab the leading fragment from the next row's start.  The continuation
            // segment is often just a filename tail with no '/' (e.g. "12.html。"), so
            // tokenizeFilePaths (which requires a slash) would miss it.  Instead take
            // the run of non-whitespace chars at position 0 and strip trailing punctuation
            // the same way tokenizeFilePaths does, giving us the raw continuation text.
            const leadMatch = nextLineText.match(/^\S+/);
            if (leadMatch == null) break;
            let leadText = leadMatch[0];
            while (leadText.length > 0) {
                const m = leadText.match(TrailingPunct);
                if (!m) break;
                leadText = leadText.slice(0, leadText.length - m[0].length);
            }
            if (leadText.length === 0) break;
            const leadToken = { startX: 0, length: leadText.length, text: leadText };

            const candidate = joinedText + leadToken.text;
            // Skip stat if candidate has no slash — it can't be a path.
            if (!candidate.includes("/")) break;

            const resolved = resolvePath(candidate, cwd);
            if (resolved == null) break;

            const stat = await statCached(resolved, this.opts.statPath);
            if (stat.exists) {
                // Fill in the resolved path for all segments collected so far.
                segments.push({
                    rowNumber: nextRow,
                    textStartX: leadToken.startX,
                    textLength: leadToken.length,
                    resolvedPath: resolved,
                    fullText: candidate,
                });
                for (const seg of segments) {
                    seg.resolvedPath = resolved;
                    seg.fullText = candidate;
                }
                return segments;
            }

            // joined path doesn't exist yet — keep extending if this row is also full.
            joinedText = candidate;
            segments.push({
                rowNumber: nextRow,
                textStartX: leadToken.startX,
                textLength: leadToken.length,
                resolvedPath: "",
                fullText: "",
            });
            currentRow = nextRow;

            // Stop extending if this row wasn't filled to the edge and it didn't leave an
            // explicit path separator for the following row.
            if (!leadToken.text.endsWith("/") && !isRowFilledToEdge(nextBufLine)) break;
        }

        return null;
    }

    // Build an ILink for a hard-wrap segment. The range covers only this row's portion of
    // the path, but activate/hover always reference the full resolved path.
    private buildHardWrapLink(seg: HardWrapSegment, getBufferLine: (n: number) => BufferLineLike | undefined): ILink | null {
        let start: BufferPos = { y: seg.rowNumber, x: seg.textStartX };
        let end: BufferPos = { y: seg.rowNumber, x: seg.textStartX + seg.textLength };

        const s = mapStringIndexToBufferPos(getBufferLine, seg.rowNumber, 0, seg.textStartX);
        const e = s != null ? mapStringIndexToBufferPos(getBufferLine, s.y, s.x, seg.textLength) : null;
        if (s == null || e == null) return null;
        start = s;
        end =
            e.x === 0 && e.y > s.y
                ? { y: e.y - 1, x: getBufferLine(e.y - 1)?.length ?? seg.textStartX + seg.textLength }
                : e;

        const resolved = seg.resolvedPath;
        const fullText = seg.fullText;
        return {
            range: {
                start: { x: start.x + 1, y: start.y },
                end: { x: end.x, y: end.y },
            },
            text: fullText,
            activate: (e: MouseEvent) => {
                const trigger = PLATFORM === PlatformMacOS ? e.metaKey : e.ctrlKey;
                if (trigger) this.opts.openPath(resolved);
            },
            hover: (e: MouseEvent) => {
                this.opts.onHover(resolved, e.clientX, e.clientY);
            },
            leave: () => {
                this.opts.onLeave();
            },
        };
    }

    provideLinks(bufferLineNumber: number, callback: (links: ILink[] | undefined) => void): void {
        const getBufferLine = this.opts.getBufferLine;
        let lineText: string;
        let startLineNumber = bufferLineNumber;
        if (getBufferLine != null) {
            const logical = this.collectLogicalLine(bufferLineNumber);
            lineText = logical.text;
            startLineNumber = logical.startLineNumber;
        } else {
            lineText = this.opts.getLineText(bufferLineNumber);
        }
        if (!lineText) {
            callback(undefined);
            return;
        }

        const tokens = tokenizeFilePaths(lineText);

        const cwd = this.opts.getCwd();

        // Whether the current hover row is a hard-wrap continuation of the row above.
        // In that case we attempt an upward join: look at the previous (filled) row's tail token.
        // bufferLineNumber must be > 1 — row 1 can never be a continuation.
        // This is computed before the early-return on empty tokens because a continuation row
        // may contain no '/' on its own (e.g. "12.html" is the tail of a path from the row above)
        // yet still needs to participate in the upward join.
        const isHardWrapContinuation = (() => {
            if (getBufferLine == null || bufferLineNumber <= 1) return false;
            const curLine = getBufferLine(bufferLineNumber);
            if (curLine == null || curLine.isWrapped) return false;
            const prevLine = getBufferLine(bufferLineNumber - 1);
            if (prevLine == null || prevLine.isWrapped) return false;
            const prevLineText = this.opts.getLineText(bufferLineNumber - 1);
            if (findPathSeparatorTailToken(prevLineText) != null) return true;
            if (!isRowFilledToEdge(prevLine)) return false;
            // Walk upward through consecutive filled rows to confirm that somewhere in the
            // chain there is a row containing a '/' — otherwise the filled rows are just
            // ordinary full-width content unrelated to any path.
            // Must check for slash-containing tokens only: bare-name tokens (no '/') are now
            // emitted by tokenizeFilePaths but cannot anchor a hard-wrap path chain.
            let checkRow = bufferLineNumber - 1;
            for (let i = 0; i <= MaxHardWrapJoinDepth; i++) {
                const txt = this.opts.getLineText(checkRow);
                if (txt && tokenizeFilePaths(txt).some((t) => t.text.includes("/"))) return true;
                if (checkRow <= 1) break;
                const above = getBufferLine(checkRow - 1);
                if (above == null || above.isWrapped || !isRowFilledToEdge(above)) break;
                checkRow--;
            }
            return false;
        })();

        if (tokens.length === 0 && !isHardWrapContinuation) {
            callback(undefined);
            return;
        }

        const candidates: Array<{ token: FilePathToken; resolved: string }> = [];

        for (const token of tokens) {
            if (candidates.length >= MaxCandidatesPerLine) break;
            const resolved = resolvePath(token.text, cwd);
            if (resolved == null) continue;
            candidates.push({ token, resolved });
        }

        if (candidates.length === 0 && !isHardWrapContinuation) {
            callback(undefined);
            return;
        }

        Promise.all(
            candidates.map(async (c) => {
                const stat = await statCached(c.resolved, this.opts.statPath);
                return { ...c, exists: stat.exists };
            })
        ).then(async (results) => {
            const links: ILink[] = [];
            const hardWrapHit = new Set<typeof results[number]>();

            // --- Downward hard-wrap join (hover is on the truncated row) ---
            // Only attempt for tokens whose own path does NOT exist — if a token's path
            // already exists on its own, joining with the next row would produce a false
            // combined path (e.g. "docs/a.md" + "docs/b.md" → "docs/a.mddocs/b.md").
            if (getBufferLine != null && !isHardWrapContinuation) {
                for (const c of results) {
                    if (c.exists && !c.token.text.endsWith("/")) continue; // token exists alone; no join needed
                    const { token } = c;
                    // Only attempt join from tokens on the current physical row (single-row
                    // logical lines: startLineNumber === bufferLineNumber).
                    if (startLineNumber !== bufferLineNumber) continue;
                    const rowLineText = this.opts.getLineText(bufferLineNumber);
                    const segments = await this.tryHardWrapJoin(token, bufferLineNumber, rowLineText);
                    if (segments == null) continue;
                    const seg = segments.find((s) => s.rowNumber === bufferLineNumber);
                    if (seg == null) continue;
                    const hwLink = this.buildHardWrapLink(seg, getBufferLine);
                    if (hwLink != null) links.push(hwLink);
                    hardWrapHit.add(c);
                }
            }

            // --- Normal links for tokens whose path exists on its own ---
            // Skip tokens already handled by hard-wrap join above (joined path takes priority).
            for (const r of results) {
                if (!r.exists) continue;
                if (hardWrapHit.has(r)) continue;

                const { token, resolved } = r;
                let start: BufferPos = { y: bufferLineNumber, x: token.startX };
                let end: BufferPos = { y: bufferLineNumber, x: token.startX + token.length };
                if (getBufferLine != null) {
                    const s = mapStringIndexToBufferPos(getBufferLine, startLineNumber, 0, token.startX);
                    const e = s != null ? mapStringIndexToBufferPos(getBufferLine, s.y, s.x, token.length) : null;
                    if (s == null || e == null) continue;
                    start = s;
                    // an exclusive end on col 0 of the next row means the token exactly
                    // filled the previous row — keep the range anchored on that row
                    end =
                        e.x === 0 && e.y > s.y
                            ? { y: e.y - 1, x: getBufferLine(e.y - 1)?.length ?? token.startX + token.length }
                            : e;
                }
                const link: ILink = {
                    range: {
                        start: { x: start.x + 1, y: start.y },
                        end: { x: end.x, y: end.y },
                    },
                    text: token.text,
                    activate: (e: MouseEvent) => {
                        const trigger = PLATFORM === PlatformMacOS ? e.metaKey : e.ctrlKey;
                        if (trigger) this.opts.openPath(resolved);
                    },
                    hover: (e: MouseEvent) => {
                        this.opts.onHover(resolved, e.clientX, e.clientY);
                    },
                    leave: () => {
                        this.opts.onLeave();
                    },
                };
                links.push(link);
            }

            // --- Hard-wrap upward join: hover row is a continuation of a filled row above ---
            // Walk upward until we find the anchor row — the topmost row in the hard-wrap
            // chain that contains a token with a '/' (the start of the path).  Then re-run
            // the downward join from that anchor to produce segments for all rows including
            // the current hover row.  This handles multi-row chains (row2 may also be a
            // slash-free suffix of a path that started on row1).
            if (isHardWrapContinuation && getBufferLine != null) {
                // Walk upward to find the anchor row: highest row in the consecutive
                // filled-to-edge chain that has a token containing '/'.
                // Start at bufferLineNumber-1 and move up only while the current candidate
                // has no token — the first row with a token is the anchor.
                let anchorRow = bufferLineNumber - 1;
                while (anchorRow > 1) {
                    const anchorText = this.opts.getLineText(anchorRow);
                    // Only slash-containing tokens anchor a hard-wrap chain; bare-name tokens don't.
                    if (tokenizeFilePaths(anchorText).some((t) => t.text.includes("/"))) break;
                    const aboveLine = getBufferLine(anchorRow - 1);
                    if (aboveLine == null || aboveLine.isWrapped || !isRowFilledToEdge(aboveLine)) break;
                    anchorRow--;
                }

                const anchorLineText = this.opts.getLineText(anchorRow);
                const anchorTokens = tokenizeFilePaths(anchorLineText);
                const trimmedAnchorLen = anchorLineText.trimEnd().length;
                // The tail token on the anchor row reaches to the end of its text.
                // Only slash-containing tokens can be the hard-wrap path anchor.
                const anchorTailToken = anchorTokens.find(
                    (t) => t.text.includes("/") && t.startX + t.length >= trimmedAnchorLen
                );

                if (anchorTailToken != null) {
                    const segments = await this.tryHardWrapJoin(anchorTailToken, anchorRow, anchorLineText);
                    if (segments != null) {
                        const seg = segments.find((s) => s.rowNumber === bufferLineNumber);
                        if (seg != null) {
                            // Joined path takes priority: remove any normal link already emitted
                            // for the current row (e.g. a standalone "12.html" that happens to exist)
                            // and replace it with the full joined path link.
                            const existingIdx = links.findIndex((l) => l.range.start.y === bufferLineNumber);
                            const hwLink = this.buildHardWrapLink(seg, getBufferLine);
                            if (hwLink != null) {
                                if (existingIdx >= 0) {
                                    links[existingIdx] = hwLink;
                                } else {
                                    links.push(hwLink);
                                }
                            }
                        }
                    }
                }
            }

            callback(links.length > 0 ? links : undefined);
        });
    }
}
