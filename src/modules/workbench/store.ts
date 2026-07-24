import { create } from "zustand";
import type { TestResult } from "@/modules/runner/types";

export type BootPhase =
  | "idle"
  | "booting"
  | "mounting"
  | "installing"
  | "starting"
  | "ready"
  | "error";

interface WorkbenchState {
  phase: BootPhase;
  phaseMessage: string;
  files: Record<string, string>;
  openPaths: string[];
  activePath: string | null;
  serverUrl: string | null;
  readonly: boolean;
  testResults: TestResult[] | null;
  runningTests: boolean;

  setPhase: (phase: BootPhase, message?: string) => void;
  setFiles: (files: Record<string, string>) => void;
  updateFile: (path: string, content: string) => void;
  openFile: (path: string) => void;
  closeFile: (path: string) => void;
  setActivePath: (path: string | null) => void;
  setServerUrl: (url: string | null) => void;
  setReadonly: (readonly: boolean) => void;
  setTestResults: (results: TestResult[] | null) => void;
  setRunningTests: (running: boolean) => void;
  reset: () => void;
}

const initialState = {
  phase: "idle" as BootPhase,
  phaseMessage: "",
  files: {},
  openPaths: [],
  activePath: null,
  serverUrl: null,
  readonly: false,
  testResults: null,
  runningTests: false,
};

export const useWorkbenchStore = create<WorkbenchState>((set) => ({
  ...initialState,

  setPhase: (phase, message = "") => set({ phase, phaseMessage: message }),
  setFiles: (files) => set({ files }),
  updateFile: (path, content) =>
    set((state) => ({ files: { ...state.files, [path]: content } })),
  openFile: (path) =>
    set((state) => ({
      openPaths: state.openPaths.includes(path)
        ? state.openPaths
        : [...state.openPaths, path],
      activePath: path,
    })),
  closeFile: (path) =>
    set((state) => {
      const openPaths = state.openPaths.filter((p) => p !== path);
      const activePath =
        state.activePath === path
          ? (openPaths[openPaths.length - 1] ?? null)
          : state.activePath;
      return { openPaths, activePath };
    }),
  setActivePath: (path) => set({ activePath: path }),
  setServerUrl: (url) => set({ serverUrl: url }),
  setReadonly: (readonly) => set({ readonly }),
  setTestResults: (results) => set({ testResults: results }),
  setRunningTests: (running) => set({ runningTests: running }),
  reset: () => set({ ...initialState }),
}));
