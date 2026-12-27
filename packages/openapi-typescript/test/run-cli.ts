import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const root = new URL("../", import.meta.url);
const cli = fileURLToPath(new URL("./bin/cli.js", root));

/** Run the CLI with the current Node.js binary, so it works without shebang support (Windows) */
export async function runCLI(
  args: string[] = [],
  { cwd = root, input, env }: { cwd?: string | URL; input?: string | Buffer; env?: NodeJS.ProcessEnv } = {},
) {
  const promise = execFileAsync(process.execPath, [cli, ...args], {
    cwd,
    env: { ...process.env, ...env },
    maxBuffer: Number.POSITIVE_INFINITY,
  });
  promise.child.stdin?.end(input);
  return promise;
}
