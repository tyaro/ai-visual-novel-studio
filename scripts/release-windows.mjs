import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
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
  createReleaseManifest,
  inspectArtifactFile,
  inspectAuthenticode,
  resolveSigningConfiguration,
  validateExpectedSignerThumbprint,
  validateSignaturePair,
  verifyReleaseManifest,
} from "./windows-release-lib.mjs";
import {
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

function assertCleanRepository() {
  const status = run(
    "git",
    [
      ...safeGitArguments(),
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

function collectArtifact({
  metadata,
  sourceRevision,
  requireSignature,
  signingConfiguration,
}) {
  const installer = findInstaller(metadata.version);
  const application = resolve(
    defaultRepositoryRoot,
    "src-tauri",
    "target",
    "release",
    "ai-visual-novel-studio.exe",
  );
  if (!existsSync(application)) {
    throw new Error(`release版アプリ本体がありません: ${application}`);
  }

  const applicationSignature = inspectAuthenticode(application);
  const sourceInstallerSignature = inspectAuthenticode(installer);
  validateSignaturePair(
    applicationSignature,
    sourceInstallerSignature,
    requireSignature,
  );
  validateExpectedSignerThumbprint(
    applicationSignature,
    sourceInstallerSignature,
    signingConfiguration?.certificateThumbprint,
  );
  const artifactDirectory = resolve(
    defaultRepositoryRoot,
    "artifacts",
    "windows",
    metadata.version,
  );
  const artifact = resolve(artifactDirectory, installer.split(/[\\/]/).at(-1));
  mkdirSync(artifactDirectory, { recursive: true });
  copyFileSync(installer, artifact);

  const file = inspectArtifactFile(artifact);
  const installerSignature = inspectAuthenticode(artifact);
  validateExpectedSignerThumbprint(
    applicationSignature,
    installerSignature,
    signingConfiguration?.certificateThumbprint,
  );
  const manifest = createReleaseManifest({
    metadata,
    sourceRevision,
    file,
    applicationSignature,
    installerSignature,
    requireSignature,
  });
  const manifestPath = resolve(artifactDirectory, "release-manifest.json");
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  verifyReleaseManifest({
    manifest,
    metadata,
    sourceRevision,
    artifactFile: inspectArtifactFile(artifact),
    installerSignature: inspectAuthenticode(artifact),
    requireSignature,
  });

  console.log(
    [
      "\nWindowsリリース成果物を生成・検証しました。",
      `  Installer: ${artifact}`,
      `  Manifest:  ${manifestPath}`,
      `  SHA-256:   ${file.sha256}`,
      `  Signature: ${installerSignature.status}`,
    ].join("\n"),
  );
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
    collectArtifact({
      metadata,
      sourceRevision,
      requireSignature,
      signingConfiguration,
    });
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
