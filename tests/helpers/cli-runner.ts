import { main, type CliIO } from '../../src/cli/main';

/** Runs the CLI in-process in `cwd`, answering prompts from `answers` in order; returns exit code and output. */
export async function runCli(cwd: string, argv: string[], answers: string[] = []): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const queue = [...answers];
  const io: CliIO = { cwd, write: (text) => void (out += text), error: (text) => void (err += text), ask: answers.length ? () => Promise.resolve(queue.shift() ?? '') : null };
  const code = await main(argv, io);
  return { code, out, err };
}
