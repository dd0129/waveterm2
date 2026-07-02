// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { quoteForPosixShellIfNeeded } from "./termutil";

describe("quoteForPosixShellIfNeeded", () => {
    it("returns safe path as-is", () => {
        expect(quoteForPosixShellIfNeeded("/Users/alice/file.txt")).toBe("/Users/alice/file.txt");
    });

    it("returns path with dots and dashes as-is", () => {
        expect(quoteForPosixShellIfNeeded("/usr/local/bin/my-tool")).toBe("/usr/local/bin/my-tool");
    });

    it("quotes path with spaces", () => {
        expect(quoteForPosixShellIfNeeded("/Users/alice/my file.txt")).toBe("'/Users/alice/my file.txt'");
    });

    it("quotes path with single quote", () => {
        expect(quoteForPosixShellIfNeeded("/Users/alice/it's here")).toBe("'/Users/alice/it'\\''s here'");
    });

    it("quotes path starting with ~", () => {
        expect(quoteForPosixShellIfNeeded("~/Documents/notes.txt")).toBe("'~/Documents/notes.txt'");
    });

    it("quotes path with Chinese characters", () => {
        expect(quoteForPosixShellIfNeeded("/Users/alice/文档/报告.pdf")).toBe("'/Users/alice/文档/报告.pdf'");
    });
});
