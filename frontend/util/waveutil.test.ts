// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";

import { expandHomeDir } from "./util";
import { formatRemoteUri } from "./waveutil";

describe("formatRemoteUri", () => {
    it("uses the named connection as the host", () => {
        expect(formatRemoteUri("~/code", "myhost")).toBe("wsh://myhost/~/code");
    });

    it("keeps an explicit local connection", () => {
        expect(formatRemoteUri("~/code", "local")).toBe("wsh://local/~/code");
    });

    it("treats null/undefined connection as local", () => {
        expect(formatRemoteUri("~/code", null)).toBe("wsh://local/~/code");
        expect(formatRemoteUri("~/code", undefined)).toBe("wsh://local/~/code");
    });

    // Regression: an empty-string connection (the value the file clipboard stores for
    // local) must still produce a "local" host, not an empty host. With an empty host,
    // an absolute path like "/Users/x" yielded "wsh:////Users/x" (four slashes), which the
    // backend parsed as host="Users" → copy/paste of files from Finder failed.
    it("treats an empty connection as local for an absolute path", () => {
        const uri = formatRemoteUri("/Users/example/Downloads/report.html", "");
        expect(uri).toBe("wsh://local//Users/example/Downloads/report.html");
        expect(uri.startsWith("wsh:///")).toBe(false);
    });

    it("treats an empty connection as local for a tilde path", () => {
        expect(formatRemoteUri("~/code", "")).toBe("wsh://local/~/code");
    });
});

// Regression: the Files panel stores backend paths in ~ form (Go ReplaceHomeDir). Copying
// them to the OS clipboard verbatim produced '~/.gitconfig' on terminal paste (the ~ forced
// shell quoting) and broke Finder paste. Clipboard paths must be expanded to absolute form.
describe("expandHomeDir", () => {
    it("expands a bare ~ to the home directory", () => {
        expect(expandHomeDir("~", "/Users/alice")).toBe("/Users/alice");
    });

    it("expands ~/ prefixed paths", () => {
        expect(expandHomeDir("~/.gitconfig", "/Users/alice")).toBe("/Users/alice/.gitconfig");
        expect(expandHomeDir("~/code/waveterm", "/Users/alice")).toBe("/Users/alice/code/waveterm");
    });

    it("leaves absolute paths unchanged", () => {
        expect(expandHomeDir("/etc/hosts", "/Users/alice")).toBe("/etc/hosts");
    });

    it("does not expand ~user style paths", () => {
        expect(expandHomeDir("~bob/file.txt", "/Users/alice")).toBe("~bob/file.txt");
    });

    it("handles blank input", () => {
        expect(expandHomeDir("", "/Users/alice")).toBe("");
        expect(expandHomeDir(null, "/Users/alice")).toBe(null);
    });

    it("returns the path unchanged when home dir is blank", () => {
        expect(expandHomeDir("~/code", "")).toBe("~/code");
        expect(expandHomeDir("~/code", null)).toBe("~/code");
    });
});
