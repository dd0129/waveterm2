// Copyright 2026, Command Line Inc.
// SPDX-License-Identifier: Apache-2.0

import * as jotai from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Todo } from "./todo-model";

let mockConfigHandler: (() => void) | null = null;
const mockUnsubscribe = vi.fn();
const mockFileReadCommand = vi.fn();
const mockFileWriteCommand = vi.fn();
const mockGetConfigDir = vi.fn(() => "/cfg");

const mockStore = {
    get: vi.fn((atom: any) => atom.init),
    set: vi.fn(),
};

beforeEach(() => {
    vi.resetModules();
    mockConfigHandler = null;
    mockUnsubscribe.mockReset();
    mockFileReadCommand.mockReset();
    mockFileWriteCommand.mockReset();
    mockGetConfigDir.mockReset();
    mockGetConfigDir.mockReturnValue("/cfg");
    mockStore.get.mockReset();
    mockStore.get.mockImplementation((atom: any) => atom.init);
    mockStore.set.mockReset();

    vi.doMock("@/app/store/wps", () => ({
        waveEventSubscribeSingle: vi.fn((sub: any) => {
            if (sub.eventType === "config") mockConfigHandler = sub.handler;
            return mockUnsubscribe;
        }),
    }));
    vi.doMock("@/app/store/global", () => ({
        getApi: vi.fn(() => ({ getConfigDir: mockGetConfigDir })),
    }));
    vi.doMock("@/app/store/jotaiStore", () => ({
        globalStore: mockStore,
    }));
    vi.doMock("@/app/store/wshclientapi", () => ({
        RpcApi: {
            FileReadCommand: mockFileReadCommand,
            FileWriteCommand: mockFileWriteCommand,
        },
    }));
    vi.doMock("@/app/store/wshrpcutil", () => ({
        TabRpcClient: {},
    }));
    vi.doMock("@/util/util", () => ({
        base64ToString: (s: string) => s,
        stringToBase64: (s: string) => s,
    }));
});

afterEach(() => {
    vi.clearAllMocks();
});

describe("TodoModel", () => {
    it("is a singleton — getInstance returns same instance", async () => {
        const { TodoModel } = await import("./todo-model");
        const a = TodoModel.getInstance();
        const b = TodoModel.getInstance();
        expect(a).toBe(b);
        TodoModel.resetInstance();
    });

    it("subscribes to config event on construction", async () => {
        const { waveEventSubscribeSingle } = await import("@/app/store/wps");
        const { TodoModel } = await import("./todo-model");
        TodoModel.getInstance();
        expect(waveEventSubscribeSingle).toHaveBeenCalledWith(
            expect.objectContaining({ eventType: "config" })
        );
        TodoModel.resetInstance();
    });

    it("cleanup() unsubscribes", async () => {
        const { TodoModel } = await import("./todo-model");
        const model = TodoModel.getInstance();
        model.cleanup();
        expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
        TodoModel.resetInstance();
    });

    it("config event triggers load()", async () => {
        const { TodoModel } = await import("./todo-model");
        TodoModel.getInstance();
        mockFileReadCommand.mockResolvedValue({ data64: JSON.stringify({ version: 1, todos: [] }) });
        mockConfigHandler!();
        // load is async; just verify FileReadCommand gets called
        await vi.waitFor(() => expect(mockFileReadCommand).toHaveBeenCalled());
        TodoModel.resetInstance();
    });

    it("config event skips load() while a save is in flight (race guard)", async () => {
        const { TodoModel } = await import("./todo-model");
        const model = TodoModel.getInstance();
        model.saveInFlight = 1;
        mockFileReadCommand.mockResolvedValue({ data64: JSON.stringify({ version: 1, todos: [] }) });
        mockConfigHandler!();
        expect(mockFileReadCommand).not.toHaveBeenCalled();
        TodoModel.resetInstance();
    });

    it("load() restores manually-added empty projects from the projects field", async () => {
        const { TodoModel } = await import("./todo-model");
        const model = TodoModel.getInstance();
        mockFileReadCommand.mockResolvedValue({
            data64: JSON.stringify({ version: 1, todos: [], projects: ["alpha", "beta"] }),
        });
        await model.load();
        const setExtraCall = mockStore.set.mock.calls.find((c) => c[0] === model.extraProjectsAtom);
        expect(setExtraCall![1]).toEqual(["alpha", "beta"]);
        TodoModel.resetInstance();
    });

    describe("load()", () => {
        it("parses {version, todos} format and sets todosAtom", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const todos = [{ id: "1", project: "p", text: "t", status: "todo", owner: "me", createdts: 100 }];
            mockFileReadCommand.mockResolvedValue({ data64: JSON.stringify({ version: 1, todos }) });
            await model.load();
            const setTodosCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            expect(setTodosCall![1]).toEqual(todos);
            TodoModel.resetInstance();
        });

        it("parses bare array format", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const todos = [{ id: "2", project: "p2", text: "t2", status: "done", owner: "claude", createdts: 200 }];
            mockFileReadCommand.mockResolvedValue({ data64: JSON.stringify(todos) });
            await model.load();
            const setTodosCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            expect(setTodosCall![1]).toEqual(todos);
            TodoModel.resetInstance();
        });

        it("preserves in-memory todos when FileReadCommand throws (read error)", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            mockFileReadCommand.mockRejectedValue(new Error("file not found"));
            await expect(model.load()).resolves.toBeUndefined();
            // Data-loss guard: a read failure must NOT wipe todosAtom (next save() would persist []).
            const setTodosCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            expect(setTodosCall).toBeUndefined();
            const setLoadedCall = mockStore.set.mock.calls.find((c) => c[0] === model.loadedAtom);
            expect(setLoadedCall![1]).toBe(true);
            TodoModel.resetInstance();
        });

        it("returns [] when data64 is empty string", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            mockFileReadCommand.mockResolvedValue({ data64: "" });
            await model.load();
            const setTodosCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            expect(setTodosCall![1]).toEqual([]);
            TodoModel.resetInstance();
        });

        it("preserves in-memory todos when JSON is invalid (partial external write)", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            mockFileReadCommand.mockResolvedValue({ data64: "not valid json{{" });
            await expect(model.load()).resolves.toBeUndefined();
            // A CLI agent caught mid-write leaves partial JSON; parse throws — must not wipe data.
            const setTodosCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            expect(setTodosCall).toBeUndefined();
            TodoModel.resetInstance();
        });

        it("sets loadedAtom=true at end", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            mockFileReadCommand.mockResolvedValue({ data64: JSON.stringify({ version: 1, todos: [] }) });
            await model.load();
            const setLoadedCall = mockStore.set.mock.calls.find((c) => c[0] === model.loadedAtom);
            expect(setLoadedCall![1]).toBe(true);
            TodoModel.resetInstance();
        });
    });

    describe("addTodo()", () => {
        it("creates todo with correct shape", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            mockStore.get.mockReturnValue([]);
            mockFileWriteCommand.mockResolvedValue(undefined);
            const before = Date.now();
            model.addTodo("myproject", "do something");
            const after = Date.now();
            const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            expect(setCall).toBeTruthy();
            const newList: any[] = setCall![1];
            expect(newList).toHaveLength(1);
            const todo = newList[0];
            expect(todo.project).toBe("myproject");
            expect(todo.text).toBe("do something");
            expect(todo.status).toBe("todo");
            expect(todo.owner).toBe("me");
            expect(typeof todo.id).toBe("string");
            expect(todo.createdts).toBeGreaterThanOrEqual(before);
            expect(todo.createdts).toBeLessThanOrEqual(after);
            expect(todo.donets).toBeUndefined();
            TodoModel.resetInstance();
        });

        it("ignores blank text", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            model.addTodo("p", "");
            model.addTodo("p", "   ");
            expect(mockStore.set).not.toHaveBeenCalledWith(model.todosAtom, expect.anything());
            TodoModel.resetInstance();
        });

        it("appends to existing todos", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const existing = [{ id: "x", project: "p", text: "old", status: "todo", owner: "me", createdts: 1 }];
            mockStore.get.mockReturnValue(existing);
            mockFileWriteCommand.mockResolvedValue(undefined);
            model.addTodo("p", "new todo");
            const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            expect(setCall![1]).toHaveLength(2);
            // existing[0] had no `order` yet, so adding a sibling backfills it onto the integer scale.
            expect(setCall![1][0]).toEqual({ ...existing[0], order: 0 });
            expect(setCall![1][1].order).toBe(1);
            TodoModel.resetInstance();
        });
    });

    describe("toggleDone()", () => {
        it("flips todo->done and sets donets", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const todos = [{ id: "t1", project: "p", text: "x", status: "todo", owner: "me", createdts: 1 }];
            mockStore.get.mockReturnValue(todos);
            mockFileWriteCommand.mockResolvedValue(undefined);
            const before = Date.now();
            model.toggleDone("t1");
            const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            const updated: any[] = setCall![1];
            expect(updated[0].status).toBe("done");
            expect(updated[0].donets).toBeGreaterThanOrEqual(before);
            TodoModel.resetInstance();
        });

        it("flips done->todo and clears donets", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const todos = [{ id: "t2", project: "p", text: "x", status: "done", owner: "me", createdts: 1, donets: 999 }];
            mockStore.get.mockReturnValue(todos);
            mockFileWriteCommand.mockResolvedValue(undefined);
            model.toggleDone("t2");
            const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            const updated: any[] = setCall![1];
            expect(updated[0].status).toBe("todo");
            expect(updated[0].donets).toBeUndefined();
            TodoModel.resetInstance();
        });
    });

    describe("removeTodo()", () => {
        it("removes the todo by id", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const todos = [
                { id: "keep", project: "p", text: "keep", status: "todo", owner: "me", createdts: 1 },
                { id: "del", project: "p", text: "del", status: "todo", owner: "me", createdts: 2 },
            ];
            mockStore.get.mockReturnValue(todos);
            mockFileWriteCommand.mockResolvedValue(undefined);
            model.removeTodo("del");
            const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            expect(setCall![1]).toHaveLength(1);
            expect(setCall![1][0].id).toBe("keep");
            TodoModel.resetInstance();
        });
    });

    describe("setTodoLink()", () => {
        it("sets refUrl on the matching todo, trimmed", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const todos = [{ id: "t1", project: "p", text: "x", status: "todo", owner: "me", createdts: 1 }];
            mockStore.get.mockReturnValue(todos);
            mockFileWriteCommand.mockResolvedValue(undefined);
            model.setTodoLink("t1", "  https://example.com/doc  ");
            const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            expect(setCall![1][0].refUrl).toBe("https://example.com/doc");
            TodoModel.resetInstance();
        });

        it("clears refUrl when passed an empty/whitespace url", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const todos = [
                { id: "t1", project: "p", text: "x", status: "todo", owner: "me", createdts: 1, refUrl: "https://old" },
            ];
            mockStore.get.mockReturnValue(todos);
            mockFileWriteCommand.mockResolvedValue(undefined);
            model.setTodoLink("t1", "   ");
            const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            expect(setCall![1][0].refUrl).toBeUndefined();
            TodoModel.resetInstance();
        });

        it("leaves other todos untouched", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const todos = [
                { id: "t1", project: "p", text: "x", status: "todo", owner: "me", createdts: 1 },
                { id: "t2", project: "p", text: "y", status: "todo", owner: "me", createdts: 2 },
            ];
            mockStore.get.mockReturnValue(todos);
            mockFileWriteCommand.mockResolvedValue(undefined);
            model.setTodoLink("t1", "https://example.com");
            const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            expect(setCall![1][1]).toEqual(todos[1]);
            TodoModel.resetInstance();
        });
    });

    describe("selectProject() / addProject()", () => {
        it("selectProject sets selectedProjectAtom", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            model.selectProject("myproj");
            expect(mockStore.set).toHaveBeenCalledWith(model.selectedProjectAtom, "myproj");
            TodoModel.resetInstance();
        });

        it("addProject adds trimmed name to extraProjectsAtom", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            mockStore.get.mockReturnValue([]);
            model.addProject("  NewProj  ");
            const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.extraProjectsAtom);
            expect(setCall![1]).toContain("NewProj");
            TodoModel.resetInstance();
        });

        it("addProject ignores blank name", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            model.addProject("");
            model.addProject("   ");
            expect(mockStore.set).not.toHaveBeenCalledWith(model.extraProjectsAtom, expect.anything());
            TodoModel.resetInstance();
        });

        it("addProject ignores duplicate name", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            mockStore.get.mockReturnValue(["AlreadyThere"]);
            model.addProject("AlreadyThere");
            expect(mockStore.set).not.toHaveBeenCalledWith(model.extraProjectsAtom, expect.anything());
            TodoModel.resetInstance();
        });
    });

    describe("save()", () => {
        it("writes {version:1, todos, projects, projectOrder} encoded as base64 to todos.json", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const todos = [{ id: "s1", project: "p", text: "t", status: "todo", owner: "me", createdts: 1 }];
            mockStore.get.mockImplementation((atom: any) => (atom === model.todosAtom ? todos : []));
            mockFileWriteCommand.mockResolvedValue(undefined);
            await model.save();
            expect(mockFileWriteCommand).toHaveBeenCalledWith(
                expect.anything(),
                expect.objectContaining({
                    info: { path: "/cfg/todos.json" },
                    data64: JSON.stringify({ version: 1, todos, projects: [], projectOrder: [] }, null, 2),
                })
            );
            TodoModel.resetInstance();
        });
    });

    describe("reorderProjects()", () => {
        it("sets projectOrderAtom to the given order and saves", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            mockFileWriteCommand.mockResolvedValue(undefined);
            model.reorderProjects(["beta", "alpha"]);
            expect(mockStore.set).toHaveBeenCalledWith(model.projectOrderAtom, ["beta", "alpha"]);
            TodoModel.resetInstance();
        });
    });

    describe("reorderTodos()", () => {
        it("re-stamps order for the given project only, leaving other projects untouched", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const todos = [
                { id: "a1", project: "p", text: "a", status: "todo", owner: "me", createdts: 1, order: 0 },
                { id: "a2", project: "p", text: "b", status: "todo", owner: "me", createdts: 2, order: 1 },
                { id: "b1", project: "other", text: "c", status: "todo", owner: "me", createdts: 3, order: 0 },
            ];
            mockStore.get.mockReturnValue(todos);
            mockFileWriteCommand.mockResolvedValue(undefined);
            model.reorderTodos("p", ["a2", "a1"]);
            const setCall = mockStore.set.mock.calls.find((c) => c[0] === model.todosAtom);
            const updated: any[] = setCall![1];
            expect(updated.find((t) => t.id === "a2").order).toBe(0);
            expect(updated.find((t) => t.id === "a1").order).toBe(1);
            expect(updated.find((t) => t.id === "b1").order).toBe(0);
            TodoModel.resetInstance();
        });
    });

    describe("projectsAtom (derived)", () => {
        it("groups todos by project with correct counts and flags", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const todos: Todo[] = [
                { id: "1", project: "alpha", text: "a", status: "todo", owner: "me", createdts: 1 },
                { id: "2", project: "alpha", text: "b", status: "done", owner: "me", createdts: 2 },
                { id: "3", project: "alpha", text: "c", status: "running", owner: "claude", createdts: 3 },
                { id: "4", project: "beta", text: "d", status: "waiting", owner: "codex", createdts: 4 },
            ];
            const store = jotai.createStore();
            store.set(model.todosAtom, todos);
            store.set(model.extraProjectsAtom, []);
            const projects = store.get(model.projectsAtom);
            expect(projects).toHaveLength(2);
            const alpha = projects.find((p) => p.name === "alpha")!;
            expect(alpha.total).toBe(3);
            expect(alpha.done).toBe(1);
            expect(alpha.hasRunning).toBe(true);
            expect(alpha.hasWaiting).toBe(false);
            const beta = projects.find((p) => p.name === "beta")!;
            expect(beta.total).toBe(1);
            expect(beta.done).toBe(0);
            expect(beta.hasRunning).toBe(false);
            expect(beta.hasWaiting).toBe(true);
            TodoModel.resetInstance();
        });

        it("includes manually-added empty project with 0 todos", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const store = jotai.createStore();
            store.set(model.todosAtom, []);
            store.set(model.extraProjectsAtom, ["EmptyProj"]);
            const projects = store.get(model.projectsAtom);
            expect(projects).toHaveLength(1);
            expect(projects[0]).toEqual({ name: "EmptyProj", total: 0, done: 0, hasRunning: false, hasWaiting: false });
            TodoModel.resetInstance();
        });

        it("sorts projects by name ascending", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const store = jotai.createStore();
            store.set(model.todosAtom, [
                { id: "1", project: "zulu", text: "x", status: "todo", owner: "me", createdts: 1 },
                { id: "2", project: "alpha", text: "y", status: "todo", owner: "me", createdts: 2 },
                { id: "3", project: "mike", text: "z", status: "todo", owner: "me", createdts: 3 },
            ]);
            store.set(model.extraProjectsAtom, []);
            const names = store.get(model.projectsAtom).map((p) => p.name);
            expect(names).toEqual(["alpha", "mike", "zulu"]);
            TodoModel.resetInstance();
        });

        it("respects projectOrderAtom, appending new/unknown projects alphabetically at the end", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const store = jotai.createStore();
            store.set(model.todosAtom, [
                { id: "1", project: "zulu", text: "x", status: "todo", owner: "me", createdts: 1 },
                { id: "2", project: "alpha", text: "y", status: "todo", owner: "me", createdts: 2 },
                { id: "3", project: "mike", text: "z", status: "todo", owner: "me", createdts: 3 },
            ]);
            store.set(model.extraProjectsAtom, []);
            store.set(model.projectOrderAtom, ["zulu", "alpha"]);
            const names = store.get(model.projectsAtom).map((p) => p.name);
            expect(names).toEqual(["zulu", "alpha", "mike"]);
            TodoModel.resetInstance();
        });
    });

    describe("selectedTodosAtom (derived)", () => {
        it("returns [] when selectedProject is empty string", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const store = jotai.createStore();
            store.set(model.selectedProjectAtom, "");
            store.set(model.todosAtom, [
                { id: "1", project: "p", text: "t", status: "todo", owner: "me", createdts: 1 },
            ]);
            expect(store.get(model.selectedTodosAtom)).toEqual([]);
            TodoModel.resetInstance();
        });

        it("filters by selected project", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const store = jotai.createStore();
            store.set(model.selectedProjectAtom, "proj-a");
            store.set(model.todosAtom, [
                { id: "1", project: "proj-a", text: "a1", status: "todo", owner: "me", createdts: 1 },
                { id: "2", project: "proj-b", text: "b1", status: "todo", owner: "me", createdts: 2 },
                { id: "3", project: "proj-a", text: "a2", status: "done", owner: "me", createdts: 3 },
            ]);
            const selected = store.get(model.selectedTodosAtom);
            expect(selected).toHaveLength(2);
            expect(selected.every((t) => t.project === "proj-a")).toBe(true);
            TodoModel.resetInstance();
        });

        it("sorts undone first, then by createdts asc within each group", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const store = jotai.createStore();
            store.set(model.selectedProjectAtom, "p");
            store.set(model.todosAtom, [
                { id: "d1", project: "p", text: "done1", status: "done", owner: "me", createdts: 10 },
                { id: "u2", project: "p", text: "undone2", status: "todo", owner: "me", createdts: 20 },
                { id: "u1", project: "p", text: "undone1", status: "running", owner: "claude", createdts: 5 },
                { id: "d2", project: "p", text: "done2", status: "done", owner: "me", createdts: 15 },
            ]);
            const ids = store.get(model.selectedTodosAtom).map((t) => t.id);
            // undone (u1 createdts=5, u2 createdts=20) before done (d1 createdts=10, d2 createdts=15)
            expect(ids).toEqual(["u1", "u2", "d1", "d2"]);
            TodoModel.resetInstance();
        });

        it("sorts by explicit order field when present, overriding createdts", async () => {
            const { TodoModel } = await import("./todo-model");
            const model = TodoModel.getInstance();
            const store = jotai.createStore();
            store.set(model.selectedProjectAtom, "p");
            store.set(model.todosAtom, [
                { id: "u1", project: "p", text: "first-created", status: "todo", owner: "me", createdts: 5, order: 2 },
                { id: "u2", project: "p", text: "second-created", status: "todo", owner: "me", createdts: 10, order: 0 },
            ]);
            const ids = store.get(model.selectedTodosAtom).map((t) => t.id);
            expect(ids).toEqual(["u2", "u1"]);
            TodoModel.resetInstance();
        });
    });
});
