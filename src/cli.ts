#!/usr/bin/env node
/**
 * VibeGate CLI (mvp_plan §3, §4). One command, three local checks, a bilingual
 * traffic-light verdict. `vibegate scan` and `vibegate run` are the m1/m2
 * halves; the bare `vibegate <path>` is the canonical one-command experience.
 */
import { Command } from 'commander';
import { consola } from 'consola';
import { resolve } from 'node:path';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import type { Check, VibeGateConfig } from './config.js';
import { loadConfig, DEFAULT_CONFIG } from './config.js';
import { scanLicense } from './scan/license.js';
import { scanReadiness } from './scan/readiness.js';
import { runSandbox } from './run/sandbox.js';
import { buildVerdict, detectProject, printVerdict, writeReport } from './report/verdict.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function readVersion(): string {
  for (const candidate of [resolve(__dirname, '..', 'VERSION'), resolve(process.cwd(), 'VERSION')]) {
    try {
      return readFileSync(candidate, 'utf8').trim();
    } catch {
      /* try next */
    }
  }
  return '0.1.0';
}

// ───────────────────────────── tiny spinner ────────────────────────────────────

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

class Spinner {
  private timer: ReturnType<typeof setInterval> | null = null;
  private i = 0;
  constructor(private msg: string) {}
  start(): void {
    // Only animate on a real terminal — piped/CI stderr would otherwise
    // collect ~12 escape-coded partial lines per second for the whole run.
    if (!process.stderr.isTTY) return;
    this.timer = setInterval(() => {
      process.stderr.write(`\r\x1b[36m${SPINNER_FRAMES[this.i++ % SPINNER_FRAMES.length]}\x1b[0m ${this.msg}`);
    }, 80);
  }
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      process.stderr.write('\r\x1b[K');
    }
  }
}

async function withSpinner<T>(msg: string, fn: () => Promise<T>): Promise<T> {
  const s = new Spinner(msg);
  s.start();
  try {
    return await fn();
  } finally {
    s.stop();
  }
}

// ───────────────────────────── run orchestration ──────────────────────────────

interface Which {
  readiness: boolean;
  license: boolean;
  cleanRun: boolean;
}

async function runChecks(
  projectPath: string,
  cfg: VibeGateConfig,
  which: Which,
): Promise<{ report: import('./config.js').VerdictReport }> {
  const project = await detectProject(projectPath);
  const checks: Check[] = [];
  if (which.readiness) {
    checks.push(await withSpinner('正在做生产就绪体检…', () => scanReadiness(projectPath, cfg)));
  }
  if (which.license) {
    checks.push(await withSpinner('正在扫许可证 / 版权…', () => scanLicense(projectPath, cfg)));
  }
  if (which.cleanRun) {
    checks.push(await withSpinner('正在干净环境跑一遍…', () => runSandbox(projectPath, cfg)));
  }
  const report = buildVerdict(project, checks);
  return { report };
}

interface CommonOpts {
  timeout?: string;
  json?: boolean;
}

function mergeCfg(projectPath: string, opts: CommonOpts): Promise<VibeGateConfig> {
  return loadConfig(projectPath).then((cfg) => ({
    ...cfg,
    timeoutMs: opts.timeout ? Number.parseInt(opts.timeout, 10) || cfg.timeoutMs : cfg.timeoutMs,
    writeReport: opts.json === false ? false : cfg.writeReport,
  }));
}

async function emit(projectPath: string, cfg: VibeGateConfig, which: Which): Promise<void> {
  // fix-file-path-treated-as-project: a path that exists but is a regular FILE
  // is not a project. Scanning it used to emit "no README / no lockfile / no
  // .gitignore" and a RED verdict (exit 2), and writeReport then fell back to
  // ~/vibegate-report.json. No verdict was computed for a project, so the
  // documented operational-error code (1) applies, as for a missing path.
  let stats;
  try {
    stats = statSync(projectPath);
  } catch {
    stats = null;
  }
  if (!stats) {
    consola.error(`项目路径不存在: ${projectPath}`);
    process.exitCode = 1;
    return;
  }
  if (!stats.isDirectory()) {
    consola.error(`项目路径不是目录（请传入项目根目录）: ${projectPath}`);
    process.exitCode = 1;
    return;
  }
  try {
    const { report } = await runChecks(projectPath, cfg, which);
    printVerdict(report);
    const out = await writeReport(report, cfg);
    if (out && cfg.writeReport) {
      consola.info(`报告已写入 ${out}`);
    }
    // Exit-code contract (a gate that cannot gate is a printer): 0 = GREEN or
    // YELLOW verdict, 2 = RED verdict (at least one fail-severity finding),
    // 1 = operational error (kept above). CI steps gate on this.
    if (report.verdict === 'red') {
      process.exitCode = 2;
    }
  } catch (e) {
    consola.error(`VibeGate 运行失败: ${(e as Error).message}`);
    process.exitCode = 1;
  }
}

// ───────────────────────────── commands ────────────────────────────────────────

const program = new Command();

function addCommonOpts(cmd: Command): Command {
  return cmd
    .option('-t, --timeout <ms>', 'sandbox run timeout in ms (default 30000)')
    .option('--no-json', 'do not write vibegate-report.json');
}

program
  .name('vibegate')
  .description('一条命令给国产模型 vibe-code 出来的小程序做本地体检')
  .version(readVersion(), '-v, --version')
  .argument('[path]', 'project path')
  .allowExcessArguments(false)
  .action(async (path: string | undefined, opts: CommonOpts) => {
    if (!path || path.startsWith('-')) {
      // No usable path is a usage error, not a verdict: exit 0 is reserved for
      // a GREEN/YELLOW verdict (see emit), so printing help to stdout with
      // exit 0 made `vibegate "$UNSET_VAR"` a silent CI pass. help({error:true})
      // writes the usage text to stderr and exits 1 (the operational-error code
      // the contract already assigns to a missing path).
      program.help({ error: true });
      return;
    }
    const resolved = resolve(path);
    const cfg = await mergeCfg(resolved, opts);
    await emit(resolved, cfg, { readiness: true, license: true, cleanRun: true });
  });

addCommonOpts(program);

program
  .command('scan <path>', { isDefault: false })
  .description('静态体检：生产就绪 + 许可证 / 版权扫描，打印双语红黄绿判定')
  .allowExcessArguments(false)
  .option('-t, --timeout <ms>', 'sandbox run timeout in ms (ignored by scan)')
  .option('--no-json', 'do not write vibegate-report.json')
  .action(async (path: string, opts: CommonOpts) => {
    const resolved = resolve(path);
    const cfg = await mergeCfg(resolved, opts);
    await emit(resolved, cfg, { readiness: true, license: true, cleanRun: false });
  });

program
  .command('run <path>', { isDefault: false })
  .description('干净环境实跑：拷贝到临时目录、全新装依赖、30s 超时启动子进程，抓崩溃')
  .allowExcessArguments(false)
  .option('-t, --timeout <ms>', 'sandbox run timeout in ms (default 30000)')
  .option('--no-json', 'do not write vibegate-report.json')
  .action(async (path: string, opts: CommonOpts) => {
    const resolved = resolve(path);
    const cfg = await mergeCfg(resolved, opts);
    await emit(resolved, cfg, { readiness: false, license: false, cleanRun: true });
  });

program.parseAsync(process.argv).catch((e) => {
  consola.error(`VibeGate: ${(e as Error).message}`);
  process.exitCode = 1;
});

export { program, readVersion, DEFAULT_CONFIG };
