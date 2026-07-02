// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import { getApi } from "@/app/store/global";
import { globalStore } from "@/app/store/jotaiStore";
import { waveEventSubscribeSingle } from "@/app/store/wps";
import { RpcApi } from "@/app/store/wshclientapi";
import { TabRpcClient } from "@/app/store/wshrpcutil";
import { base64ToString, stringToBase64 } from "@/util/util";
import * as jotai from "jotai";

export type TodoStatus = "todo" | "running" | "waiting" | "done";
export type TodoOwner = "me" | "claude" | "codex";

export type Todo = {
    id: string;
    project: string;
    text: string;
    status: TodoStatus;
    owner: TodoOwner;
    createdts: number;
    donets?: number;
    blockid?: string;
    tool?: string;
    order?: number;
    refUrl?: string;
};

export type ProjectSummary = {
    name: string;
    total: number;
    done: number;
    hasRunning: boolean;
    hasWaiting: boolean;
};

function todoSortCompare(a: Todo, b: Todo): number {
    const aDone = a.status === "done" ? 1 : 0;
    const bDone = b.status === "done" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    const aOrder = a.order ?? a.createdts;
    const bOrder = b.order ?? b.createdts;
    return aOrder - bOrder;
}

// Todos created before the "order" field existed (or never dragged) fall back to sorting by
// createdts. Mixing that fallback with freshly-assigned small integer order values would put new
// items first, so whenever we're about to hand out a new order value we backfill the whole
// project onto the integer scale first.
function normalizeProjectOrder(project: string, todos: Todo[]): Todo[] {
    const needsBackfill = todos.some((t) => t.project === project && t.order == null);
    if (!needsBackfill) return todos;
    const sorted = todos.filter((t) => t.project === project).sort(todoSortCompare);
    const orderMap = new Map(sorted.map((t, idx) => [t.id, idx]));
    return todos.map((t) => (t.project === project ? { ...t, order: orderMap.get(t.id)! } : t));
}

export class TodoModel {
    private static instance: TodoModel | null = null;

    todosAtom: jotai.PrimitiveAtom<Todo[]> = jotai.atom([]) as jotai.PrimitiveAtom<Todo[]>;
    selectedProjectAtom: jotai.PrimitiveAtom<string> = jotai.atom("") as jotai.PrimitiveAtom<string>;
    loadedAtom: jotai.PrimitiveAtom<boolean> = jotai.atom(false) as jotai.PrimitiveAtom<boolean>;
    extraProjectsAtom: jotai.PrimitiveAtom<string[]> = jotai.atom([]) as jotai.PrimitiveAtom<string[]>;
    projectOrderAtom: jotai.PrimitiveAtom<string[]> = jotai.atom([]) as jotai.PrimitiveAtom<string[]>;

    projectsAtom!: jotai.Atom<ProjectSummary[]>;
    selectedTodosAtom!: jotai.Atom<Todo[]>;

    unsub: (() => void) | null = null;
    saveInFlight = 0;

    private constructor() {
        this.projectsAtom = jotai.atom((get) => {
            const todos = get(this.todosAtom);
            const extra = get(this.extraProjectsAtom);
            const order = get(this.projectOrderAtom);
            const map = new Map<string, ProjectSummary>();

            for (const todo of todos) {
                if (typeof todo?.project !== "string" || todo.project === "") continue;
                if (!map.has(todo.project)) {
                    map.set(todo.project, { name: todo.project, total: 0, done: 0, hasRunning: false, hasWaiting: false });
                }
                const ps = map.get(todo.project)!;
                ps.total++;
                if (todo.status === "done") ps.done++;
                if (todo.status === "running") ps.hasRunning = true;
                if (todo.status === "waiting") ps.hasWaiting = true;
            }

            for (const name of extra) {
                if (!map.has(name)) {
                    map.set(name, { name, total: 0, done: 0, hasRunning: false, hasWaiting: false });
                }
            }

            // Manually-ordered names come first (drag-to-reorder); any project the user hasn't
            // touched an order for yet (new project) is appended alphabetically at the end.
            const known = order.filter((name) => map.has(name));
            const unknown = Array.from(map.keys())
                .filter((name) => !order.includes(name))
                .sort((a, b) => a.localeCompare(b));
            return [...known, ...unknown].map((name) => map.get(name)!);
        });

        this.selectedTodosAtom = jotai.atom((get) => {
            const project = get(this.selectedProjectAtom);
            if (!project) return [];
            const todos = get(this.todosAtom);
            return todos.filter((t) => t.project === project).sort(todoSortCompare);
        });

        this.unsub = waveEventSubscribeSingle({
            eventType: "config",
            handler: () => {
                // fsnotify fires on every config-dir change (settings.json, themes, …). Reading
                // todos.json while our own write is still in flight would clobber a just-added todo
                // with a stale on-disk snapshot, so defer the reload until the save settles.
                if (this.saveInFlight > 0) return;
                this.load();
            },
        });
    }

    static getInstance(): TodoModel {
        if (!TodoModel.instance) {
            TodoModel.instance = new TodoModel();
        }
        return TodoModel.instance;
    }

    static resetInstance(): void {
        TodoModel.instance?.cleanup();
        TodoModel.instance = null;
    }

    async load(): Promise<void> {
        const path = getApi().getConfigDir() + "/todos.json";
        try {
            const result = await RpcApi.FileReadCommand(TabRpcClient, { info: { path } });
            const text = result?.data64 ? base64ToString(result.data64) : "";
            if (!text?.trim()) {
                globalStore.set(this.todosAtom, []);
                globalStore.set(this.extraProjectsAtom, []);
                globalStore.set(this.projectOrderAtom, []);
                globalStore.set(this.loadedAtom, true);
                return;
            }
            const parsed = JSON.parse(text);
            const todos: Todo[] = Array.isArray(parsed)
                ? parsed
                : Array.isArray(parsed?.todos)
                  ? parsed.todos
                  : [];
            const projects: string[] = Array.isArray(parsed?.projects)
                ? parsed.projects.filter((p: any) => typeof p === "string" && p !== "")
                : [];
            const projectOrder: string[] = Array.isArray(parsed?.projectOrder)
                ? parsed.projectOrder.filter((p: any) => typeof p === "string" && p !== "")
                : [];
            globalStore.set(this.todosAtom, todos);
            globalStore.set(this.extraProjectsAtom, projects);
            globalStore.set(this.projectOrderAtom, projectOrder);
        } catch {
            // Read/parse failed — a transient RPC error, or a CLI agent caught mid-write leaving
            // partial JSON. Preserve the in-memory list: wiping it here would let the next save()
            // persist [] and permanently destroy the user's todos.
        }
        globalStore.set(this.loadedAtom, true);
    }

    async save(): Promise<void> {
        const path = getApi().getConfigDir() + "/todos.json";
        const todos = globalStore.get(this.todosAtom) ?? [];
        const projects = globalStore.get(this.extraProjectsAtom) ?? [];
        const projectOrder = globalStore.get(this.projectOrderAtom) ?? [];
        const data64 = stringToBase64(JSON.stringify({ version: 1, todos, projects, projectOrder }, null, 2));
        this.saveInFlight++;
        try {
            await RpcApi.FileWriteCommand(TabRpcClient, { info: { path }, data64 });
        } catch {
            // Callers fire-and-forget; a failed write must neither throw nor wipe in-memory state.
        } finally {
            this.saveInFlight--;
        }
    }

    addTodo(project: string, text: string): void {
        if (!text?.trim()) return;
        const todos = normalizeProjectOrder(project, globalStore.get(this.todosAtom) ?? []);
        const maxOrder = todos
            .filter((t) => t.project === project)
            .reduce((max, t) => Math.max(max, t.order ?? -1), -1);
        const todo: Todo = {
            id: crypto.randomUUID(),
            project,
            text,
            status: "todo",
            owner: "me",
            createdts: Date.now(),
            order: maxOrder + 1,
        };
        globalStore.set(this.todosAtom, [...todos, todo]);
        void this.save();
    }

    // Called live while dragging (for immediate visual feedback) and again on drop; either way it
    // simply re-stamps every todo in the project with its new index, so dropping mid-drag is safe.
    reorderTodos(project: string, orderedIds: string[]): void {
        const todos = globalStore.get(this.todosAtom) ?? [];
        const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
        const updated = todos.map((t) =>
            t.project === project && orderMap.has(t.id) ? { ...t, order: orderMap.get(t.id)! } : t
        );
        globalStore.set(this.todosAtom, updated);
        void this.save();
    }

    reorderProjects(names: string[]): void {
        globalStore.set(this.projectOrderAtom, names);
        void this.save();
    }

    toggleDone(id: string): void {
        const todos = globalStore.get(this.todosAtom) ?? [];
        const updated = todos.map((t) => {
            if (t.id !== id) return t;
            if (t.status === "done") {
                const { donets: _donets, ...rest } = t;
                return { ...rest, status: "todo" as TodoStatus };
            }
            return { ...t, status: "done" as TodoStatus, donets: Date.now() };
        });
        globalStore.set(this.todosAtom, updated);
        void this.save();
    }

    // Pass an empty/whitespace-only url to clear the link.
    setTodoLink(id: string, url: string): void {
        const trimmed = url?.trim();
        const todos = globalStore.get(this.todosAtom) ?? [];
        const updated = todos.map((t) => {
            if (t.id !== id) return t;
            if (!trimmed) {
                const { refUrl: _refUrl, ...rest } = t;
                return rest;
            }
            return { ...t, refUrl: trimmed };
        });
        globalStore.set(this.todosAtom, updated);
        void this.save();
    }

    removeTodo(id: string): void {
        const todos = globalStore.get(this.todosAtom) ?? [];
        globalStore.set(this.todosAtom, todos.filter((t) => t.id !== id));
        void this.save();
    }

    selectProject(name: string): void {
        globalStore.set(this.selectedProjectAtom, name);
    }

    addProject(name: string): void {
        const trimmed = name?.trim();
        if (!trimmed) return;
        const extra = globalStore.get(this.extraProjectsAtom) ?? [];
        if (extra.includes(trimmed)) return;
        globalStore.set(this.extraProjectsAtom, [...extra, trimmed]);
        void this.save();
    }

    cleanup(): void {
        this.unsub?.();
        this.unsub = null;
    }
}
