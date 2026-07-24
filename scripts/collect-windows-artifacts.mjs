import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  defaultRepositoryRoot,
  verifyReleaseConfiguration,
} from "./verify-release.mjs";
import {
  createReleaseManifest,
  inspectArtifactFile,
  inspectAuthenticode,
  validateExpectedSignerThumbprint,
  validateSignaturePair,
  verifyReleaseManifest,
} from "./windows-release-lib.mjs";
import {
  assertCleanRepository,
  currentGitRevision,
} from "./release-process.mjs";

function findInstaller(repositoryRoot, version) {
  const nsisDirectory = resolve(
    repositoryRoot,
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

export function collectWindowsArtifacts({
  metadata,
  sourceRevision,
  requireSignature = false,
  signingConfiguration = null,
  repositoryRoot = defaultRepositoryRoot,
}) {
  const installer = findInstaller(repositoryRoot, metadata.version);
  const application = resolve(
    repositoryRoot,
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
    repositoryRoot,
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

  return {
    artifactDirectory,
    artifact,
    file,
    manifest,
    manifestPath,
  };
}

function main() {
  if (process.platform !== "win32" || process.arch !== "x64") {
    throw new Error("Windows成果物収集はWindows x64ホスト専用です。");
  }
  const requireSignature = process.argv.slice(2).includes(
    "--require-signature",
  );
  const unknown = process.argv
    .slice(2)
    .filter((argument) => argument !== "--require-signature");
  if (unknown.length) {
    throw new Error(`不明なoptionです: ${unknown.join(", ")}`);
  }

  assertCleanRepository();
  const metadata = verifyReleaseConfiguration();
  const result = collectWindowsArtifacts({
    metadata,
    sourceRevision: currentGitRevision(),
    requireSignature,
  });
  console.log(
    [
      "Windowsリリース成果物を収集・検証しました。",
      `  Installer: ${result.artifact}`,
      `  Manifest:  ${result.manifestPath}`,
      `  SHA-256:   ${result.file.sha256}`,
      `  Signature: ${result.manifest.signature.installer.status}`,
    ].join("\n"),
  );
}

const invokedPath = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href
  : "";

if (invokedPath === import.meta.url) {
  try {
    main();
  } catch (error) {
    console.error(
      `Windowsリリース成果物の収集に失敗しました: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}
