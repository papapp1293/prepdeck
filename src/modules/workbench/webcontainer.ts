import type { WebContainer, WebContainerProcess } from "@webcontainer/api";

/**
 * WebContainer lifecycle. Only one container may exist per page, and boot()
 * may only be called once — so the instance is a module-level singleton that
 * survives client-side navigation. Each workbench mount kills leftover
 * processes and re-mounts the filesystem instead of re-booting.
 */

let containerPromise: Promise<WebContainer> | null = null;
const trackedProcesses: WebContainerProcess[] = [];

export async function getContainer(): Promise<WebContainer> {
  if (!containerPromise) {
    containerPromise = import("@webcontainer/api").then(({ WebContainer }) =>
      WebContainer.boot({ workdirName: "workspace" }),
    );
  }
  return containerPromise;
}

export function trackProcess(process: WebContainerProcess): void {
  trackedProcesses.push(process);
}

export function killAllProcesses(): void {
  for (const process of trackedProcesses) {
    try {
      process.kill();
    } catch {
      // already dead
    }
  }
  trackedProcesses.length = 0;
}

/** Remove all top-level entries so a previous session's files can't leak in. */
export async function clearContainerFs(container: WebContainer): Promise<void> {
  const entries = await container.fs.readdir("/", { withFileTypes: true });
  await Promise.all(
    entries.map(async (entry) => {
      try {
        await container.fs.rm(`/${entry.name}`, {
          recursive: true,
          force: true,
        });
      } catch {
        // some virtual entries can't be removed; ignore
      }
    }),
  );
}
