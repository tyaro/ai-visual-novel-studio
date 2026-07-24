import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
export const defaultRepositoryRoot = resolve(scriptDirectory, "..");

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function readCargoPackage(cargoToml) {
  const lines = cargoToml.split(/\r?\n/);
  const packageStart = lines.findIndex((line) => line.trim() === "[package]");
  const linesAfterPackage =
    packageStart >= 0 ? lines.slice(packageStart + 1) : [];
  const nextSection = linesAfterPackage.findIndex((line) =>
    line.trim().startsWith("["),
  );
  const packageLines =
    nextSection >= 0
      ? linesAfterPackage.slice(0, nextSection)
      : linesAfterPackage;
  const readValue = (key) =>
    packageLines
      .find((line) => line.trimStart().startsWith(key))
      ?.match(new RegExp(`^${key}\\s*=\\s*"([^"]+)"\\s*$`))?.[1];
  const version = readValue("version");

  if (!version) {
    throw new Error("src-tauri/Cargo.tomlの[package].versionを取得できません。");
  }

  return {
    defaultRun: readValue("default-run"),
    version,
  };
}

function expect(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

export function verifyReleaseConfiguration(
  repositoryRoot = defaultRepositoryRoot,
) {
  const packageJson = readJson(resolve(repositoryRoot, "package.json"));
  const tauriConfig = readJson(
    resolve(repositoryRoot, "src-tauri", "tauri.conf.json"),
  );
  const cargoPackage = readCargoPackage(
    readFileSync(resolve(repositoryRoot, "src-tauri", "Cargo.toml"), "utf8"),
  );
  const version = packageJson.version;
  const bundle = tauriConfig.bundle;
  const windows = bundle?.windows;
  const nsis = windows?.nsis;

  expect(
    /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version),
    `package.jsonのversionがSemVerではありません: ${version}`,
  );
  expect(
    cargoPackage.version === version,
    `Cargo.tomlのversion ${cargoPackage.version} がpackage.jsonの${version}と一致しません。`,
  );
  expect(
    cargoPackage.defaultRun === packageJson.name,
    `Cargo.tomlのdefault-runは${packageJson.name}にしてください。`,
  );
  expect(
    tauriConfig.version === version,
    `tauri.conf.jsonのversion ${tauriConfig.version} がpackage.jsonの${version}と一致しません。`,
  );
  expect(bundle?.active === true, "Tauri bundleを有効にしてください。");
  expect(
    Array.isArray(bundle.targets) &&
      bundle.targets.length === 1 &&
      bundle.targets[0] === "nsis",
    "M5のbundle targetはNSISだけにしてください。",
  );
  expect(
    typeof bundle.publisher === "string" && bundle.publisher.length > 0,
    "bundle.publisherを設定してください。",
  );
  expect(
    typeof bundle.shortDescription === "string" &&
      bundle.shortDescription.length > 0,
    "bundle.shortDescriptionを設定してください。",
  );
  expect(
    typeof bundle.longDescription === "string" &&
      bundle.longDescription.length > 0,
    "bundle.longDescriptionを設定してください。",
  );
  expect(
    windows?.webviewInstallMode?.type === "downloadBootstrapper" &&
      windows.webviewInstallMode.silent === true,
    "WebView2はsilentなdownloadBootstrapper方式にしてください。",
  );
  expect(
    nsis?.installMode === "currentUser",
    "NSIS installModeはcurrentUserにしてください。",
  );
  expect(nsis?.compression === "lzma", "NSIS compressionはlzmaにしてください。");
  expect(
    nsis?.displayLanguageSelector === false,
    "NSISはOSの表示言語を自動選択してください。",
  );
  expect(
    Array.isArray(nsis?.languages) &&
      nsis.languages.length === 2 &&
      nsis.languages[0] === "Japanese" &&
      nsis.languages[1] === "English",
    "NSIS languagesはJapanese、Englishの順にしてください。",
  );
  expect(
    nsis?.installerIcon === "icons/icon.ico" &&
      nsis?.uninstallerIcon === "icons/icon.ico",
    "NSISのインストール/アンインストールアイコンを設定してください。",
  );
  expect(
    typeof nsis?.startMenuFolder === "string" &&
      nsis.startMenuFolder.length > 0,
    "NSISのスタートメニューフォルダーを設定してください。",
  );

  return {
    productName: tauriConfig.productName,
    version,
    identifier: tauriConfig.identifier,
    publisher: bundle.publisher,
    target: "x86_64-pc-windows-msvc",
  };
}

function main() {
  const metadata = verifyReleaseConfiguration();
  console.log(
    [
      "Windowsリリース設定を検証しました。",
      `  Product: ${metadata.productName}`,
      `  Version: ${metadata.version}`,
      `  Target:  ${metadata.target}`,
      "  Bundle:  NSIS (current user, Japanese / English)",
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
      `Windowsリリース設定の検証に失敗しました: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}
