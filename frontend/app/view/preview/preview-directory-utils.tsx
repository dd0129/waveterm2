// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { getApi } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { fireAndForget, isBlank } from "@/util/util";
import { formatRemoteUri } from "@/util/waveutil";
import dayjs from "dayjs";
import React from "react";
import { fileClipboardAtom, type FileClipboardEntry } from "@/app/store/file-clipboard";
import { type PreviewModel } from "./preview-model";

export const recursiveError = "recursive flag must be set for directory operations";
export const overwriteError = "set overwrite flag to delete the existing file";
export const mergeError = "set overwrite flag to delete the existing contents or set merge flag to merge the contents";

export const displaySuffixes = {
    B: "b",
    kB: "k",
    MB: "m",
    GB: "g",
    TB: "t",
    KiB: "k",
    MiB: "m",
    GiB: "g",
    TiB: "t",
};

export function getBestUnit(bytes: number, si = false, sigfig = 3): string {
    if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "-";
    if (bytes === 0) return "0B";

    const units = si ? ["kB", "MB", "GB", "TB"] : ["KiB", "MiB", "GiB", "TiB"];
    const divisor = si ? 1000 : 1024;

    const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(divisor)), units.length);
    const unit = idx === 0 ? "B" : units[idx - 1];
    const value = bytes / Math.pow(divisor, idx);

    return `${parseFloat(value.toPrecision(sigfig))}${displaySuffixes[unit] ?? unit}`;
}

function padDay(day: number) {
    return String(day).padStart(2, " ");
}

export function getLastModifiedTime(unixMillis: number): string {
    const file = dayjs(unixMillis);
    const now = dayjs();

    const day = padDay(file.date());
    const time = file.format("HH:mm");

    if (now.isSame(file, "year")) {
        return `${file.format("MMM")} ${day} ${time}`;
    }

    return `${file.format("YYYY-MM-DD")}`;
}

const iconRegex = /^[a-z0-9- ]+$/;

export function isIconValid(icon: string): boolean {
    if (isBlank(icon)) {
        return false;
    }
    return icon.match(iconRegex) != null;
}

export function getSortIcon(sortType: string | boolean): React.ReactNode {
    switch (sortType) {
        case "asc":
            return <i className="fa-solid fa-chevron-up dir-table-head-direction"></i>;
        case "desc":
            return <i className="fa-solid fa-chevron-down dir-table-head-direction"></i>;
        default:
            return null;
    }
}

export function cleanMimetype(input: string): string {
    const truncated = input.split(";")[0];
    return truncated.trim();
}

export function handleRename(
    model: PreviewModel,
    path: string,
    newPath: string,
    isDir: boolean,
    setErrorMsg: (msg: ErrorMsg) => void
) {
    fireAndForget(async () => {
        try {
            let srcuri = await model.formatRemoteUri(path, globalStore.get);
            if (isDir) {
                srcuri += "/";
            }
            await model.env.rpc.FileMoveCommand(TabRpcClient, {
                srcuri,
                desturi: await model.formatRemoteUri(newPath, globalStore.get),
            });
        } catch (e) {
            const errorText = `${e}`;
            console.warn(`Rename failed: ${errorText}`);
            const errorMsg: ErrorMsg = {
                status: "Rename Failed",
                text: `${e}`,
            };
            setErrorMsg(errorMsg);
        }
        model.refreshCallback();
    });
}

export function handleFileDelete(
    model: PreviewModel,
    path: string,
    recursive: boolean,
    setErrorMsg: (msg: ErrorMsg) => void
) {
    fireAndForget(async () => {
        const formattedPath = await model.formatRemoteUri(path, globalStore.get);
        try {
            await model.env.rpc.FileDeleteCommand(TabRpcClient, {
                path: formattedPath,
                recursive,
            });
        } catch (e) {
            const errorText = `${e}`;
            console.warn(`Delete failed: ${errorText}`);
            let errorMsg: ErrorMsg;
            if (errorText.includes(recursiveError) && !recursive) {
                errorMsg = {
                    status: "Confirm Delete Directory",
                    text: "Deleting a directory requires the recursive flag. Proceed?",
                    level: "warning",
                    buttons: [
                        {
                            text: "Delete Recursively",
                            onClick: () => handleFileDelete(model, path, true, setErrorMsg),
                        },
                    ],
                };
            } else {
                errorMsg = {
                    status: "Delete Failed",
                    text: `${e}`,
                };
            }
            setErrorMsg(errorMsg);
        }
        model.refreshCallback();
    });
}

export function basename(path: string): string {
    if (path == null || path === "") {
        return "";
    }
    const trimmed = path.endsWith("/") ? path.slice(0, -1) : path;
    const idx = trimmed.lastIndexOf("/");
    return idx === -1 ? trimmed : trimmed.slice(idx + 1);
}

export function joinPath(dir: string, name: string): string {
    if (dir.endsWith("/")) {
        return dir + name;
    }
    return dir + "/" + name;
}

async function copyOnePath(
    model: PreviewModel,
    srcUri: string,
    destUri: string,
    isDir: boolean,
    opts: FileCopyOpts,
    setErrorMsg: (msg: ErrorMsg) => void
): Promise<boolean> {
    try {
        await model.env.rpc.FileCopyCommand(
            TabRpcClient,
            {
                srcuri: isDir && !srcUri.endsWith("/") ? srcUri + "/" : srcUri,
                desturi: destUri,
                opts,
            },
            { timeout: opts.timeout }
        );
        return true;
    } catch (e) {
        const copyError = `${e}`;
        const allowRetry = copyError.includes(overwriteError) || copyError.includes(mergeError);
        if (allowRetry) {
            const errorMsg: ErrorMsg = {
                status: "Confirm Overwrite File(s)",
                text: `"${basename(destUri)}" already exists. How would you like to resolve?`,
                level: "warning",
                buttons: [
                    {
                        text: "Replace",
                        onClick: () =>
                            fireAndForget(() =>
                                copyOnePath(model, srcUri, destUri, isDir, { ...opts, overwrite: true }, setErrorMsg)
                            ),
                    },
                    {
                        text: "Merge",
                        onClick: () =>
                            fireAndForget(() =>
                                copyOnePath(model, srcUri, destUri, isDir, { ...opts, merge: true }, setErrorMsg)
                            ),
                    },
                ],
            };
            setErrorMsg(errorMsg);
        } else {
            setErrorMsg({ status: "Copy Failed", text: copyError, level: "error" });
        }
        return false;
    } finally {
        model.refreshCallback?.();
    }
}

async function moveOnePath(
    model: PreviewModel,
    srcUri: string,
    destUri: string,
    setErrorMsg: (msg: ErrorMsg) => void
): Promise<boolean> {
    try {
        await model.env.rpc.FileMoveCommand(TabRpcClient, { srcuri: srcUri, desturi: destUri });
        return true;
    } catch (e) {
        setErrorMsg({ status: "Move Failed", text: `${e}`, level: "error" });
        return false;
    } finally {
        model.refreshCallback?.();
    }
}

export async function handlePasteFiles(
    model: PreviewModel,
    destDirPath: string,
    entry: FileClipboardEntry,
    setErrorMsg: (msg: ErrorMsg) => void
): Promise<void> {
    if (entry == null || entry.uris.length === 0) {
        return;
    }
    const conn = await globalStore.get(model.connection);
    const destConn = conn ?? "";
    if ((entry.srcConn ?? "") !== destConn) {
        setErrorMsg({
            status: "Cross-Connection Paste",
            text: "Cut/paste across connections is not supported. Use copy, or drag & drop.",
            level: "warning",
        });
        return;
    }
    const timeoutYear = 31536000000;
    let successCount = 0;
    let attempted = 0;
    let skippedSameDest = 0;
    let skippedNoName = 0;
    for (let i = 0; i < entry.uris.length; i++) {
        const srcUri = entry.uris[i];
        const srcPath = entry.paths[i];
        const name = basename(srcPath);
        if (!name) {
            skippedNoName++;
            continue;
        }
        const destPath = joinPath(destDirPath, name);
        const destUri = await model.formatRemoteUri(destPath, globalStore.get);
        if (srcUri === destUri) {
            skippedSameDest++;
            continue;
        }
        attempted++;
        const isDir = srcUri.endsWith("/");
        const ok =
            entry.op === "cut"
                ? await moveOnePath(model, srcUri, destUri, setErrorMsg)
                : await copyOnePath(model, srcUri, destUri, isDir, { timeout: timeoutYear }, setErrorMsg);
        if (ok) successCount++;
    }
    if (attempted === 0) {
        const reason =
            skippedSameDest > 0
                ? "Source and destination are the same."
                : "Clipboard entries are invalid.";
        setErrorMsg({ status: "Nothing Pasted", text: reason, level: "warning" });
        return;
    }
    if (entry.op === "cut" && successCount === entry.uris.length) {
        globalStore.set(fileClipboardAtom, null);
    }
}

export async function handleFilesDeleteToTrash(
    paths: string[],
    refreshCallback: () => void,
    setErrorMsg: (msg: ErrorMsg) => void
): Promise<void> {
    if (paths.length === 0) {
        return;
    }
    try {
        const result = await getApi().moveItemsToTrash(paths);
        if (result?.failed?.length) {
            const names = result.failed.map((f) => basename(f.path)).join(", ");
            setErrorMsg({
                status: "Move to Trash Failed",
                text: `Failed to move ${result.failed.length} item(s) to trash: ${names}`,
                level: "warning",
            });
        }
    } catch (e) {
        setErrorMsg({ status: "Move to Trash Failed", text: `${e}`, level: "error" });
    }
    refreshCallback?.();
}

export function makeClipboardEntry(
    op: "copy" | "cut",
    finfos: { path: string; isdir: boolean }[],
    connection: string
): FileClipboardEntry {
    const conn = connection ?? "";
    return {
        op,
        srcConn: conn,
        paths: finfos.map((f) => f.path),
        uris: finfos.map((f) => {
            const u = formatRemoteUri(f.path, conn);
            return f.isdir && !u.endsWith("/") ? u + "/" : u;
        }),
    };
}

export function writeToFileClipboard(
    op: "copy" | "cut",
    finfos: { path: string; isdir: boolean }[],
    connection: string
): FileClipboardEntry {
    const entry = makeClipboardEntry(op, finfos, connection);
    globalStore.set(fileClipboardAtom, entry);
    // mirror local copies into the OS clipboard so terminal blocks / Finder can paste them;
    // remote paths are meaningless to other local apps, so those stay in-app only
    if (isBlank(entry.srcConn) && entry.paths.length > 0) {
        getApi()
            .setClipboardFilePaths(entry.paths)
            .catch((e) => console.error("set-clipboard-file-paths failed:", e));
    }
    return entry;
}

export function makeDirectoryDefaultMenuItems(model: PreviewModel): ContextMenuItem[] {
    const defaultSort = globalStore.get(model.env.getSettingsKeyAtom("preview:defaultsort")) ?? "name";
    const showHiddenFiles = globalStore.get(model.showHiddenFiles) ?? true;
    return [
        {
            label: "Directory Sort Order",
            submenu: [
                {
                    label: "Name",
                    type: "checkbox",
                    checked: defaultSort === "name",
                    click: () =>
                        fireAndForget(() =>
                            model.env.rpc.SetConfigCommand(TabRpcClient, { "preview:defaultsort": "name" })
                        ),
                },
                {
                    label: "Last Modified",
                    type: "checkbox",
                    checked: defaultSort === "modtime",
                    click: () =>
                        fireAndForget(() =>
                            model.env.rpc.SetConfigCommand(TabRpcClient, { "preview:defaultsort": "modtime" })
                        ),
                },
            ],
        },
        {
            label: "Show Hidden Files",
            submenu: [
                {
                    label: "On",
                    type: "checkbox",
                    checked: showHiddenFiles,
                    click: () => {
                        globalStore.set(model.showHiddenFiles, true);
                        fireAndForget(() =>
                            model.env.rpc.SetConfigCommand(TabRpcClient, { "preview:showhiddenfiles": true })
                        );
                    },
                },
                {
                    label: "Off",
                    type: "checkbox",
                    checked: !showHiddenFiles,
                    click: () => {
                        globalStore.set(model.showHiddenFiles, false);
                        fireAndForget(() =>
                            model.env.rpc.SetConfigCommand(TabRpcClient, { "preview:showhiddenfiles": false })
                        );
                    },
                },
            ],
        },
    ];
}
