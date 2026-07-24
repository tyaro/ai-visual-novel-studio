import {
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  defaultRepositoryRoot,
  verifyReleaseConfiguration,
} from "./verify-release.mjs";
import {
  createTauriSigningConfig,
  resolveSigningConfiguration,
} from "./windows-release-lib.mjs";
import { collectWindowsArtifacts } from "./collect-windows-artifacts.mjs";
import {
  assertCleanRepository,
  currentGitRevision,
  run,
  safeGitArguments,
} from "./release-process.mjs";

function parseArguments(args) {
  const allowed = new Set(["--require-signature"]);
  const unknown = args.filter((argument) => !allowed.has(argument));
  if (unknown.length) {
    throw new Error(`不明なoptionです: ${unknown.join(", ")}`);
  }
  return {
    requireSignature: args.includes("--require-signature"),
  };
}

function createSigningOverlay(signingConfiguration) {
  if (!signingConfiguration) {
    return null;
  }

  const directory = mkdtempSync(
    join(tmpdir(), "ai-visual-novel-studio-signing-"),
  );
  const path = resolve(directory, "tauri.signing.conf.json");
  const config = createTauriSigningConfig(signingConfiguration);
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return { directory, path };
}

function main() {
  if (process.platform !== "win32" || process.arch !== "x64") {
    throw new Error("M6のrelease:windowsはWindows x64ホスト専用です。");
  }

  const options = parseArguments(process.argv.slice(2));
  const metadata = verifyReleaseConfiguration();
  const signingConfiguration = resolveSigningConfiguration(
    process.env,
    options.requireSignature,
  );
  const requireSignature =
    options.requireSignature || signingConfiguration !== null;
  assertCleanRepository();
  const sourceRevision = currentGitRevision();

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
      ...safeGitArguments(),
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

  const signingOverlay = createSigningOverlay(signingConfiguration);
  try {
    const buildArguments = ["tauri", "build", "--bundles", "nsis"];
    if (signingOverlay) {
      buildArguments.push("--config", signingOverlay.path);
    }
    run("pnpm", buildArguments);
    const result = collectWindowsArtifacts({
      metadata,
      sourceRevision,
      requireSignature,
      signingConfiguration,
    });
    console.log(
      [
        "\nWindowsリリース成果物を生成・検証しました。",
        `  Installer: ${result.artifact}`,
        `  Manifest:  ${result.manifestPath}`,
        `  SHA-256:   ${result.file.sha256}`,
        `  Signature: ${result.manifest.signature.installer.status}`,
      ].join("\n"),
    );
  } finally {
    if (signingOverlay) {
      rmSync(signingOverlay.directory, { recursive: true, force: true });
    }
  }
}

try {
  main();
} catch (error) {
  console.error(
    `\nWindowsリリースに失敗しました: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}
