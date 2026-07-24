import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import {
  defaultRepositoryRoot,
  verifyReleaseConfiguration,
} from "./verify-release.mjs";

function run(command, args, options = {}) {
  console.log(`\n==> ${options.label ?? [command, ...args].join(" ")}`);
  const useCommandPrompt = process.platform === "win32" && command === "pnpm";
  const executable = useCommandPrompt
    ? (process.env.ComSpec ?? "cmd.exe")
    : command;
  const executableArguments = useCommandPrompt
    ? ["/d", "/s", "/c", [command, ...args].join(" ")]
    : args;
  const result = spawnSync(executable, executableArguments, {
    cwd: defaultRepositoryRoot,
    encoding: options.capture ? "utf8" : undefined,
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    windowsHide: true,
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
    throw new Error(
      `${failureMessage}${detail ? `\n${detail}` : ""}`,
    );
  }

  return options.capture ? result.stdout.trim() : "";
}

function sha256(path) {
  const hash = createHash("sha256");
  const contents = readFileSync(path);
  hash.update(contents);
  return hash.digest("hex");
}

function assertCleanRepository() {
  const safeRepositoryRoot = defaultRepositoryRoot.replaceAll("\\", "/");
  const status = run(
    "git",
    [
      "-c",
      `safe.directory=${safeRepositoryRoot}`,
      "status",
      "--porcelain",
      "--untracked-files=normal",
    ],
    { capture: true, label: "Git作業ツリー確認" },
  );

  if (status) {
    throw new Error(
      `リリースはクリーンなGit作業ツリーから実行してください。\n${status}`,
    );
  }
}

function findInstaller(version) {
  const nsisDirectory = resolve(
    defaultRepositoryRoot,
    "src-tauri",
    "target",
    "release",
    "bundle",
    "nsis",
  );

  if (!existsSync(nsisDirectory)) {
    throw new Error(`NSIS成果物フォルダーがありません: ${nsisDirectory}`);
  }

  const candidates = readdirSync(nsisDirectory)
    .filter(
      (name) =>
        name.endsWith("-setup.exe") && name.includes(`_${version}_`),
    )
    .map((name) => resolve(nsisDirectory, name));

  if (candidates.length !== 1) {
    throw new Error(
      `version ${version}のNSISインストーラーを1件に特定できませんでした: ${candidates.length}件`,
    );
  }

  return candidates[0];
}

function collectArtifact(metadata, sourceRevision) {
  const installer = findInstaller(metadata.version);
  const artifactDirectory = resolve(
    defaultRepositoryRoot,
    "artifacts",
    "windows",
    metadata.version,
  );
  const artifact = resolve(
    artifactDirectory,
    installer.split(/[\\/]/).at(-1),
  );
  mkdirSync(artifactDirectory, { recursive: true });
  copyFileSync(installer, artifact);

  const file = {
    name: artifact.split(/[\\/]/).at(-1),
    bytes: statSync(artifact).size,
    sha256: sha256(artifact),
  };
  const manifest = {
    schemaVersion: 1,
    productName: metadata.productName,
    version: metadata.version,
    identifier: metadata.identifier,
    publisher: metadata.publisher,
    target: metadata.target,
    installer: "nsis",
    signed: false,
    sourceRevision,
    generatedAtUtc: new Date().toISOString(),
    files: [file],
  };
  const manifestPath = resolve(artifactDirectory, "release-manifest.json");
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  console.log(
    [
      "\nWindowsリリース成果物を生成しました。",
      `  Installer: ${artifact}`,
      `  Manifest:  ${manifestPath}`,
      `  SHA-256:   ${file.sha256}`,
    ].join("\n"),
  );
}

function main() {
  if (process.platform !== "win32" || process.arch !== "x64") {
    throw new Error("M5のrelease:windowsはWindows x64ホスト専用です。");
  }

  const metadata = verifyReleaseConfiguration();
  assertCleanRepository();
  const safeRepositoryRoot = defaultRepositoryRoot.replaceAll("\\", "/");
  const sourceRevision = run(
    "git",
    ["-c", `safe.directory=${safeRepositoryRoot}`, "rev-parse", "HEAD"],
    {
      capture: true,
      label: "Git revision取得",
    },
  );

  run("pnpm", ["check"]);
  run("pnpm", ["test"]);
  run("cargo", ["test", "--manifest-path", "src-tauri/Cargo.toml"]);
  run(
    "cargo",
    [
      "run",
      "--manifest-path",
      "src-tauri/Cargo.toml",
      "--bin",
      "generate_project_schema",
      "--",
      "schemas/project-v1.schema.json",
    ],
    { label: "共有Schema再生成" },
  );
  run(
    "git",
    [
      "-c",
      `safe.directory=${safeRepositoryRoot}`,
      "diff",
      "--quiet",
      "--exit-code",
      "--",
      "schemas/project-v1.schema.json",
    ],
    {
      failureMessage:
        "共有Schemaが更新されました。差分を確認してコミットしてから再実行してください。",
      label: "共有Schema差分確認",
    },
  );

  run("pnpm", ["tauri", "build", "--bundles", "nsis"]);
  collectArtifact(metadata, sourceRevision);
}

try {
  main();
} catch (error) {
  console.error(
    `\nWindowsリリースに失敗しました: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}
