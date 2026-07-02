// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { type FileClipboardEntry, selectPasteSource } from "./file-clipboard";

function makeEntry(paths: string[], op: "copy" | "cut" = "copy", srcConn = ""): FileClipboardEntry {
    return { paths, uris: paths.map((p) => `waveterm://${p}`), op, srcConn };
}

function makeSys(paths: string[]): { path: string; isdir: boolean }[] {
    return paths.map((p) => ({ path: p, isdir: false }));
}

describe("selectPasteSource", () => {
    it("双空 → none", () => {
        expect(selectPasteSource(null, null)).toBe("none");
    });

    it("atom 有值 sys 为空 → atom", () => {
        expect(selectPasteSource(makeEntry(["/a/b"]), null)).toBe("atom");
    });

    it("atom 有值 sys 为空数组 → atom", () => {
        expect(selectPasteSource(makeEntry(["/a/b"]), [])).toBe("atom");
    });

    it("atom 为空 sys 有值 → system", () => {
        expect(selectPasteSource(null, makeSys(["/a/b"]))).toBe("system");
    });

    it("atom paths 为空数组 sys 有值 → system", () => {
        expect(selectPasteSource(makeEntry([]), makeSys(["/a/b"]))).toBe("system");
    });

    it("相同路径集合（顺序相同）→ atom", () => {
        expect(selectPasteSource(makeEntry(["/a", "/b"]), makeSys(["/a", "/b"]))).toBe("atom");
    });

    it("相同路径集合（顺序不同）→ atom", () => {
        expect(selectPasteSource(makeEntry(["/b", "/a"]), makeSys(["/a", "/b"]))).toBe("atom");
    });

    it("不同路径集合 → system（OS 内容更新鲜）", () => {
        expect(selectPasteSource(makeEntry(["/a"]), makeSys(["/c"]))).toBe("system");
    });

    it("数量不同 → system", () => {
        expect(selectPasteSource(makeEntry(["/a"]), makeSys(["/a", "/b"]))).toBe("system");
    });

    it("atom 是 cut 且路径相等 → atom（保留 cut 语义）", () => {
        expect(selectPasteSource(makeEntry(["/a"], "cut"), makeSys(["/a"]))).toBe("atom");
    });

    it("远程 atom（srcConn 非空）+ 系统有新内容 → system", () => {
        const remoteEntry = makeEntry(["/remote/file"], "copy", "ssh://server");
        expect(selectPasteSource(remoteEntry, makeSys(["/local/file"]))).toBe("system");
    });

    it("远程 atom（srcConn 非空）+ 系统为空 → atom", () => {
        const remoteEntry = makeEntry(["/remote/file"], "copy", "ssh://server");
        expect(selectPasteSource(remoteEntry, null)).toBe("atom");
    });
});
