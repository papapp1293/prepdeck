import type { WebContainer } from "@webcontainer/api";
import type { Challenge } from "@/lib/schema/challenge";
import {
  getContainer,
  killAllProcesses,
  trackProcess,
  clearContainerFs,
} from "./webcontainer";
import { toFileSystemTree } from "./fsUtils";
import type { BootPhase } from "./store";

/** Interface the terminal pane exposes to the boot pipeline. */
export interface TermApi {
  write: (data: string) => void;
  setInputHandler: (handler: ((data: string) => void) | null) => void;
  setResizeHandler: (
    handler: ((cols: number, rows: number) => void) | null,
  ) => void;
  cols: () => number;
  rows: () => number;
}

export interface BootCallbacks {
  setPhase: (phase: BootPhase, message?: string) => void;
  setServerUrl: (url: string | null) => void;
}

function pipeToTerminal(
  output: ReadableStream<string>,
  term: TermApi,
): Promise<void> {
  return output
    .pipeTo(
      new WritableStream<string>({
        write(chunk) {
          term.write(chunk);
        },
      }),
    )
    .catch(() => {
      // A process's output stream aborts whenever that process is killed —
      // which happens on every re-boot via killAllProcesses(). That is normal
      // teardown, and the abort reason is not always an Error, so leaving it
      // unhandled surfaces as an opaque "[object Event]" runtime error.
    });
}

/**
 * Boot pipeline, mirroring the real experience: mount the workspace, run
 * `npm install` visibly in the terminal, start the dev server, then hand the
 * candidate an interactive shell.
 */
export async function bootWorkbench(options: {
  challenge: Challenge;
  files: Record<string, string>;
  term: TermApi;
  callbacks: BootCallbacks;
}): Promise<WebContainer> {
  const { challenge, files, term, callbacks } = options;

  callbacks.setPhase("booting", "Starting sandboxed Node.js runtime…");
  const container = await getContainer();

  killAllProcesses();
  callbacks.setServerUrl(null);

  callbacks.setPhase("mounting", "Mounting workspace…");
  await clearContainerFs(container);
  await container.mount(toFileSystemTree(files));

  container.on("server-ready", (_port, url) => {
    callbacks.setServerUrl(url);
  });

  if (challenge.kind === "project") {
    callbacks.setPhase("installing", "Installing dependencies…");
    term.write("\r\n\x1b[1;36m$ npm install\x1b[0m\r\n");
    const install = await container.spawn("npm", ["install"]);
    trackProcess(install);
    void pipeToTerminal(install.output, term);
    const installExit = await install.exit;
    if (installExit !== 0) {
      callbacks.setPhase("error", `npm install exited with code ${installExit}`);
      throw new Error(`npm install failed (exit ${installExit})`);
    }

    callbacks.setPhase("starting", "Starting dev server…");
    const [devCmd, ...devArgs] = challenge.devServer.command.split(" ");
    term.write(`\r\n\x1b[1;36m$ ${challenge.devServer.command}\x1b[0m\r\n`);
    const dev = await container.spawn(devCmd, devArgs);
    trackProcess(dev);
    void pipeToTerminal(dev.output, term);
  }

  // Interactive shell for the candidate (npm install, git, etc.).
  const shell = await container.spawn("jsh", {
    terminal: { cols: term.cols(), rows: term.rows() },
  });
  trackProcess(shell);
  void pipeToTerminal(shell.output, term);
  const shellInput = shell.input.getWriter();
  term.setInputHandler((data) => {
    void shellInput.write(data);
  });
  term.setResizeHandler((cols, rows) => {
    shell.resize({ cols, rows });
  });

  callbacks.setPhase("ready");
  return container;
}

/** Run the judge command for an algorithm challenge and capture its output. */
export async function runJudge(options: {
  container: WebContainer;
  judgeCommand: string;
  term: TermApi;
}): Promise<string> {
  const { container, judgeCommand, term } = options;
  const [cmd, ...args] = judgeCommand.split(" ");
  term.write(`\r\n\x1b[1;36m$ ${judgeCommand}\x1b[0m\r\n`);
  const process = await container.spawn(cmd, args);
  trackProcess(process);
  let captured = "";
  try {
    await process.output.pipeTo(
      new WritableStream<string>({
        write(chunk) {
          captured += chunk;
          term.write(chunk);
        },
      }),
    );
  } catch {
    // Stream aborted (process killed mid-run) — judge whatever was captured.
  }
  await process.exit;
  return captured;
}
