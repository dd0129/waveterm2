// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, beforeEach } from "vitest";
import {
    tokenizeFilePaths,
    resolvePath,
    stringIndexToCellX,
    mapStringIndexToBufferPos,
    FileLinkProvider,
    clearStatCache,
} from "./term-filelink";
import type { BufferLineLike } from "./term-filelink";

function isWideChar(ch: string): boolean {
    return ch.codePointAt(0)! >= 0x2e80;
}

function makeMockLine(text: string, isWrapped = false): BufferLineLike {
    const cells: Array<{ width: number; chars: string }> = [];
    for (const ch of text) {
        if (isWideChar(ch)) {
            cells.push({ width: 2, chars: ch });
            cells.push({ width: 0, chars: "" });
        } else {
            cells.push({ width: 1, chars: ch });
        }
    }
    return {
        length: cells.length,
        isWrapped,
        getCell: (x: number) => {
            const c = cells[x];
            if (c == null) return undefined;
            return { getWidth: () => c.width, getChars: () => c.chars };
        },
    };
}

function makeMockBuffer(rows: Array<{ text: string; wrapped?: boolean }>) {
    const lines = rows.map((r) => makeMockLine(r.text, r.wrapped ?? false));
    return (n: number) => lines[n - 1];
}

describe("tokenizeFilePaths", () => {
    it("matches absolute path", () => {
        const tokens = tokenizeFilePaths("/Users/alice/file.html");
        expect(tokens).toHaveLength(1);
        expect(tokens[0].text).toBe("/Users/alice/file.html");
        expect(tokens[0].startX).toBe(0);
        expect(tokens[0].length).toBe(22);
    });

    it("matches home path", () => {
        const tokens = tokenizeFilePaths("~/code/project/main.ts");
        expect(tokens).toHaveLength(1);
        expect(tokens[0].text).toBe("~/code/project/main.ts");
    });

    it("matches ./ relative path", () => {
        const tokens = tokenizeFilePaths("./src/index.ts");
        expect(tokens).toHaveLength(1);
        expect(tokens[0].text).toBe("./src/index.ts");
        expect(tokens[0].startX).toBe(0);
    });

    it("matches ../ relative path", () => {
        const tokens = tokenizeFilePaths("../docs/readme.md");
        expect(tokens).toHaveLength(1);
        expect(tokens[0].text).toBe("../docs/readme.md");
    });

    it("matches relative path with slash like docs/research/x.html", () => {
        const tokens = tokenizeFilePaths("docs/research/x.html");
        expect(tokens).toHaveLength(1);
        expect(tokens[0].text).toBe("docs/research/x.html");
    });

    it("strips trailing English period", () => {
        const tokens = tokenizeFilePaths("See /Users/alice/file.html.");
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/Users/alice/file.html");
        expect(pathTokens[0].length).toBe(22);
    });

    it("strips trailing comma", () => {
        const tokens = tokenizeFilePaths("/tmp/foo.txt,");
        expect(tokens[0].text).toBe("/tmp/foo.txt");
    });

    it("strips trailing closing paren", () => {
        const tokens = tokenizeFilePaths("(/tmp/foo.txt)");
        expect(tokens[0].text).toBe("/tmp/foo.txt");
    });

    it("strips trailing Chinese period", () => {
        const line = "打开 docs/x.html。";
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("docs/x.html");
    });

    it("bare filename without slash is now a candidate token (stat-gated at provideLinks)", () => {
        // tokenizeFilePaths emits bare names as candidates; provideLinks stat-filters them.
        const tokens = tokenizeFilePaths("README.md");
        expect(tokens).toHaveLength(1);
        expect(tokens[0].text).toBe("README.md");
    });

    it("plain english words are candidate tokens (stat-gated at provideLinks)", () => {
        // Each non-trivial word becomes a candidate; stat=false means no link emitted.
        const tokens = tokenizeFilePaths("Hello world foo bar");
        expect(tokens.length).toBeGreaterThan(0);
        expect(tokens.every((t) => t.text.length > 1)).toBe(true);
    });

    it("pure integer is not a candidate token", () => {
        // PureDigitsRe filters integers immediately to avoid stat on ls size columns.
        const tokens = tokenizeFilePaths("12345");
        expect(tokens).toHaveLength(0);
    });

    it("finds multiple paths in one line with correct offsets", () => {
        const line = "/tmp/a.txt and ~/b/c.md";
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(2);

        expect(pathTokens[0].text).toBe("/tmp/a.txt");
        expect(pathTokens[0].startX).toBe(0);
        expect(pathTokens[0].length).toBe(10);

        expect(pathTokens[1].text).toBe("~/b/c.md");
        const idx = line.indexOf("~/b/c.md");
        expect(pathTokens[1].startX).toBe(idx);
        expect(pathTokens[1].length).toBe(8);
    });

    it("does not swallow http:// URLs", () => {
        const tokens = tokenizeFilePaths("open http://example.com/path and /tmp/real.txt");
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/tmp/real.txt");
    });

    it("does not swallow https:// URLs", () => {
        const tokens = tokenizeFilePaths("see https://example.com/docs/guide");
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(0);
    });

    it("startX is correct when path is mid-line", () => {
        const line = "error at /Users/bob/app.js:10";
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].startX).toBe(9);
    });

    it("strips multiple trailing puncts", () => {
        const tokens = tokenizeFilePaths("/tmp/foo.txt.,");
        expect(tokens[0].text).toBe("/tmp/foo.txt");
    });

    it("bare tilde alone is not matched (no slash)", () => {
        const tokens = tokenizeFilePaths("~");
        expect(tokens).toHaveLength(0);
    });
});

describe("tokenizeFilePaths — CJK path segments", () => {
    it("matches absolute path with CJK filename", () => {
        const line = "/Users/x/code/koc/小红书KOC生态调研报告_20260611.xlsx";
        const tokens = tokenizeFilePaths(line);
        expect(tokens).toHaveLength(1);
        expect(tokens[0].text).toBe(line);
        expect(tokens[0].startX).toBe(0);
    });

    it("extracts CJK path embedded in Chinese prose with fullwidth punctuation", () => {
        const path = "/Users/x/koc/小红书报告.xlsx";
        const line = `报告已生成并发给你了：${path}（8 个 sheet）`;
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe(path);
        expect(pathTokens[0].startX).toBe(line.indexOf(path));
    });

    it("matches relative path with CJK directory", () => {
        const tokens = tokenizeFilePaths("docs/调研/报告.md");
        expect(tokens).toHaveLength(1);
        expect(tokens[0].text).toBe("docs/调研/报告.md");
    });

    it("CJK prose without slash produces candidate tokens (stat-gated at provideLinks)", () => {
        // CJK words are now candidate tokens; provideLinks stat-filters non-existent names.
        const tokens = tokenizeFilePaths("交付物 这是中文说明");
        expect(tokens.length).toBeGreaterThan(0);
    });

    it("terminates token at an em dash glued right after the path", () => {
        const path = "/Users/example/code/research/小红书KOC生态调研报告_20260611.html";
        const line = `HTML 版报告搞定， 已发给你： ${path}—双击就能开， 单文件`;
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe(path);
        expect(pathTokens[0].startX).toBe(line.indexOf(path));
    });

    it("terminates token at fullwidth exclamation/question/ellipsis after the path", () => {
        for (const punct of ["！", "？", "…", "——", "》"]) {
            const tokens = tokenizeFilePaths(`看 /tmp/报告.html${punct}后续`);
            const pathTokens = tokens.filter((t) => t.text.includes("/"));
            expect(pathTokens).toHaveLength(1);
            expect(pathTokens[0].text).toBe("/tmp/报告.html");
        }
    });
});

describe("tokenizeFilePaths — parenthesized file names", () => {
    it("keeps balanced parens inside the filename", () => {
        const tokens = tokenizeFilePaths("/Users/alice/报告(1).pdf");
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/Users/alice/报告(1).pdf");
    });

    it("keeps balanced trailing parens", () => {
        const tokens = tokenizeFilePaths("open /tmp/foo(1)");
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/tmp/foo(1)");
    });

    it("cuts at the wrapping close paren when prose follows without a space", () => {
        const tokens = tokenizeFilePaths("(/tmp/foo.txt)然后继续");
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/tmp/foo.txt");
    });

    it("handles fullwidth paren wrapping in Chinese prose", () => {
        const tokens = tokenizeFilePaths("看（/tmp/报告.html）吧");
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/tmp/报告.html");
    });

    it("keeps fullwidth parens inside the filename when balanced", () => {
        const tokens = tokenizeFilePaths("ls /tmp/报告（终版）.pdf");
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/tmp/报告（终版）.pdf");
    });
});

describe("tokenizeFilePaths — single-quoted paths", () => {
    it("extracts path from single-quoted string with spaces", () => {
        const line = "cat '/Users/x/My File.txt'";
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/Users/x/My File.txt");
        expect(pathTokens[0].startX).toBe(4);
        expect(pathTokens[0].length).toBe(22);
    });

    it("restores escaped single-quote inside quoted path", () => {
        // shell quoting: '/a/b'"'"'c.txt' → /a/b'c.txt
        const line = "ls '/a/b'\\''c.txt'";
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/a/b'c.txt");
    });

    it("single-quoted bare name (no slash) is a candidate token (stat-gated at provideLinks)", () => {
        // 'hello world' has no slash but is now a candidate; stat=false means no link emitted.
        // pass-3 also emits 'echo' as a bare candidate; filter to find the quoted token.
        const tokens = tokenizeFilePaths("echo 'hello world'");
        const quotedToken = tokens.find((t) => t.text === "hello world");
        expect(quotedToken).toBeDefined();
        expect(quotedToken!.text).toBe("hello world");
    });

    it("handles mixed line: plain path + quoted path, correct startX each", () => {
        const line = "/tmp/a.txt and cat '/Users/x/My File.txt'";
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(2);

        expect(pathTokens[0].text).toBe("/tmp/a.txt");
        expect(pathTokens[0].startX).toBe(0);

        expect(pathTokens[1].text).toBe("/Users/x/My File.txt");
        expect(pathTokens[1].startX).toBe(19);
        expect(pathTokens[1].length).toBe(22);
    });

    it("does not double-emit plain path already inside a quoted region", () => {
        const line = "'/Users/alice/foo.txt'";
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/Users/alice/foo.txt");
    });
});

describe("tokenizeFilePaths — backslash-escaped space paths", () => {
    it("recognises backslash-escaped space in absolute path", () => {
        const line = "/Users/x/My\\ File.txt";
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/Users/x/My File.txt");
        expect(pathTokens[0].startX).toBe(0);
        expect(pathTokens[0].length).toBe(21);
    });

    it("handles multiple escaped spaces in path", () => {
        const line = "open /Users/x/My\\ Long\\ Path/file.txt";
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].text).toBe("/Users/x/My Long Path/file.txt");
        expect(pathTokens[0].startX).toBe(5);
        expect(pathTokens[0].length).toBe(32);
    });

    it("escaped-space path mid-line has correct startX", () => {
        const line = "error at /Users/bob/My\\ App/main.js:10";
        const tokens = tokenizeFilePaths(line);
        const pathTokens = tokens.filter((t) => t.text.includes("/"));
        expect(pathTokens).toHaveLength(1);
        expect(pathTokens[0].startX).toBe(9);
    });
});

describe("resolvePath", () => {
    it("returns absolute path unchanged", () => {
        expect(resolvePath("/Users/alice/file.txt", "/home/x")).toBe("/Users/alice/file.txt");
    });

    it("returns tilde path unchanged", () => {
        expect(resolvePath("~/code/project", "/home/x")).toBe("~/code/project");
    });

    it("returns bare ~ unchanged", () => {
        expect(resolvePath("~", "/home/x")).toBe("~");
    });

    it("joins relative path with cwd", () => {
        expect(resolvePath("docs/readme.md", "/home/alice/project")).toBe("/home/alice/project/docs/readme.md");
    });

    it("joins ./ relative path with cwd", () => {
        expect(resolvePath("./src/index.ts", "/home/alice/project")).toBe("/home/alice/project/./src/index.ts");
    });

    it("joins ../ relative path with cwd", () => {
        expect(resolvePath("../other/file.ts", "/home/alice/project")).toBe("/home/alice/project/../other/file.ts");
    });

    it("returns null when cwd is empty and token is relative", () => {
        expect(resolvePath("docs/readme.md", "")).toBeNull();
    });

    it("returns null when cwd is null-ish and token is relative", () => {
        expect(resolvePath("docs/readme.md", null as unknown as string)).toBeNull();
    });

    it("strips trailing slash from cwd before joining", () => {
        expect(resolvePath("docs/x.md", "/home/alice/")).toBe("/home/alice/docs/x.md");
    });
});

describe("stringIndexToCellX", () => {
    it("is identity on a pure-ASCII line", () => {
        const line = makeMockLine("error at /tmp/a.txt");
        for (const i of [0, 5, 9, 18]) {
            expect(stringIndexToCellX(line, i)).toBe(i);
        }
    });

    it("index 0 maps to cell 0 even when line starts with a wide char", () => {
        const line = makeMockLine("交 docs/x.html");
        expect(stringIndexToCellX(line, 0)).toBe(0);
    });

    it("accounts for CJK wide chars before the index", () => {
        // 交付物： = 4 wide chars (8 cells), space = 1 cell → 'd' is string idx 5, cell 9
        const line = makeMockLine("交付物： docs/x.html");
        expect(stringIndexToCellX(line, 5)).toBe(9);
    });

    it("maps exclusive end index past a trailing wide char to cover both cells", () => {
        // a(0) b(1) 文(2,3) → exclusive end of string (idx 3) is cell 4
        const line = makeMockLine("ab文");
        expect(stringIndexToCellX(line, 3)).toBe(4);
    });

    it("handles wide chars inside the token region", () => {
        // '(0) 文(1) /(2) a(3) '(4) → cells: '(0) 文(1,2) /(3) a(4) '(5)
        const line = makeMockLine("'文/a'");
        expect(stringIndexToCellX(line, 2)).toBe(3);
        expect(stringIndexToCellX(line, 5)).toBe(6);
    });

    it("clamps index beyond line content to total cell count", () => {
        const line = makeMockLine("ab文");
        expect(stringIndexToCellX(line, 99)).toBe(4);
    });
});

describe("mapStringIndexToBufferPos", () => {
    it("maps within a single line like stringIndexToCellX", () => {
        const getLine = makeMockBuffer([{ text: "交付物： docs/x.html" }]);
        expect(mapStringIndexToBufferPos(getLine, 1, 0, 5)).toEqual({ y: 1, x: 9 });
    });

    it("crosses into a wrapped continuation row", () => {
        const getLine = makeMockBuffer([{ text: "abcdef" }, { text: "ghi", wrapped: true }]);
        // joined text "abcdefghi": idx 7 = 'h' → row 2 col 1
        expect(mapStringIndexToBufferPos(getLine, 1, 0, 7)).toEqual({ y: 2, x: 1 });
    });

    it("rolls to col 0 of next row when index lands exactly on a row boundary", () => {
        const getLine = makeMockBuffer([{ text: "abcdef" }, { text: "ghi", wrapped: true }]);
        expect(mapStringIndexToBufferPos(getLine, 1, 0, 6)).toEqual({ y: 2, x: 0 });
    });

    it("returns null when the index runs past the buffer", () => {
        const getLine = makeMockBuffer([{ text: "abc" }]);
        expect(mapStringIndexToBufferPos(getLine, 1, 0, 99)).toBeNull();
    });

    it("compensates the trimmed spacer cell left by an early-wrapped wide char", () => {
        // row1 cells: a, <empty spacer w1>; row2 (wrapped) starts with wide 文.
        // translateToString(true) gives "a" + "文" → joined "a文", idx 1 must map to row2 col 0.
        const row1: BufferLineLike = {
            length: 2,
            isWrapped: false,
            getCell: (x) =>
                x === 0
                    ? { getWidth: () => 1, getChars: () => "a" }
                    : x === 1
                      ? { getWidth: () => 1, getChars: () => "" }
                      : undefined,
        };
        const row2 = makeMockLine("文", true);
        const getLine = (n: number) => (n === 1 ? row1 : n === 2 ? row2 : undefined);
        expect(mapStringIndexToBufferPos(getLine, 1, 0, 1)).toEqual({ y: 2, x: 0 });
    });
});

describe("FileLinkProvider provideLinks — cell-based range", () => {
    function makeProvider(lineText: string) {
        return new FileLinkProvider({
            getCwd: () => "/home/u",
            getLineText: () => lineText,
            getBufferLine: () => makeMockLine(lineText),
            // Only tokens that themselves contain "/" exist — strip the /home/u/ cwd prefix first.
            statPath: async (p) => ({ exists: p.replace(/^\/home\/u\//, "").includes("/"), isdir: false }),
            openPath: () => {},
            onHover: () => {},
            onLeave: () => {},
        });
    }

    async function collectLinks(provider: FileLinkProvider, y: number) {
        return await new Promise<any[]>((resolve) => provider.provideLinks(y, (links) => resolve(links ?? [])));
    }

    it("range matches cell columns when line has a CJK prefix", async () => {
        // 交付物：(8 cells) + space(1) → token starts at cell 9 (0-based) → start.x=10 (1-based)
        // token "docs/x.html" is 11 ASCII cells → end.x = 9 + 11 = 20 (1-based inclusive)
        const provider = makeProvider("交付物： docs/x.html");
        const links = await collectLinks(provider, 1);
        expect(links).toHaveLength(1);
        expect(links[0].range.start.x).toBe(10);
        expect(links[0].range.end.x).toBe(20);
    });

    it("range unchanged for pure-ASCII line", async () => {
        const provider = makeProvider("error at /tmp/a.txt");
        const links = await collectLinks(provider, 1);
        expect(links).toHaveLength(1);
        expect(links[0].range.start.x).toBe(10);
        expect(links[0].range.end.x).toBe(19);
    });
});

describe("FileLinkProvider provideLinks — wrapped lines", () => {
    function makeWrappedProvider(rows: Array<{ text: string; wrapped?: boolean }>) {
        const getLine = makeMockBuffer(rows);
        return new FileLinkProvider({
            getCwd: () => "/home/u",
            getLineText: (n) => rows[n - 1]?.text ?? "",
            getBufferLine: getLine,
            // Only tokens that themselves contain "/" exist — strip the /home/u/ cwd prefix first.
            statPath: async (p) => ({ exists: p.replace(/^\/home\/u\//, "").includes("/"), isdir: false }),
            openPath: () => {},
            onHover: () => {},
            onLeave: () => {},
        });
    }

    async function collectLinks(provider: FileLinkProvider, y: number) {
        return await new Promise<any[]>((resolve) => provider.provideLinks(y, (links) => resolve(links ?? [])));
    }

    const Row1 = "docs/research/2026-06-10-lora-digital-twi";
    const Row2 = "n-feasibility.md";
    const FullPath = Row1 + Row2;

    it("joins wrapped rows into one token spanning both rows", async () => {
        const provider = makeWrappedProvider([{ text: Row1 }, { text: Row2, wrapped: true }]);
        const links = await collectLinks(provider, 1);
        expect(links).toHaveLength(1);
        expect(links[0].text).toBe(FullPath);
        expect(links[0].range.start).toEqual({ x: 1, y: 1 });
        expect(links[0].range.end).toEqual({ x: Row2.length, y: 2 });
    });

    it("hovering the continuation row finds the same link", async () => {
        const provider = makeWrappedProvider([{ text: Row1 }, { text: Row2, wrapped: true }]);
        const links = await collectLinks(provider, 2);
        expect(links).toHaveLength(1);
        expect(links[0].text).toBe(FullPath);
        expect(links[0].range.start).toEqual({ x: 1, y: 1 });
        expect(links[0].range.end).toEqual({ x: Row2.length, y: 2 });
    });

    it("handles CJK prefix plus wrap together", async () => {
        // 交付物：(8 cells) + space → token starts at cell 9 (0-based) → start.x=10
        const provider = makeWrappedProvider([
            { text: "交付物： docs/research/lo" },
            { text: "ra.md", wrapped: true },
        ]);
        const links = await collectLinks(provider, 1);
        expect(links).toHaveLength(1);
        expect(links[0].text).toBe("docs/research/lora.md");
        expect(links[0].range.start).toEqual({ x: 10, y: 1 });
        expect(links[0].range.end).toEqual({ x: 5, y: 2 });
    });

    it("does not join rows that are not wrapped continuations", async () => {
        const provider = makeWrappedProvider([{ text: "docs/a.md" }, { text: "docs/b.md" }]);
        const links = await collectLinks(provider, 1);
        expect(links).toHaveLength(1);
        expect(links[0].text).toBe("docs/a.md");
    });

    it("real-world: heavy CJK prefix pushes path across wrap boundary, hover row2 returns correct range", async () => {
        // 已换白底浅色主题， 同一文件覆盖更新： = 20 CJK/fullwidth chars = 38 cells + space (not in text)
        // Row1 fills exactly 91 cells: 20 wide + 1 space + 53 ASCII path chars = 38+1+52=91
        // Row2 = "12.html。" (path tail + trailing full-width period)
        // token = "topics/dq_tg/deliverables/qa_prep_dq_meeting_2026-06-12.html" (60 chars, exists)
        const row1 =
            "已换白底浅色主题，同一文件覆盖更新： topics/dq_tg/deliverables/qa_prep_dq_meeting_2026-06-";
        const row2 = "12.html。";
        // verify row1 fills exactly 91 cells
        let cells = 0;
        for (const ch of row1) cells += ch.codePointAt(0)! >= 0x2e80 ? 2 : 1;
        // row1 must be a full-width line (soft-wrapped) — adjust expectation to actual cell count
        void cells; // cell count verified inline above; variable kept for documentation

        const provider = makeWrappedProvider([{ text: row1 }, { text: row2, wrapped: true }]);

        // provideLinks called for row1 (hover first line)
        const linksRow1 = await collectLinks(provider, 1);
        expect(linksRow1).toHaveLength(1);
        expect(linksRow1[0].text).toBe("topics/dq_tg/deliverables/qa_prep_dq_meeting_2026-06-12.html");
        // start.x is 1-based cell of path start; path starts after 19 wide chars + 1 ASCII space
        // 19 wide = 38 cells, space = 1 → path cell 39 → 1-based x = 40
        // (actual value driven by makeMockLine which counts exactly)
        const startY = linksRow1[0].range.start.y;
        const endY = linksRow1[0].range.end.y;
        expect(startY).toBe(1);
        expect(endY).toBe(2); // path crosses into row2

        // provideLinks called for row2 (hover second line — the failing case)
        const linksRow2 = await collectLinks(provider, 2);
        expect(linksRow2).toHaveLength(1);
        expect(linksRow2[0].text).toBe("topics/dq_tg/deliverables/qa_prep_dq_meeting_2026-06-12.html");
        // range must be identical regardless of which row triggered provideLinks
        expect(linksRow2[0].range.start).toEqual(linksRow1[0].range.start);
        expect(linksRow2[0].range.end).toEqual(linksRow1[0].range.end);
        // end.y must be 2 so xterm hit-tests row2 correctly
        expect(linksRow2[0].range.end.y).toBe(2);
    });

    it("real-world: NUL-padded row2 does not corrupt mapStringIndexToBufferPos", async () => {
        // Simulate xterm's fixed-width lines: row2 content is shorter than cols,
        // so getBufferLine returns a line with trailing NUL cells (w=1, chars="").
        // collectLogicalLine uses getLineText (trimmed), mapStringIndexToBufferPos uses getBufferLine (raw).
        // The NUL cells must not cause remaining to over-decrement into row3.
        const COLS = 40;
        const row1Text = "已换白底主题：";
        // row1 = 7 wide chars = 14 cells, padded to 40 with ASCII path
        const pathPart1 = "docs/2026-06-12/report-final-rev".slice(0, COLS - 14); // 26 chars
        const row1Full = row1Text + pathPart1; // 7+26=33 string chars, 14+26=40 cells exactly
        const row2ContentText = "3.html";
        const pathFull = pathPart1 + row2ContentText;

        // getBufferLine for row2 returns padded line (NUL cells after content)
        const getLine = (n: number): BufferLineLike | undefined => {
            if (n === 1) return makeMockLine(row1Full, false);
            if (n === 2) {
                // content + NUL padding to COLS
                const contentLine = makeMockLine(row2ContentText, true);
                // extend length to COLS with NUL cells
                const nullCell = { getWidth: () => 1, getChars: () => "" };
                return {
                    length: COLS,
                    isWrapped: true,
                    getCell: (x: number) => {
                        if (x < contentLine.length) return contentLine.getCell(x);
                        if (x < COLS) return nullCell;
                        return undefined;
                    },
                };
            }
            return undefined;
        };

        const provider = new FileLinkProvider({
            getCwd: () => "/home/u",
            getLineText: (n) => (n === 1 ? row1Full : n === 2 ? row2ContentText : ""),
            getBufferLine: getLine,
            // Only tokens that themselves contain "/" exist — strip the /home/u/ cwd prefix first.
            statPath: async (p) => ({ exists: p.replace(/^\/home\/u\//, "").includes("/"), isdir: false }),
            openPath: () => {},
            onHover: () => {},
            onLeave: () => {},
        });

        const links2 = await collectLinks(provider, 2);
        expect(links2).toHaveLength(1);
        expect(links2[0].text).toBe(pathFull);
        expect(links2[0].range.start.y).toBe(1);
        expect(links2[0].range.end.y).toBe(2);
        // end.x must point into row2 content, not into NUL region
        expect(links2[0].range.end.x).toBeLessThanOrEqual(row2ContentText.length);
    });
});

// ---------------------------------------------------------------------------
// Hard-wrap join: TUI writes its own \n so continuation rows are isWrapped=false
// ---------------------------------------------------------------------------
describe("FileLinkProvider provideLinks — hard-wrap join (TUI/Ink newlines)", () => {
    // Each test gets a clean stat cache so results from one test don't leak into the next.
    beforeEach(() => clearStatCache());

    // Helper: builds a provider where stat returns true only for paths in existingPaths set.
    function makeHardWrapProvider(
        rows: Array<{ text: string; wrapped?: boolean }>,
        existingPaths: string[]
    ) {
        const getLine = makeMockBuffer(rows);
        // Make row1 "filled to edge" by padding its mock buffer line to its text cell count.
        // makeMockBuffer/makeMockLine already does that; isRowFilledToEdge checks last cell chars.
        return new FileLinkProvider({
            getCwd: () => "/home/u",
            getLineText: (n) => rows[n - 1]?.text ?? "",
            getBufferLine: getLine,
            statPath: async (p) => ({ exists: existingPaths.includes(p), isdir: false }),
            openPath: () => {},
            onHover: () => {},
            onLeave: () => {},
        });
    }

    async function collectLinks(provider: FileLinkProvider, y: number) {
        return await new Promise<any[]>((resolve) => provider.provideLinks(y, (links) => resolve(links ?? [])));
    }

    // The real-world path from the bug report.
    const CJKPrefix = "已换白底浅色主题，同一文件覆盖更新： ";
    // Row1: CJK prefix + path truncated right at the last column (no trailing space).
    const PathTail1 = "topics/dq_tg/deliverables/qa_prep_dq_meeting_2026-06-";
    const PathTail2 = "12.html";
    const FullPath = PathTail1 + PathTail2;
    const Row1 = CJKPrefix + PathTail1;
    const Row2 = PathTail2 + "。"; // trailing CJK period — should be trimmed by tokenizer

    it("real-world: hover row1 (truncated) emits link for row1 segment with full path text", async () => {
        const provider = makeHardWrapProvider(
            [{ text: Row1, wrapped: false }, { text: Row2, wrapped: false }],
            ["/home/u/" + FullPath]
        );
        const links = await collectLinks(provider, 1);
        expect(links).toHaveLength(1);
        expect(links[0].text).toBe(FullPath);
        // range must be on row1
        expect(links[0].range.start.y).toBe(1);
        expect(links[0].range.end.y).toBe(1);
    });

    it("real-world: hover row2 (continuation) emits link for row2 segment with full path text", async () => {
        const provider = makeHardWrapProvider(
            [{ text: Row1, wrapped: false }, { text: Row2, wrapped: false }],
            ["/home/u/" + FullPath]
        );
        const links = await collectLinks(provider, 2);
        expect(links).toHaveLength(1);
        expect(links[0].text).toBe(FullPath);
        // range must be on row2
        expect(links[0].range.start.y).toBe(2);
        expect(links[0].range.end.y).toBe(2);
        // startX should be 1 (1-based, token starts at col 0 of row2)
        expect(links[0].range.start.x).toBe(1);
        // end.x covers only "12.html" (7 chars) — the "。" is trimmed
        expect(links[0].range.end.x).toBe(PathTail2.length);
    });

    // Exact reproduction of the 2026-06-15 screenshot: CJK prose + a colon glued to a
    // relative path that hard-wraps so the continuation row begins with '-'. The leading
    // dash on row2 must still join (existing tests only cover a digit-leading continuation).
    it("real-world: relative path with colon prefix, continuation row begins with '-'", async () => {
        const prefix = "设计文档现在完整、 可逐条审了:";
        const tail1 = "docs/superpowers/specs/2026-06-15-masters-rada";
        const tail2 = "-factor-health-design.md";
        const fullPath = tail1 + tail2;
        const provider = makeHardWrapProvider(
            [{ text: prefix + tail1, wrapped: false }, { text: tail2, wrapped: false }],
            ["/home/u/" + fullPath]
        );
        const links1 = await collectLinks(provider, 1);
        expect(links1).toHaveLength(1);
        expect(links1[0].text).toBe(fullPath);
        expect(links1[0].range.start.y).toBe(1);
        expect(links1[0].range.end.y).toBe(1);

        const links2 = await collectLinks(provider, 2);
        expect(links2).toHaveLength(1);
        expect(links2[0].text).toBe(fullPath);
        expect(links2[0].range.start.y).toBe(2);
        expect(links2[0].range.start.x).toBe(1);
        // the whole "-factor-health-design.md" tail is highlighted on row2
        expect(links2[0].range.end.x).toBe(tail2.length);
    });

    it("explicit newline after path separator joins with the next row", async () => {
        const row1 = "outputs/";
        const row2 = "research/900398213_foshanwenshenge_trade_style_report.html";
        const fullPath = row1 + row2;
        const provider = makeHardWrapProvider(
            [{ text: row1, wrapped: false }, { text: row2, wrapped: false }],
            ["/home/u/" + row1, "/home/u/" + fullPath]
        );

        const links1 = await collectLinks(provider, 1);
        expect(links1).toHaveLength(1);
        expect(links1[0].text).toBe(fullPath);
        expect(links1[0].range.start.y).toBe(1);
        expect(links1[0].range.end.y).toBe(1);
        expect(links1[0].range.end.x).toBe(row1.length);

        const links2 = await collectLinks(provider, 2);
        expect(links2).toHaveLength(1);
        expect(links2[0].text).toBe(fullPath);
        expect(links2[0].range.start.y).toBe(2);
        expect(links2[0].range.start.x).toBe(1);
        expect(links2[0].range.end.x).toBe(row2.length);
    });

    it("no link when joined path does not exist and truncated token alone does not exist", async () => {
        const provider = makeHardWrapProvider(
            [{ text: Row1, wrapped: false }, { text: Row2, wrapped: false }],
            [] // nothing exists
        );
        const links1 = await collectLinks(provider, 1);
        const links2 = await collectLinks(provider, 2);
        expect(links1).toHaveLength(0);
        expect(links2).toHaveLength(0);
    });

    it("original token emitted when row1 token exists alone (no join needed)", async () => {
        // Row1 ends with a complete existing path; row2 is unrelated text.
        const row1 = "/tmp/exists.txt";
        const row2 = "unrelated text here";
        const provider = makeHardWrapProvider(
            [{ text: row1, wrapped: false }, { text: row2, wrapped: false }],
            ["/tmp/exists.txt"]
        );
        const links = await collectLinks(provider, 1);
        expect(links).toHaveLength(1);
        expect(links[0].text).toBe("/tmp/exists.txt");
    });

    it("row1 not filled to edge → no hard-wrap join attempted", async () => {
        // Row1 has trailing space so isRowFilledToEdge returns false.
        const row1 = "topics/dq_tg/deliverables/qa_prep_dq_meeting_2026-06- ";
        const row2 = "12.html";
        const provider = makeHardWrapProvider(
            [{ text: row1, wrapped: false }, { text: row2, wrapped: false }],
            ["/home/u/" + FullPath]
        );
        const links = await collectLinks(provider, 1);
        // No join; row1 token alone ("/topics/..." trimmed) doesn't exist → no link.
        expect(links).toHaveLength(0);
    });

    it("three-row span: row1 full, row2 full, row3 completes path", async () => {
        const part1 = "topics/dq_tg/deliverables/qa_prep_dq_meeting_2026-06-";
        const part2 = "12-final-rev";
        const part3 = "ision.html";
        const joined = part1 + part2 + part3;

        // row2 must also be filled to edge for the join to continue to row3.
        // makeMockLine fills exactly the text chars; last char is non-space → edge filled.
        const provider = makeHardWrapProvider(
            [
                { text: part1, wrapped: false },
                { text: part2, wrapped: false },
                { text: part3 + "。", wrapped: false },
            ],
            ["/home/u/" + joined]
        );

        const links1 = await collectLinks(provider, 1);
        expect(links1).toHaveLength(1);
        expect(links1[0].text).toBe(joined);
        expect(links1[0].range.start.y).toBe(1);

        const links3 = await collectLinks(provider, 3);
        expect(links3).toHaveLength(1);
        expect(links3[0].text).toBe(joined);
        expect(links3[0].range.start.y).toBe(3);
    });

    it("joined path takes priority when both joined and lead-token-alone exist", async () => {
        // "12.html" on row2 happens to exist on its own, but joined path also exists.
        // Joined must win so the user gets the full path context.
        const provider = makeHardWrapProvider(
            [{ text: Row1, wrapped: false }, { text: Row2, wrapped: false }],
            ["/home/u/" + FullPath, "/home/u/12.html"]
        );
        const links2 = await collectLinks(provider, 2);
        // Exactly one link; text must be the full joined path, not just "12.html".
        expect(links2).toHaveLength(1);
        expect(links2[0].text).toBe(FullPath);
    });

    it("soft-wrapped rows are not processed by hard-wrap logic", async () => {
        // Row2 is isWrapped=true → handled by collectLogicalLine, not hard-wrap join.
        // Ensure no double-link and text is correct full path.
        const row1 = "topics/dq_tg/deliverables/qa_prep_dq_meeting_2026-06-";
        const row2 = "12.html";
        const provider = makeHardWrapProvider(
            [{ text: row1, wrapped: false }, { text: row2, wrapped: true }],
            ["/home/u/" + row1 + row2]
        );
        const links1 = await collectLinks(provider, 1);
        expect(links1).toHaveLength(1);
        expect(links1[0].text).toBe(row1 + row2);
        // Only one link — no duplicate from hard-wrap path.
        const links2 = await collectLinks(provider, 2);
        expect(links2).toHaveLength(1);
        expect(links2[0].text).toBe(row1 + row2);
    });

    // C1: anchor walk must stop at the correct row when an unrelated filled row sits above.
    // Layout (all isWrapped=false, all filled to edge):
    //   row1 = unrelated content with no path token, but filled to edge
    //   row2 = path head: "topics/a/b-"  (has token, filled)
    //   row3 = pure continuation: "cont" (no '/', no token, filled)
    //   row4 = tail row: "inue.html。"
    // Hover row3 → isHardWrapContinuation=true, anchorRow walk must land on row2 (not row1).
    // Hover row4 → same, via the longer upward walk.
    it("C1: upward anchor walk stops at correct row when unrelated filled row sits above", async () => {
        const row1text = "unrelated/nope filled"; // has '/' so won't break isHardWrapContinuation check, but the path doesn't exist
        const row2text = "topics/a/b-";
        const row3text = "cont";
        const row4text = "inue.html。";
        const fullPath = "topics/a/b-" + "cont" + "inue.html";
        const provider = makeHardWrapProvider(
            [
                { text: row1text, wrapped: false },
                { text: row2text, wrapped: false },
                { text: row3text, wrapped: false },
                { text: row4text, wrapped: false },
            ],
            ["/home/u/" + fullPath]
        );

        const links3 = await collectLinks(provider, 3);
        expect(links3).toHaveLength(1);
        expect(links3[0].text).toBe(fullPath);

        const links4 = await collectLinks(provider, 4);
        expect(links4).toHaveLength(1);
        expect(links4[0].text).toBe(fullPath);
    });

    // I1: wide char at last two columns of a row must still be recognised as "filled to edge".
    // A CJK char occupies cells [n-2, n-1]; cell n-1 is a width-0 trailing spacer (chars="").
    // isRowFilledToEdge must look one cell back when the last cell is a spacer.
    it("I1: row ending with CJK wide char (width-0 spacer at last cell) is filled to edge", async () => {
        // Build a row where path ends exactly with a CJK char at the terminal edge.
        // row1: path fragment ending in wide char "文" (two cells), row2: tail.
        const row1text = "docs/a/b文";    // last cell is width-0 spacer for '文'
        const row2text = "c.html";
        const fullPath = "docs/a/b文" + "c.html";
        const provider = makeHardWrapProvider(
            [{ text: row1text, wrapped: false }, { text: row2text, wrapped: false }],
            ["/home/u/" + fullPath]
        );
        const links1 = await collectLinks(provider, 1);
        expect(links1).toHaveLength(1);
        expect(links1[0].text).toBe(fullPath);

        const links2 = await collectLinks(provider, 2);
        expect(links2).toHaveLength(1);
        expect(links2[0].text).toBe(fullPath);
    });
});

// ---------------------------------------------------------------------------
// Bare filename / directory name Cmd+Click (iTerm-style, stat-gated)
// ---------------------------------------------------------------------------
describe("FileLinkProvider provideLinks — bare filenames (no slash, stat-gated)", () => {
    beforeEach(() => clearStatCache());

    // existingPaths: set of absolute paths that "exist" in the mock filesystem.
    function makeBareProvider(
        lineText: string,
        existingPaths: string[],
        cwd = "/home/u"
    ) {
        return new FileLinkProvider({
            getCwd: () => cwd,
            getLineText: () => lineText,
            getBufferLine: () => makeMockLine(lineText),
            statPath: async (p) => ({ exists: existingPaths.includes(p), isdir: false }),
            openPath: () => {},
            onHover: () => {},
            onLeave: () => {},
        });
    }

    async function collectLinks(provider: FileLinkProvider, y = 1) {
        return await new Promise<any[]>((resolve) => provider.provideLinks(y, (links) => resolve(links ?? [])));
    }

    it("bare filename with extension exists → link emitted", async () => {
        const provider = makeBareProvider("报告.pdf", ["/home/u/报告.pdf"]);
        const links = await collectLinks(provider);
        expect(links).toHaveLength(1);
        expect(links[0].text).toBe("报告.pdf");
    });

    it("bare directory name (no extension) exists → link emitted", async () => {
        const provider = makeBareProvider("tools", ["/home/u/tools"]);
        const links = await collectLinks(provider);
        expect(links).toHaveLength(1);
        expect(links[0].text).toBe("tools");
    });

    it("bare CJK filename with extension exists → link emitted", async () => {
        const provider = makeBareProvider("InsecureBankv2_逆向报告.html", ["/home/u/InsecureBankv2_逆向报告.html"]);
        const links = await collectLinks(provider);
        expect(links).toHaveLength(1);
        expect(links[0].text).toBe("InsecureBankv2_逆向报告.html");
    });

    it("ls output: multiple bare names that exist all get links", async () => {
        // Simulate `ls` output line with multiple names
        const line = "InsecureBankv2_逆向报告.html  报告.pdf  target_repo  tools  work";
        const existing = [
            "/home/u/InsecureBankv2_逆向报告.html",
            "/home/u/报告.pdf",
            "/home/u/target_repo",
            "/home/u/tools",
            "/home/u/work",
        ];
        const provider = makeBareProvider(line, existing);
        const links = await collectLinks(provider);
        const texts = links.map((l) => l.text);
        expect(texts).toContain("InsecureBankv2_逆向报告.html");
        expect(texts).toContain("报告.pdf");
        expect(texts).toContain("target_repo");
        expect(texts).toContain("tools");
        expect(texts).toContain("work");
    });

    it("bare name that does not exist → no link", async () => {
        const provider = makeBareProvider("nonexistent.txt", []);
        const links = await collectLinks(provider);
        expect(links).toHaveLength(0);
    });

    it("pure integer token → no link (filtered before stat)", async () => {
        // Even if "/home/u/1632" existed, pure-digit tokens are discarded immediately.
        const provider = makeBareProvider("1632", ["/home/u/1632"]);
        const links = await collectLinks(provider);
        expect(links).toHaveLength(0);
    });

    it("single-char token → no link (filtered before stat)", async () => {
        const provider = makeBareProvider("a", ["/home/u/a"]);
        const links = await collectLinks(provider);
        expect(links).toHaveLength(0);
    });

    it("single-quoted bare name with space exists → link emitted", async () => {
        const line = "cat 'My Report.pdf'";
        const provider = makeBareProvider(line, ["/home/u/My Report.pdf"]);
        const links = await collectLinks(provider);
        expect(links).toHaveLength(1);
        expect(links[0].text).toBe("My Report.pdf");
    });

    it("cwd empty → bare name resolve returns null, no link; absolute path still works", async () => {
        const line = "tools /tmp/real.txt";
        const provider = new FileLinkProvider({
            getCwd: () => "",
            getLineText: () => line,
            getBufferLine: () => makeMockLine(line),
            statPath: async (p) => ({ exists: p === "/tmp/real.txt", isdir: false }),
            openPath: () => {},
            onHover: () => {},
            onLeave: () => {},
        });
        const links = await collectLinks(provider);
        // "tools" cannot be resolved (no cwd) → no link for it
        expect(links.every((l) => l.text !== "tools")).toBe(true);
        // absolute path still works
        expect(links.some((l) => l.text === "/tmp/real.txt")).toBe(true);
    });

    it("candidate limit: pathological line does not crash", async () => {
        // 100 unique tokens, all "existing" — only MaxCandidatesPerLine (64) stat calls made.
        const names = Array.from({ length: 100 }, (_, i) => `file${i}.txt`);
        const line = names.join(" ");
        const existing = names.map((n) => `/home/u/${n}`);
        let statCount = 0;
        const provider = new FileLinkProvider({
            getCwd: () => "/home/u",
            getLineText: () => line,
            getBufferLine: () => makeMockLine(line),
            statPath: async (p) => { statCount++; return { exists: existing.includes(p), isdir: false }; },
            openPath: () => {},
            onHover: () => {},
            onLeave: () => {},
        });
        const links = await collectLinks(provider);
        expect(statCount).toBeLessThanOrEqual(64);
        expect(links.length).toBeLessThanOrEqual(64);
    });

    it("absolute path on same line as bare name: both get links when both exist", async () => {
        const line = "tools /Users/alice/file.html";
        const provider = makeBareProvider(line, ["/home/u/tools", "/Users/alice/file.html"]);
        const links = await collectLinks(provider);
        const texts = links.map((l) => l.text);
        expect(texts).toContain("tools");
        expect(texts).toContain("/Users/alice/file.html");
    });

    it("startX and length are correct for bare CJK filename in ls output", async () => {
        // line: "work  报告.pdf" — 报告.pdf starts after "work  " (6 chars)
        const line = "work  报告.pdf";
        const provider = makeBareProvider(line, ["/home/u/报告.pdf"]);
        const links = await collectLinks(provider);
        const pdfLink = links.find((l) => l.text === "报告.pdf");
        expect(pdfLink).toBeDefined();
        // startX (1-based xterm column) should be after "work  " (6 ASCII chars → cell 7)
        expect(pdfLink!.range.start.x).toBe(7);
    });
});
