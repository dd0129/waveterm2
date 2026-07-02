// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { ContextMenuModel } from "@/app/store/contextmenu";
import { fileClipboardAtom, selectPasteSource } from "@/app/store/file-clipboard";
import { getApi } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { useWaveEnv } from "@/app/waveenv/waveenv";
import { checkKeyPressed, isCharacterKeyEvent } from "@/util/keyutil";
import { PLATFORM, PlatformMacOS } from "@/util/platformutil";
import { addOpenMenuItems } from "@/util/previewutil";
import { fireAndForget } from "@/util/util";
import { formatRemoteUri } from "@/util/waveutil";
import { offset, useDismiss, useFloating, useInteractions } from "@floating-ui/react";
import {
    Header,
    Row,
    RowData,
    Table,
    createColumnHelper,
    flexRender,
    getCoreRowModel,
    getSortedRowModel,
    useReactTable,
} from "@tanstack/react-table";
import clsx from "clsx";
import { PrimitiveAtom, atom, useAtom, useAtomValue, useSetAtom } from "jotai";
import { OverlayScrollbarsComponent, OverlayScrollbarsComponentRef } from "overlayscrollbars-react";
import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDrag, useDrop } from "react-dnd";
import { quote as shellQuote } from "shell-quote";
import { debounce } from "throttle-debounce";
import "./directorypreview.scss";
import { EntryManagerOverlay, EntryManagerOverlayProps, EntryManagerType } from "./entry-manager";
import {
    cleanMimetype,
    getBestUnit,
    getLastModifiedTime,
    getSortIcon,
    handleFileDelete,
    handleFilesDeleteToTrash,
    handlePasteFiles,
    handleRename,
    isIconValid,
    makeClipboardEntry,
    makeDirectoryDefaultMenuItems,
    mergeError,
    overwriteError,
    writeToFileClipboard,
} from "./preview-directory-utils";
import { type PreviewModel } from "./preview-model";
import type { PreviewEnv } from "./previewenv";

const PageJumpSize = 20;

interface DirectoryTableHeaderCellProps {
    header: Header<FileInfo, unknown>;
}

function DirectoryTableHeaderCell({ header }: DirectoryTableHeaderCellProps) {
    return (
        <div
            className="dir-table-head-cell"
            key={header.id}
            style={{ width: `calc(var(--header-${header.id}-size) * 1px)` }}
        >
            <div className="dir-table-head-cell-content" onClick={() => header.column.toggleSorting()}>
                {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                {getSortIcon(header.column.getIsSorted())}
            </div>
            <div className="dir-table-head-resize-box">
                <div
                    className="dir-table-head-resize"
                    onMouseDown={header.getResizeHandler()}
                    onTouchStart={header.getResizeHandler()}
                />
            </div>
        </div>
    );
}

declare module "@tanstack/react-table" {
    interface TableMeta<TData extends RowData> {
        updateName: (path: string, isDir: boolean) => void;
        newFile: () => void;
        newDirectory: () => void;
    }
}

interface DirectoryTableProps {
    model: PreviewModel;
    data: FileInfo[];
    search: string;
    focusIndex: number;
    setFocusIndex: (_: number) => void;
    setSearch: (_: string) => void;
    setSelectedPath: (_: string) => void;
    setRefreshVersion: React.Dispatch<React.SetStateAction<number>>;
    entryManagerOverlayPropsAtom: PrimitiveAtom<EntryManagerOverlayProps>;
    newFile: () => void;
    newDirectory: () => void;
    isLocal: boolean;
    handlePaste: () => void;
    handleCutOrCopy: (op: "cut" | "copy", finfos: FileInfo[]) => void;
    handleDeleteSelected: (finfos: FileInfo[]) => void;
}

const columnHelper = createColumnHelper<FileInfo>();

function DirectoryTable({
    model,
    data,
    search,
    focusIndex,
    setFocusIndex,
    setSearch,
    setSelectedPath,
    setRefreshVersion,
    entryManagerOverlayPropsAtom,
    newFile,
    newDirectory,
    isLocal,
    handlePaste,
    handleCutOrCopy,
    handleDeleteSelected,
}: DirectoryTableProps) {
    const env = useWaveEnv<PreviewEnv>();
    const fullConfig = useAtomValue(env.atoms.fullConfigAtom);
    const defaultSort = useAtomValue(env.getSettingsKeyAtom("preview:defaultsort")) ?? "name";
    const setErrorMsg = useSetAtom(model.errorMsgAtom);
    const getIconFromMimeType = useCallback(
        (mimeType: string): string => {
            while (mimeType.length > 0) {
                const icon = fullConfig.mimetypes?.[mimeType]?.icon ?? null;
                if (isIconValid(icon)) {
                    return `fa fa-solid fa-${icon} fa-fw`;
                }
                mimeType = mimeType.slice(0, -1);
            }
            return "fa fa-solid fa-file fa-fw";
        },
        [fullConfig.mimetypes]
    );
    const getIconColor = useCallback(
        (mimeType: string): string => fullConfig.mimetypes?.[mimeType]?.color ?? "inherit",
        [fullConfig.mimetypes]
    );
    const columns = useMemo(
        () => [
            columnHelper.accessor("mimetype", {
                cell: (info) => (
                    <i
                        className={getIconFromMimeType(info.getValue() ?? "")}
                        style={{ color: getIconColor(info.getValue() ?? "") }}
                    ></i>
                ),
                header: () => <span></span>,
                id: "logo",
                size: 25,
                enableSorting: false,
            }),
            columnHelper.accessor("name", {
                cell: (info) => <span className="dir-table-name ellipsis">{info.getValue()}</span>,
                header: () => <span className="dir-table-head-name">Name</span>,
                sortingFn: "alphanumeric",
                size: 200,
                minSize: 90,
            }),
            columnHelper.accessor("modestr", {
                cell: (info) => <span className="dir-table-modestr">{info.getValue()}</span>,
                header: () => <span>Perm</span>,
                size: 91,
                minSize: 90,
                sortingFn: "alphanumeric",
            }),
            columnHelper.accessor("modtime", {
                cell: (info) => <span className="dir-table-lastmod">{getLastModifiedTime(info.getValue())}</span>,
                header: () => <span>Last Modified</span>,
                size: 91,
                minSize: 65,
                sortingFn: "datetime",
            }),
            columnHelper.accessor("size", {
                cell: (info) => <span className="dir-table-size">{getBestUnit(info.getValue())}</span>,
                header: () => <span className="dir-table-head-size">Size</span>,
                size: 55,
                minSize: 50,
                sortingFn: "auto",
            }),
            columnHelper.accessor("mimetype", {
                cell: (info) => <span className="dir-table-type ellipsis">{cleanMimetype(info.getValue() ?? "")}</span>,
                header: () => <span className="dir-table-head-type">Type</span>,
                size: 97,
                minSize: 97,
                sortingFn: "alphanumeric",
            }),
            columnHelper.accessor("path", {}),
        ],
        [fullConfig]
    );

    const setEntryManagerProps = useSetAtom(entryManagerOverlayPropsAtom);

    const updateName = useCallback(
        (path: string, isDir: boolean) => {
            const fileName = path.split("/").at(-1);
            setEntryManagerProps({
                entryManagerType: EntryManagerType.EditName,
                startingValue: fileName,
                onSave: (newName: string) => {
                    let newPath: string;
                    if (newName !== fileName) {
                        const lastInstance = path.lastIndexOf(fileName);
                        newPath = path.substring(0, lastInstance) + newName;
                        console.log(`replacing ${fileName} with ${newName}: ${path}`);
                        handleRename(model, path, newPath, isDir, setErrorMsg);
                    }
                    setEntryManagerProps(undefined);
                },
            });
        },
        [model, setErrorMsg]
    );

    const initialSorting = defaultSort === "modtime" ? [{ id: "modtime", desc: true }] : [{ id: "name", desc: false }];

    const table = useReactTable({
        data,
        columns,
        columnResizeMode: "onChange",
        getSortedRowModel: getSortedRowModel(),
        getCoreRowModel: getCoreRowModel(),

        initialState: {
            sorting: initialSorting,
            columnVisibility: {
                path: false,
            },
        },
        enableMultiSort: false,
        enableSortingRemoval: false,
        meta: {
            updateName,
            newFile,
            newDirectory,
        },
    });
    const sortingState = table.getState().sorting;
    useEffect(() => {
        const allRows = table.getRowModel()?.flatRows || [];
        setSelectedPath((allRows[focusIndex]?.getValue("path") as string) ?? null);
    }, [focusIndex, data, setSelectedPath, sortingState]);

    const columnSizeVars = useMemo(() => {
        const headers = table.getFlatHeaders();
        const colSizes: { [key: string]: number } = {};
        for (let i = 0; i < headers.length; i++) {
            const header = headers[i]!;
            colSizes[`--header-${header.id}-size`] = header.getSize();
            colSizes[`--col-${header.column.id}-size`] = header.column.getSize();
        }
        return colSizes;
    }, [table.getState().columnSizingInfo]);

    const osRef = useRef<OverlayScrollbarsComponentRef>(null);
    const bodyRef = useRef<HTMLDivElement>(null);
    const [scrollHeight, setScrollHeight] = useState(0);

    const onScroll = useCallback(
        debounce(2, () => {
            setScrollHeight(osRef.current.osInstance().elements().viewport.scrollTop);
        }),
        []
    );

    const TableComponent = table.getState().columnSizingInfo.isResizingColumn ? MemoizedTableBody : TableBody;

    return (
        <OverlayScrollbarsComponent
            options={{ scrollbars: { autoHide: "leave" } }}
            events={{ scroll: onScroll }}
            className="dir-table"
            style={{ ...columnSizeVars }}
            ref={osRef}
            data-scroll-height={scrollHeight}
        >
            <div className="dir-table-head">
                {table.getHeaderGroups().map((headerGroup) => (
                    <div className="dir-table-head-row" key={headerGroup.id}>
                        {headerGroup.headers.map((header) => (
                            <DirectoryTableHeaderCell key={header.id} header={header} />
                        ))}
                    </div>
                ))}
            </div>
            <TableComponent
                bodyRef={bodyRef}
                model={model}
                data={data}
                table={table}
                search={search}
                focusIndex={focusIndex}
                setFocusIndex={setFocusIndex}
                setSearch={setSearch}
                setSelectedPath={setSelectedPath}
                setRefreshVersion={setRefreshVersion}
                osRef={osRef.current}
                isLocal={isLocal}
                handlePaste={handlePaste}
                handleCutOrCopy={handleCutOrCopy}
                handleDeleteSelected={handleDeleteSelected}
            />
        </OverlayScrollbarsComponent>
    );
}

interface TableBodyProps {
    bodyRef: React.RefObject<HTMLDivElement>;
    model: PreviewModel;
    data: Array<FileInfo>;
    table: Table<FileInfo>;
    search: string;
    focusIndex: number;
    setFocusIndex: (_: number) => void;
    setSearch: (_: string) => void;
    setSelectedPath: (_: string) => void;
    setRefreshVersion: React.Dispatch<React.SetStateAction<number>>;
    osRef: OverlayScrollbarsComponentRef;
    isLocal: boolean;
    handlePaste: () => void;
    handleCutOrCopy: (op: "cut" | "copy", finfos: FileInfo[]) => void;
    handleDeleteSelected: (finfos: FileInfo[]) => void;
}

function TableBody({
    bodyRef,
    model,
    table,
    search,
    focusIndex,
    setFocusIndex,
    setSearch,
    setRefreshVersion,
    osRef,
    isLocal,
    handlePaste,
    handleCutOrCopy,
    handleDeleteSelected,
}: TableBodyProps) {
    const searchActive = useAtomValue(model.directorySearchActive);
    const dummyLineRef = useRef<HTMLDivElement>(null);
    const warningBoxRef = useRef<HTMLDivElement>(null);
    const conn = useAtomValue(model.connection);
    const connImmediate = useAtomValue(model.connectionImmediate);
    const setErrorMsg = useSetAtom(model.errorMsgAtom);
    const selectedPaths = useAtomValue(model.selectedPathsAtom);
    const clipboardEntry = useAtomValue(fileClipboardAtom);
    const cutPaths = useMemo(() => {
        if (!clipboardEntry || clipboardEntry.op !== "cut") return new Set<string>();
        if ((clipboardEntry.srcConn ?? "") !== (connImmediate ?? "")) return new Set<string>();
        return new Set(clipboardEntry.paths);
    }, [clipboardEntry, connImmediate]);
    const hasClipboard = clipboardEntry != null && (clipboardEntry.srcConn ?? "") === (connImmediate ?? "");

    useEffect(() => {
        if (focusIndex === null || !bodyRef.current || !osRef) {
            return;
        }

        const rowElement = bodyRef.current.querySelector(`[data-rowindex="${focusIndex}"]`) as HTMLDivElement;
        if (!rowElement) {
            return;
        }

        const viewport = osRef.osInstance().elements().viewport;
        const viewportHeight = viewport.offsetHeight;
        const rowRect = rowElement.getBoundingClientRect();
        const parentRect = viewport.getBoundingClientRect();
        const viewportScrollTop = viewport.scrollTop;
        const rowTopRelativeToViewport = rowRect.top - parentRect.top + viewport.scrollTop;
        const rowBottomRelativeToViewport = rowRect.bottom - parentRect.top + viewport.scrollTop;

        if (rowTopRelativeToViewport - 30 < viewportScrollTop) {
            // Row is above the visible area
            let topVal = rowTopRelativeToViewport - 30;
            if (topVal < 0) {
                topVal = 0;
            }
            viewport.scrollTo({ top: topVal });
        } else if (rowBottomRelativeToViewport + 5 > viewportScrollTop + viewportHeight) {
            // Row is below the visible area
            const topVal = rowBottomRelativeToViewport - viewportHeight + 5;
            viewport.scrollTo({ top: topVal });
        }
    }, [focusIndex]);

    const getTargetsForRow = useCallback(
        (finfo: FileInfo): FileInfo[] => {
            if (selectedPaths.size > 0 && selectedPaths.has(finfo.path)) {
                const allRows = table.getRowModel().flatRows;
                return allRows
                    .filter((r) => selectedPaths.has(r.original.path) && r.original.name !== "..")
                    .map((r) => r.original);
            }
            return finfo.name === ".." ? [] : [finfo];
        },
        [selectedPaths, table]
    );

    const handleFileContextMenu = useCallback(
        async (e: any, finfo: FileInfo) => {
            e.preventDefault();
            e.stopPropagation();
            if (finfo == null) {
                return;
            }
            const isDotDot = finfo.name === "..";
            const fileName = finfo.path.split("/").pop();
            const targets = getTargetsForRow(finfo);
            const multi = targets.length > 1;
            const fileOpsEnabled = isLocal && !isDotDot;
            const countSuffix = multi ? ` (${targets.length} items)` : "";
            const menu: ContextMenuItem[] = [
                {
                    label: "New File",
                    click: () => {
                        table.options.meta.newFile();
                    },
                },
                {
                    label: "New Folder",
                    click: () => {
                        table.options.meta.newDirectory();
                    },
                },
                {
                    label: "Rename",
                    enabled: !isDotDot && !multi,
                    click: () => {
                        table.options.meta.updateName(finfo.path, finfo.isdir);
                    },
                },
                { type: "separator" },
                {
                    label: `Cut${countSuffix}`,
                    enabled: fileOpsEnabled,
                    click: () => handleCutOrCopy("cut", targets),
                },
                {
                    label: `Copy${countSuffix}`,
                    enabled: fileOpsEnabled,
                    click: () => handleCutOrCopy("copy", targets),
                },
                {
                    label: "Paste",
                    enabled: isLocal,
                    click: () => handlePaste(),
                },
                { type: "separator" },
                {
                    label: "Copy File Name",
                    click: () => fireAndForget(() => navigator.clipboard.writeText(fileName)),
                },
                {
                    label: "Copy Full File Name",
                    click: () => fireAndForget(() => navigator.clipboard.writeText(finfo.path)),
                },
                {
                    label: "Copy File Name (Shell Quoted)",
                    click: () => fireAndForget(() => navigator.clipboard.writeText(shellQuote([fileName]))),
                },
                {
                    label: "Copy Full File Name (Shell Quoted)",
                    click: () => fireAndForget(() => navigator.clipboard.writeText(shellQuote([finfo.path]))),
                },
            ];
            addOpenMenuItems(menu, conn, finfo);
            menu.push(
                { type: "separator" },
                {
                    label: "Default Settings",
                    submenu: makeDirectoryDefaultMenuItems(model),
                },
                { type: "separator" }
            );
            if (isLocal) {
                menu.push({
                    label: `Move to Trash${countSuffix}`,
                    enabled: !isDotDot,
                    click: () => handleDeleteSelected(targets),
                });
            } else {
                menu.push({
                    label: "Delete",
                    enabled: !isDotDot,
                    click: () => handleFileDelete(model, finfo.path, false, setErrorMsg),
                });
            }
            ContextMenuModel.getInstance().showContextMenu(menu, e);
        },
        [
            setRefreshVersion,
            conn,
            isLocal,
            hasClipboard,
            handleCutOrCopy,
            handlePaste,
            handleDeleteSelected,
            getTargetsForRow,
        ]
    );

    const handleRowClick = useCallback(
        (e: React.MouseEvent, finfo: FileInfo, rowIdx: number) => {
            setFocusIndex(rowIdx);
            if (finfo.name === "..") {
                globalStore.set(model.selectedPathsAtom, new Set<string>());
                globalStore.set(model.selectionAnchorPathAtom, null);
                return;
            }
            const path = finfo.path;
            const allRows = table.getRowModel().flatRows;
            if (e.shiftKey) {
                const anchor = globalStore.get(model.selectionAnchorPathAtom);
                if (anchor != null) {
                    const anchorIdx = allRows.findIndex((r) => r.original.path === anchor);
                    const targetIdx = allRows.findIndex((r) => r.original.path === path);
                    if (anchorIdx >= 0 && targetIdx >= 0) {
                        const [start, end] = anchorIdx < targetIdx ? [anchorIdx, targetIdx] : [targetIdx, anchorIdx];
                        const newSel = new Set<string>();
                        for (let i = start; i <= end; i++) {
                            const r = allRows[i];
                            if (r && r.original.name !== "..") newSel.add(r.original.path);
                        }
                        globalStore.set(model.selectedPathsAtom, newSel);
                        return;
                    }
                }
            }
            if ((e.metaKey || e.ctrlKey) && !finfo.isdir) {
                getApi().openNativePath(finfo.path);
                return;
            }
            if (e.metaKey || e.ctrlKey) {
                const current = new Set(globalStore.get(model.selectedPathsAtom));
                if (current.has(path)) current.delete(path);
                else current.add(path);
                globalStore.set(model.selectedPathsAtom, current);
                globalStore.set(model.selectionAnchorPathAtom, path);
                return;
            }
            globalStore.set(model.selectedPathsAtom, new Set<string>([path]));
            globalStore.set(model.selectionAnchorPathAtom, path);
        },
        [model, setFocusIndex, table]
    );

    const allRows = table.getRowModel().flatRows;
    const dotdotRow = allRows.find((row) => row.getValue("name") === "..");
    const otherRows = allRows.filter((row) => row.getValue("name") !== "..");

    return (
        <div className="dir-table-body" ref={bodyRef}>
            {(searchActive || search !== "") && (
                <div className="flex rounded-[3px] py-1 px-2 bg-warning text-black" ref={warningBoxRef}>
                    <span>{search === "" ? "Type to search (Esc to cancel)" : `Searching for "${search}"`}</span>
                    <div
                        className="ml-auto bg-transparent flex justify-center items-center flex-col p-0.5 rounded-md hover:bg-hoverbg focus:bg-hoverbg focus-within:bg-hoverbg cursor-pointer"
                        onClick={() => {
                            setSearch("");
                            globalStore.set(model.directorySearchActive, false);
                        }}
                    >
                        <i className="fa-solid fa-xmark" />
                        <input
                            type="text"
                            value={search}
                            onChange={() => {}}
                            className="w-0 h-0 opacity-0 p-0 border-none pointer-events-none"
                        />
                    </div>
                </div>
            )}
            <div className="dir-table-body-scroll-box">
                <div className="dummy dir-table-body-row" ref={dummyLineRef}>
                    <div className="dir-table-body-cell">dummy-data</div>
                </div>
                {dotdotRow && (
                    <TableRow
                        model={model}
                        row={dotdotRow}
                        focusIndex={focusIndex}
                        setFocusIndex={setFocusIndex}
                        setSearch={setSearch}
                        idx={0}
                        handleFileContextMenu={handleFileContextMenu}
                        handleRowClick={handleRowClick}
                        isSelected={false}
                        isCutMarker={false}
                        key="dotdot"
                    />
                )}
                {otherRows.map((row, idx) => {
                    const path = row.original.path;
                    return (
                        <TableRow
                            model={model}
                            row={row}
                            focusIndex={focusIndex}
                            setFocusIndex={setFocusIndex}
                            setSearch={setSearch}
                            idx={dotdotRow ? idx + 1 : idx}
                            handleFileContextMenu={handleFileContextMenu}
                            handleRowClick={handleRowClick}
                            isSelected={selectedPaths.has(path)}
                            isCutMarker={cutPaths.has(path)}
                            key={idx}
                        />
                    );
                })}
            </div>
        </div>
    );
}

type TableRowProps = {
    model: PreviewModel;
    row: Row<FileInfo>;
    focusIndex: number;
    setFocusIndex: (_: number) => void;
    setSearch: (_: string) => void;
    idx: number;
    handleFileContextMenu: (e: any, finfo: FileInfo) => Promise<void>;
    handleRowClick: (e: React.MouseEvent, finfo: FileInfo, rowIdx: number) => void;
    isSelected: boolean;
    isCutMarker: boolean;
};

function TableRow({
    model,
    row,
    focusIndex,
    setFocusIndex,
    setSearch,
    idx,
    handleFileContextMenu,
    handleRowClick,
    isSelected,
    isCutMarker,
}: TableRowProps) {
    const dirPath = useAtomValue(model.statFilePath);
    const connection = useAtomValue(model.connection);

    const dragItem: DraggedFile = {
        relName: row.getValue("name") as string,
        absParent: dirPath,
        uri: formatRemoteUri(row.getValue("path") as string, connection),
        isDir: row.original.isdir,
    };
    const [_, drag] = useDrag(
        () => ({
            type: "FILE_ITEM",
            canDrag: true,
            item: () => dragItem,
        }),
        [dragItem]
    );

    const dragRef = useCallback(
        (node: HTMLDivElement | null) => {
            drag(node);
        },
        [drag]
    );

    return (
        <div
            className={clsx("dir-table-body-row", {
                focused: focusIndex === idx,
                selected: isSelected,
                "cut-marker": isCutMarker,
            })}
            data-rowindex={idx}
            onDoubleClick={() => {
                const newFileName = row.getValue("path") as string;
                model.goHistory(newFileName);
                setSearch("");
                globalStore.set(model.directorySearchActive, false);
            }}
            onClick={(e) => handleRowClick(e, row.original, idx)}
            onContextMenu={(e) => handleFileContextMenu(e, row.original)}
            ref={dragRef}
        >
            {row.getVisibleCells().map((cell) => (
                <div
                    className={clsx("dir-table-body-cell", "col-" + cell.column.id)}
                    key={cell.id}
                    style={{ width: `calc(var(--col-${cell.column.id}-size) * 1px)` }}
                >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </div>
            ))}
        </div>
    );
}

const MemoizedTableBody = React.memo(
    TableBody,
    (prev, next) => prev.table.options.data == next.table.options.data
) as typeof TableBody;

interface DirectoryPreviewProps {
    model: PreviewModel;
}

function DirectoryPreview({ model }: DirectoryPreviewProps) {
    const env = useWaveEnv<PreviewEnv>();
    const [searchText, setSearchText] = useState("");
    const [focusIndex, setFocusIndex] = useState(0);
    const [unfilteredData, setUnfilteredData] = useState<FileInfo[]>([]);
    const showHiddenFiles = useAtomValue(model.showHiddenFiles);
    const [selectedPath, setSelectedPath] = useState("");
    const [refreshVersion, setRefreshVersion] = useAtom(model.refreshVersion);
    const conn = useAtomValue(model.connection);
    const connImmediate = useAtomValue(model.connectionImmediate);
    const isLocal = !connImmediate;
    const blockData = useAtomValue(model.blockAtom);
    const finfo = useAtomValue(model.statFile);
    const dirPath = finfo?.path;
    const setErrorMsg = useSetAtom(model.errorMsgAtom);
    const clipboardEntry = useAtomValue(fileClipboardAtom);

    useEffect(() => {
        model.refreshCallback = () => {
            setRefreshVersion((refreshVersion) => refreshVersion + 1);
        };
        return () => {
            model.refreshCallback = null;
        };
    }, [setRefreshVersion]);

    useEffect(
        () =>
            fireAndForget(async () => {
                const entries: FileInfo[] = [];
                try {
                    const remotePath = await model.formatRemoteUri(dirPath, globalStore.get);
                    const stream = env.rpc.FileListStreamCommand(TabRpcClient, { path: remotePath }, null);
                    for await (const chunk of stream) {
                        if (chunk?.fileinfo) {
                            entries.push(...chunk.fileinfo);
                        }
                    }
                    if (finfo?.dir && finfo?.path !== finfo?.dir) {
                        entries.unshift({
                            name: "..",
                            path: finfo.dir,
                            isdir: true,
                            modtime: new Date().getTime(),
                            mimetype: "directory",
                        });
                    }
                } catch (e) {
                    console.error("Directory Read Error", e);
                    setErrorMsg({
                        status: "Cannot Read Directory",
                        text: `${e}`,
                    });
                }
                setUnfilteredData(entries);
            }),
        [conn, dirPath, refreshVersion]
    );

    const filteredData = useMemo(
        () =>
            unfilteredData?.filter((fileInfo) => {
                if (fileInfo.name == null) {
                    console.log("fileInfo.name is null", fileInfo);
                    return false;
                }
                if (!showHiddenFiles && fileInfo.name.startsWith(".") && fileInfo.name != "..") {
                    return false;
                }
                return fileInfo.name.toLowerCase().includes(searchText);
            }) ?? [],
        [unfilteredData, showHiddenFiles, searchText]
    );

    const entryManagerPropsAtom = useState(
        atom<EntryManagerOverlayProps>(null) as PrimitiveAtom<EntryManagerOverlayProps>
    )[0];
    const [entryManagerProps, setEntryManagerProps] = useAtom(entryManagerPropsAtom);

    const startRename = useCallback(
        (targetFinfo: FileInfo) => {
            if (targetFinfo == null || targetFinfo.name === "..") {
                return;
            }
            const path = targetFinfo.path;
            const fileName = path.split("/").at(-1);
            setEntryManagerProps({
                entryManagerType: EntryManagerType.EditName,
                startingValue: fileName,
                onSave: (newName: string) => {
                    if (newName !== fileName) {
                        const lastInstance = path.lastIndexOf(fileName);
                        const newPath = path.substring(0, lastInstance) + newName;
                        handleRename(model, path, newPath, targetFinfo.isdir, setErrorMsg);
                    }
                    setEntryManagerProps(undefined);
                },
            });
        },
        [model, setErrorMsg, setEntryManagerProps]
    );

    const getOperationTargets = useCallback((): FileInfo[] => {
        const selectedPaths = globalStore.get(model.selectedPathsAtom);
        if (selectedPaths.size > 0) {
            return filteredData.filter((f) => selectedPaths.has(f.path) && f.name !== "..");
        }
        const focused = filteredData[focusIndex];
        if (focused == null || focused.name === "..") {
            return [];
        }
        return [focused];
    }, [filteredData, focusIndex, model.selectedPathsAtom]);

    const handleCutOrCopy = useCallback(
        (op: "cut" | "copy", targets: FileInfo[]) => {
            if (!isLocal || targets.length === 0) return;
            writeToFileClipboard(
                op,
                targets.map((f) => ({ path: f.path, isdir: f.isdir })),
                connImmediate
            );
        },
        [isLocal, connImmediate]
    );

    const handlePaste = useCallback(() => {
        if (!isLocal) {
            setErrorMsg({ status: "Paste Not Supported", text: "Paste into remote connections is not supported.", level: "warning" });
            return;
        }
        fireAndForget(async () => {
            const atomEntry = globalStore.get(fileClipboardAtom);
            let sysFiles: { path: string; isdir: boolean }[] | null = null;
            try {
                sysFiles = await getApi().getClipboardFilePaths();
            } catch {
                // older preload may not expose this API; treat as empty
            }
            const source = selectPasteSource(atomEntry, sysFiles);
            if (source === "none") {
                setErrorMsg({ status: "Nothing to Paste", text: "Clipboard has no files.", level: "warning" });
                return;
            }
            let entry = atomEntry;
            if (source === "system") {
                entry = makeClipboardEntry("copy", sysFiles, connImmediate);
                // clear any stale in-app entry to prevent stale cut from firing later
                globalStore.set(fileClipboardAtom, null);
            }
            await handlePasteFiles(model, dirPath, entry, setErrorMsg);
        });
    }, [isLocal, model, dirPath, setErrorMsg, connImmediate]);

    const handleDeleteSelected = useCallback(
        (targets: FileInfo[]) => {
            if (targets.length === 0) return;
            if (isLocal) {
                fireAndForget(() =>
                    handleFilesDeleteToTrash(
                        targets.map((f) => f.path),
                        () => model.refreshCallback?.(),
                        setErrorMsg
                    )
                );
                globalStore.set(model.selectedPathsAtom, new Set<string>());
                return;
            }
            for (const f of targets) {
                handleFileDelete(model, f.path, false, setErrorMsg);
            }
        },
        [isLocal, model, setErrorMsg]
    );

    useEffect(() => {
        model.directoryKeyDownHandler = (waveEvent: WaveKeyboardEvent): boolean => {
            if (checkKeyPressed(waveEvent, "Cmd:f")) {
                globalStore.set(model.directorySearchActive, true);
                return true;
            }
            if (checkKeyPressed(waveEvent, "Escape")) {
                setSearchText("");
                globalStore.set(model.directorySearchActive, false);
                globalStore.set(model.selectedPathsAtom, new Set<string>());
                return;
            }
            if (checkKeyPressed(waveEvent, "Cmd:a")) {
                const allPaths = filteredData.filter((f) => f.name !== "..").map((f) => f.path);
                globalStore.set(model.selectedPathsAtom, new Set(allPaths));
                return true;
            }
            if (checkKeyPressed(waveEvent, "Cmd:c") && isLocal) {
                const targets = getOperationTargets();
                if (targets.length > 0) {
                    handleCutOrCopy("copy", targets);
                    return true;
                }
            }
            if (checkKeyPressed(waveEvent, "Cmd:x") && isLocal) {
                const targets = getOperationTargets();
                if (targets.length > 0) {
                    handleCutOrCopy("cut", targets);
                    return true;
                }
            }
            if (checkKeyPressed(waveEvent, "Cmd:v") && isLocal) {
                handlePaste();
                return true;
            }
            if (checkKeyPressed(waveEvent, "F2")) {
                const targets = getOperationTargets();
                if (targets.length === 1) {
                    startRename(targets[0]);
                    return true;
                }
            }
            if (checkKeyPressed(waveEvent, "Delete") || checkKeyPressed(waveEvent, "Cmd:Backspace")) {
                const targets = getOperationTargets();
                if (targets.length > 0) {
                    handleDeleteSelected(targets);
                    return true;
                }
            }
            if (checkKeyPressed(waveEvent, "ArrowUp")) {
                setFocusIndex((idx) => Math.max(idx - 1, 0));
                return true;
            }
            if (checkKeyPressed(waveEvent, "ArrowDown")) {
                setFocusIndex((idx) => Math.min(idx + 1, filteredData.length - 1));
                return true;
            }
            if (checkKeyPressed(waveEvent, "PageUp")) {
                setFocusIndex((idx) => Math.max(idx - PageJumpSize, 0));
                return true;
            }
            if (checkKeyPressed(waveEvent, "PageDown")) {
                setFocusIndex((idx) => Math.min(idx + PageJumpSize, filteredData.length - 1));
                return true;
            }
            if (checkKeyPressed(waveEvent, "Enter")) {
                if (filteredData.length == 0) {
                    return;
                }
                model.goHistory(selectedPath);
                setSearchText("");
                globalStore.set(model.directorySearchActive, false);
                return true;
            }
            if (checkKeyPressed(waveEvent, "Backspace")) {
                if (searchText.length == 0) {
                    return true;
                }
                setSearchText((current) => current.slice(0, -1));
                return true;
            }
            if (
                checkKeyPressed(waveEvent, "Space") &&
                searchText == "" &&
                PLATFORM == PlatformMacOS &&
                !blockData?.meta?.connection
            ) {
                env.electron.onQuicklook(selectedPath);
                return true;
            }
            if (isCharacterKeyEvent(waveEvent)) {
                setSearchText((current) => current + waveEvent.key);
                return true;
            }
            return false;
        };
        return () => {
            model.directoryKeyDownHandler = null;
        };
    }, [
        filteredData,
        selectedPath,
        searchText,
        isLocal,
        getOperationTargets,
        handleCutOrCopy,
        handlePaste,
        handleDeleteSelected,
        startRename,
    ]);

    useEffect(() => {
        if (filteredData.length != 0 && focusIndex > filteredData.length - 1) {
            setFocusIndex(filteredData.length - 1);
        }
    }, [filteredData]);

    const { refs, floatingStyles, context } = useFloating({
        open: !!entryManagerProps,
        onOpenChange: () => setEntryManagerProps(undefined),
        middleware: [offset(({ rects }) => -rects.reference.height / 2 - rects.floating.height / 2)],
    });

    const handleDropCopy = useCallback(
        async (data: CommandFileCopyData, isDir: boolean) => {
            try {
                await env.rpc.FileCopyCommand(TabRpcClient, data, { timeout: data.opts.timeout });
            } catch (e) {
                console.warn("Copy failed:", e);
                const copyError = `${e}`;
                const allowRetry = copyError.includes(overwriteError) || copyError.includes(mergeError);
                let errorMsg: ErrorMsg;
                if (allowRetry) {
                    errorMsg = {
                        status: "Confirm Overwrite File(s)",
                        text: "This copy operation will overwrite an existing file. Would you like to continue?",
                        level: "warning",
                        buttons: [
                            {
                                text: "Delete Then Copy",
                                onClick: async () => {
                                    data.opts.overwrite = true;
                                    await handleDropCopy(data, isDir);
                                },
                            },
                            {
                                text: "Sync",
                                onClick: async () => {
                                    data.opts.merge = true;
                                    await handleDropCopy(data, isDir);
                                },
                            },
                        ],
                    };
                } else {
                    errorMsg = {
                        status: "Copy Failed",
                        text: copyError,
                        level: "error",
                    };
                }
                setErrorMsg(errorMsg);
            }
            model.refreshCallback();
        },
        [model.refreshCallback]
    );

    const [, drop] = useDrop(
        () => ({
            accept: "FILE_ITEM", //a name of file drop type
            canDrop: (_, monitor) => {
                const dragItem = monitor.getItem<DraggedFile>();
                // drop if not current dir is the parent directory of the dragged item
                // requires absolute path
                if (monitor.isOver({ shallow: false }) && dragItem.absParent !== dirPath) {
                    return true;
                }
                return false;
            },
            drop: async (draggedFile: DraggedFile, monitor) => {
                if (!monitor.didDrop()) {
                    const timeoutYear = 31536000000; // one year
                    const opts: FileCopyOpts = {
                        timeout: timeoutYear,
                    };
                    const desturi = await model.formatRemoteUri(dirPath, globalStore.get);
                    const data: CommandFileCopyData = {
                        srcuri: draggedFile.uri,
                        desturi,
                        opts,
                    };
                    await handleDropCopy(data, draggedFile.isDir);
                }
            },
            // TODO: mabe add a hover option?
        }),
        [dirPath, model.formatRemoteUri, model.refreshCallback]
    );

    useEffect(() => {
        drop(refs.reference);
    }, [refs.reference]);

    const dismiss = useDismiss(context);
    const { getReferenceProps, getFloatingProps } = useInteractions([dismiss]);

    const newFile = useCallback(() => {
        setEntryManagerProps({
            entryManagerType: EntryManagerType.NewFile,
            onSave: (newName: string) => {
                console.log(`newFile: ${newName}`);
                fireAndForget(async () => {
                    await env.rpc.FileCreateCommand(
                        TabRpcClient,
                        {
                            info: {
                                path: await model.formatRemoteUri(`${dirPath}/${newName}`, globalStore.get),
                            },
                        },
                        null
                    );
                    model.refreshCallback();
                });
                setEntryManagerProps(undefined);
            },
        });
    }, [dirPath]);
    const newDirectory = useCallback(() => {
        setEntryManagerProps({
            entryManagerType: EntryManagerType.NewDirectory,
            onSave: (newName: string) => {
                console.log(`newDirectory: ${newName}`);
                fireAndForget(async () => {
                    await env.rpc.FileMkdirCommand(TabRpcClient, {
                        info: {
                            path: await model.formatRemoteUri(`${dirPath}/${newName}`, globalStore.get),
                        },
                    });
                    model.refreshCallback();
                });
                setEntryManagerProps(undefined);
            },
        });
    }, [dirPath]);

    const handleFileContextMenu = useCallback(
        (e: any) => {
            e.preventDefault();
            e.stopPropagation();
            const menu: ContextMenuItem[] = [
                {
                    label: "New File",
                    click: () => {
                        newFile();
                    },
                },
                {
                    label: "New Folder",
                    click: () => {
                        newDirectory();
                    },
                },
                { type: "separator" },
                {
                    label: "Paste",
                    enabled: isLocal,
                    click: () => handlePaste(),
                },
                { type: "separator" },
            ];
            addOpenMenuItems(menu, conn, finfo);

            ContextMenuModel.getInstance().showContextMenu(menu, e);
        },
        [setRefreshVersion, conn, newFile, newDirectory, dirPath, isLocal, clipboardEntry, connImmediate, handlePaste]
    );

    return (
        <Fragment>
            <div
                ref={refs.setReference}
                className="dir-table-container"
                tabIndex={0}
                style={{ outline: "none" }}
                onChangeCapture={(e) => {
                    const event = e as React.ChangeEvent<HTMLInputElement>;
                    if (!entryManagerProps) {
                        setSearchText(event.target.value.toLowerCase());
                    }
                }}
                {...getReferenceProps()}
                onContextMenu={(e) => handleFileContextMenu(e)}
                onClick={() => setEntryManagerProps(undefined)}
                onCopy={(e) => {
                    if (!isLocal) return;
                    const tgt = e.target as HTMLElement;
                    if (tgt?.tagName === "INPUT" || tgt?.tagName === "TEXTAREA") return;
                    const targets = getOperationTargets();
                    if (targets.length === 0) return;
                    e.preventDefault();
                    handleCutOrCopy("copy", targets);
                }}
                onCut={(e) => {
                    if (!isLocal) return;
                    const tgt = e.target as HTMLElement;
                    if (tgt?.tagName === "INPUT" || tgt?.tagName === "TEXTAREA") return;
                    const targets = getOperationTargets();
                    if (targets.length === 0) return;
                    e.preventDefault();
                    handleCutOrCopy("cut", targets);
                }}
                onPaste={(e) => {
                    if (!isLocal) return;
                    const tgt = e.target as HTMLElement;
                    if (tgt?.tagName === "INPUT" || tgt?.tagName === "TEXTAREA") return;
                    e.preventDefault();
                    handlePaste();
                }}
            >
                <DirectoryTable
                    model={model}
                    data={filteredData}
                    search={searchText}
                    focusIndex={focusIndex}
                    setFocusIndex={setFocusIndex}
                    setSearch={setSearchText}
                    setSelectedPath={setSelectedPath}
                    setRefreshVersion={setRefreshVersion}
                    entryManagerOverlayPropsAtom={entryManagerPropsAtom}
                    newFile={newFile}
                    newDirectory={newDirectory}
                    isLocal={isLocal}
                    handlePaste={handlePaste}
                    handleCutOrCopy={handleCutOrCopy}
                    handleDeleteSelected={handleDeleteSelected}
                />
            </div>
            {entryManagerProps && (
                <EntryManagerOverlay
                    {...entryManagerProps}
                    forwardRef={refs.setFloating}
                    style={floatingStyles}
                    getReferenceProps={getFloatingProps}
                    onCancel={() => setEntryManagerProps(undefined)}
                />
            )}
        </Fragment>
    );
}

export { DirectoryPreview };
