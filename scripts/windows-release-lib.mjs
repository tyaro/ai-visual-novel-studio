import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  statSync,
} from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const allowedSignatureStatuses = new Set(["Valid", "NotSigned"]);

function expect(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

export function sha256File(path) {
  const hash = createHash("sha256");
  hash.update(readFileSync(path));
  return hash.digest("hex");
}

export function inspectArtifactFile(path) {
  return {
    name: basename(path),
    bytes: statSync(path).size,
    sha256: sha256File(path),
  };
}

export function normalizeSignature(signature) {
  return {
    status: signature?.status ?? "UnknownError",
    signerSubject: signature?.signerSubject ?? null,
    signerThumbprint: signature?.signerThumbprint ?? null,
    timestampSubject: signature?.timestampSubject ?? null,
  };
}

export function inspectAuthenticode(path) {
  const scriptPath = resolve(scriptDirectory, "windows-authenticode.ps1");
  const windowsDirectory = process.env.WINDIR ?? "C:\\Windows";
  const programFiles = process.env.ProgramFiles ?? "C:\\Program Files";
  const powershellPath = resolve(
    windowsDirectory,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const windowsPowerShellModulePath = [
    resolve(programFiles, "WindowsPowerShell", "Modules"),
    resolve(
      windowsDirectory,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "Modules",
    ),
  ].join(";");
  const result = spawnSync(
    powershellPath,
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      scriptPath,
      "-Path",
      path,
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        PSModulePath: windowsPowerShellModulePath,
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(
      `Authenticode検査に失敗しました: ${result.stderr?.trim() || `終了コード${result.status}`}`,
    );
  }

  try {
    return normalizeSignature(JSON.parse(result.stdout.trim()));
  } catch (error) {
    throw new Error(
      `Authenticode検査結果を解析できません: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export function resolveSigningConfiguration(
  environment = process.env,
  requireSignature = false,
) {
  const rawThumbprint =
    environment.WINDOWS_CERTIFICATE_THUMBPRINT?.trim() ?? "";
  const rawTimestampUrl = environment.WINDOWS_TIMESTAMP_URL?.trim() ?? "";
  const anyConfigured = Boolean(rawThumbprint || rawTimestampUrl);

  if (!anyConfigured) {
    if (requireSignature) {
      throw new Error(
        "署名必須リリースにはWINDOWS_CERTIFICATE_THUMBPRINTとWINDOWS_TIMESTAMP_URLが必要です。",
      );
    }
    return null;
  }

  expect(
    rawThumbprint && rawTimestampUrl,
    "署名設定はWINDOWS_CERTIFICATE_THUMBPRINTとWINDOWS_TIMESTAMP_URLを両方指定してください。",
  );
  const certificateThumbprint = rawThumbprint
    .replaceAll(/\s/g, "")
    .toUpperCase();
  expect(
    /^[A-F0-9]{40}$/.test(certificateThumbprint),
    "WINDOWS_CERTIFICATE_THUMBPRINTは空白を除いて40桁のhexで指定してください。",
  );

  let timestampUrl;
  try {
    timestampUrl = new URL(rawTimestampUrl);
  } catch {
    throw new Error("WINDOWS_TIMESTAMP_URLは有効なHTTP(S) URLで指定してください。");
  }
  expect(
    timestampUrl.protocol === "https:" || timestampUrl.protocol === "http:",
    "WINDOWS_TIMESTAMP_URLはHTTP(S) URLで指定してください。",
  );
  expect(
    !timestampUrl.username && !timestampUrl.password,
    "WINDOWS_TIMESTAMP_URLへ資格情報を含めることはできません。",
  );

  return {
    certificateThumbprint,
    digestAlgorithm: "sha256",
    timestampUrl: timestampUrl.href,
  };
}

export function createTauriSigningConfig(signingConfiguration) {
  expect(signingConfiguration, "Tauri署名設定の値がありません。");
  return {
    bundle: {
      windows: {
        certificateThumbprint:
          signingConfiguration.certificateThumbprint,
        digestAlgorithm: signingConfiguration.digestAlgorithm,
        timestampUrl: signingConfiguration.timestampUrl,
      },
    },
  };
}

export function validateSignaturePair(
  applicationSignature,
  installerSignature,
  requireSignature,
) {
  const application = normalizeSignature(applicationSignature);
  const installer = normalizeSignature(installerSignature);

  expect(
    allowedSignatureStatuses.has(application.status),
    `アプリ本体のAuthenticode状態が異常です: ${application.status}`,
  );
  expect(
    allowedSignatureStatuses.has(installer.status),
    `インストーラーのAuthenticode状態が異常です: ${installer.status}`,
  );
  expect(
    application.status === installer.status,
    `署名状態が不一致です: application=${application.status}, installer=${installer.status}`,
  );

  if (requireSignature) {
    expect(
      application.status === "Valid" && installer.status === "Valid",
      "署名必須リリースではアプリ本体とインストーラーの有効なAuthenticode署名が必要です。",
    );
    expect(
      application.signerThumbprint && installer.signerThumbprint,
      "署名必須リリースでは署名者thumbprintを取得できる必要があります。",
    );
    expect(
      application.timestampSubject && installer.timestampSubject,
      "署名必須リリースではアプリ本体とインストーラーのtimestamp署名が必要です。",
    );
  }

  return {
    application,
    installer,
    signed: application.status === "Valid" && installer.status === "Valid",
  };
}

export function validateExpectedSignerThumbprint(
  applicationSignature,
  installerSignature,
  expectedThumbprint,
) {
  if (!expectedThumbprint) {
    return;
  }

  const application = normalizeSignature(applicationSignature);
  const installer = normalizeSignature(installerSignature);
  const expected = expectedThumbprint.toUpperCase();
  expect(
    application.signerThumbprint?.toUpperCase() === expected,
    "アプリ本体の署名者thumbprintが指定した証明書と一致しません。",
  );
  expect(
    installer.signerThumbprint?.toUpperCase() === expected,
    "インストーラーの署名者thumbprintが指定した証明書と一致しません。",
  );
}

export function createReleaseManifest({
  metadata,
  sourceRevision,
  file,
  applicationSignature,
  installerSignature,
  requireSignature = false,
  generatedAtUtc = new Date().toISOString(),
}) {
  const signature = validateSignaturePair(
    applicationSignature,
    installerSignature,
    requireSignature,
  );

  return {
    schemaVersion: 2,
    productName: metadata.productName,
    version: metadata.version,
    identifier: metadata.identifier,
    publisher: metadata.publisher,
    target: metadata.target,
    installer: "nsis",
    signed: signature.signed,
    signature: {
      application: signature.application,
      installer: signature.installer,
    },
    sourceRevision,
    generatedAtUtc,
    files: [file],
  };
}

export function verifyReleaseManifest({
  manifest,
  metadata,
  sourceRevision,
  artifactFile,
  installerSignature,
  requireSignature = false,
}) {
  expect(manifest?.schemaVersion === 2, "release manifest schemaVersionは2が必要です。");
  expect(
    manifest.productName === metadata.productName,
    `manifestのproductNameが一致しません: ${manifest.productName}`,
  );
  expect(
    manifest.version === metadata.version,
    `manifestのversionが一致しません: ${manifest.version}`,
  );
  expect(
    manifest.identifier === metadata.identifier,
    `manifestのidentifierが一致しません: ${manifest.identifier}`,
  );
  expect(
    manifest.publisher === metadata.publisher,
    `manifestのpublisherが一致しません: ${manifest.publisher}`,
  );
  expect(
    manifest.target === metadata.target && manifest.installer === "nsis",
    "manifestのWindows targetまたはinstaller形式が一致しません。",
  );
  expect(
    manifest.sourceRevision === sourceRevision,
    `manifestは現在のGit revisionから生成されていません: ${manifest.sourceRevision}`,
  );
  expect(
    /^[a-f0-9]{40}$/i.test(manifest.sourceRevision),
    "manifestのsourceRevisionが40桁のGit commitではありません。",
  );
  expect(
    Array.isArray(manifest.files) && manifest.files.length === 1,
    "manifestにはインストーラーファイルを1件だけ記録してください。",
  );

  const expectedFile = manifest.files[0];
  expect(
    expectedFile.name === basename(expectedFile.name),
    "manifestのファイル名にディレクトリを含めることはできません。",
  );
  expect(
    expectedFile.name === artifactFile.name,
    `manifestのファイル名が一致しません: ${expectedFile.name}`,
  );
  expect(
    expectedFile.bytes === artifactFile.bytes,
    `インストーラーのサイズが一致しません: expected=${expectedFile.bytes}, actual=${artifactFile.bytes}`,
  );
  expect(
    expectedFile.sha256 === artifactFile.sha256,
    "インストーラーのSHA-256がmanifestと一致しません。",
  );

  const currentInstallerSignature = normalizeSignature(installerSignature);
  const recordedApplicationSignature = normalizeSignature(
    manifest.signature?.application,
  );
  const recordedInstallerSignature = normalizeSignature(
    manifest.signature?.installer,
  );
  const recordedPair = validateSignaturePair(
    recordedApplicationSignature,
    recordedInstallerSignature,
    requireSignature,
  );
  expect(
    JSON.stringify(recordedInstallerSignature) ===
      JSON.stringify(currentInstallerSignature),
    "インストーラーの現在のAuthenticode状態がmanifestと一致しません。",
  );
  expect(
    manifest.signed === recordedPair.signed,
    "manifestのsignedフラグがAuthenticode状態と一致しません。",
  );

  if (requireSignature) {
    expect(
      currentInstallerSignature.status === "Valid" &&
        currentInstallerSignature.signerThumbprint,
      "配布インストーラーに有効なAuthenticode署名が必要です。",
    );
  } else {
    expect(
      allowedSignatureStatuses.has(currentInstallerSignature.status),
      `インストーラーのAuthenticode状態が異常です: ${currentInstallerSignature.status}`,
    );
  }

  return {
    file: artifactFile,
    signed: manifest.signed,
    signature: currentInstallerSignature,
  };
}

export function resolveManifestArtifact(
  artifactDirectory,
  manifest,
) {
  expect(
    Array.isArray(manifest?.files) && manifest.files.length === 1,
    "manifestにはインストーラーファイルを1件だけ記録してください。",
  );
  const name = manifest.files[0].name;
  expect(
    name === basename(name),
    "manifestのファイル名にディレクトリを含めることはできません。",
  );
  const path = resolve(artifactDirectory, name);
  expect(existsSync(path), `インストーラーがありません: ${path}`);
  return path;
}
