import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { defaultRepositoryRoot } from "./verify-release.mjs";

function resolvePnpmInvocation(args) {
  const pnpmScript = process.env.npm_execpath;

  if (pnpmScript && existsSync(pnpmScript)) {
    return {
      executable: process.execPath,
      args: [pnpmScript, ...args],
    };
  }

  return {
    executable: process.env.ComSpec ?? "cmd.exe",
    args: [
      "/d",
      "/s",
      "/c",
      `pnpm ${args.map((argument) => `"${argument}"`).join(" ")}`,
    ],
  };
}

export function run(command, args, options = {}) {
  console.log(`\n==> ${options.label ?? [command, ...args].join(" ")}`);
  const invocation =
    process.platform === "win32" && command === "pnpm"
      ? resolvePnpmInvocation(args)
      : { executable: command, args };
  const result = spawnSync(invocation.executable, invocation.args, {
    cwd: options.cwd ?? defaultRepositoryRoot,
    encoding: options.capture ? "utf8" : undefined,
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    windowsHide: true,
    windowsVerbatimArguments:
      process.platform === "win32" &&
      invocation.executable.toLowerCase().endsWith("cmd.exe"),
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    const detail = options.capture
      ? [result.stdout, result.stderr].filter(Boolean).join("\n").trim()
      : "";
    const failureMessage =
      options.failureMessage ??
      `${command}が終了コード${result.status}で失敗しました。`;
    throw new Error(`${failureMessage}${detail ? `\n${detail}` : ""}`);
  }

  return options.capture ? result.stdout.trim() : "";
}

export function safeGitArguments(repositoryRoot = defaultRepositoryRoot) {
  return [
    "-c",
    `safe.directory=${repositoryRoot.replaceAll("\\", "/")}`,
  ];
}

export function assertCleanRepository(
  repositoryRoot = defaultRepositoryRoot,
) {
  const status = run(
    "git",
    [
      ...safeGitArguments(repositoryRoot),
      "status",
      "--porcelain",
      "--untracked-files=normal",
    ],
    {
      capture: true,
      cwd: repositoryRoot,
      label: "Git作業ツリー確認",
    },
  );

  if (status) {
    throw new Error(
      `リリースはクリーンなGit作業ツリーから実行してください。\n${status}`,
    );
  }
}

export function currentGitRevision(
  repositoryRoot = defaultRepositoryRoot,
) {
  return run(
    "git",
    [...safeGitArguments(repositoryRoot), "rev-parse", "HEAD"],
    {
      capture: true,
      cwd: repositoryRoot,
      label: "Git revision取得",
    },
  );
}
