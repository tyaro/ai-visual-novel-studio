import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  defaultRepositoryRoot,
  verifyReleaseConfiguration,
} from "./verify-release.mjs";
import {
  inspectArtifactFile,
  inspectAuthenticode,
  resolveManifestArtifact,
  verifyReleaseManifest,
} from "./windows-release-lib.mjs";
import { currentGitRevision } from "./release-process.mjs";

function parseArguments(args) {
  const requireSignature = args.includes("--require-signature");
  const unknownOptions = args.filter(
    (argument) =>
      argument.startsWith("-") && argument !== "--require-signature",
  );
  const directories = args.filter((argument) => !argument.startsWith("-"));

  if (unknownOptions.length) {
    throw new Error(`不明なoptionです: ${unknownOptions.join(", ")}`);
  }
  if (directories.length > 1) {
    throw new Error("成果物directoryは1件だけ指定できます。");
  }

  return {
    requireSignature,
    artifactDirectory: directories[0]
      ? resolve(defaultRepositoryRoot, directories[0])
      : null,
  };
}

export function verifyWindowsArtifacts({
  artifactDirectory,
  requireSignature = false,
  repositoryRoot = defaultRepositoryRoot,
}) {
  if (process.platform !== "win32" || process.arch !== "x64") {
    throw new Error("Windows成果物検証はWindows x64ホスト専用です。");
  }

  const metadata = verifyReleaseConfiguration(repositoryRoot);
  const resolvedArtifactDirectory =
    artifactDirectory ??
    resolve(
      repositoryRoot,
      "artifacts",
      "windows",
      metadata.version,
    );
  const manifestPath = resolve(
    resolvedArtifactDirectory,
    "release-manifest.json",
  );
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const artifactPath = resolveManifestArtifact(
    resolvedArtifactDirectory,
    manifest,
  );
  const sourceRevision = currentGitRevision(repositoryRoot);
  const artifactFile = inspectArtifactFile(artifactPath);
  const installerSignature = inspectAuthenticode(artifactPath);
  const result = verifyReleaseManifest({
    manifest,
    metadata,
    sourceRevision,
    artifactFile,
    installerSignature,
    requireSignature,
  });

  return {
    artifactDirectory: resolvedArtifactDirectory,
    manifestPath,
    ...result,
  };
}

function main() {
  const options = parseArguments(process.argv.slice(2));
  const result = verifyWindowsArtifacts(options);
  console.log(
    [
      "Windowsリリース成果物を検証しました。",
      `  Directory: ${result.artifactDirectory}`,
      `  File:      ${result.file.name}`,
      `  Bytes:     ${result.file.bytes}`,
      `  SHA-256:   ${result.file.sha256}`,
      `  Signature: ${result.signature.status}`,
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
      `Windowsリリース成果物の検証に失敗しました: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}
