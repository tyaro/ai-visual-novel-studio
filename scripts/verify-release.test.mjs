import { afterEach, describe, expect, it } from "vitest";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  defaultRepositoryRoot,
  verifyReleaseConfiguration,
} from "./verify-release.mjs";

const temporaryDirectories = [];

function createFixture({
  packageVersion = "0.1.0",
  cargoVersion = "0.1.0",
  tauriVersion = "0.1.0",
  targets = ["nsis"],
} = {}) {
  const fixture = mkdtempSync(join(tmpdir(), "avns-release-"));
  temporaryDirectories.push(fixture);
  mkdirSync(resolve(fixture, "src-tauri"), { recursive: true });

  const tauriConfig = JSON.parse(
    readFileSync(
      resolve(defaultRepositoryRoot, "src-tauri", "tauri.conf.json"),
      "utf8",
    ),
  );
  tauriConfig.version = tauriVersion;
  tauriConfig.bundle.targets = targets;

  writeFileSync(
    resolve(fixture, "package.json"),
    JSON.stringify({
      name: "ai-visual-novel-studio",
      version: packageVersion,
    }),
  );
  writeFileSync(
    resolve(fixture, "src-tauri", "Cargo.toml"),
    `[package]\nname = "fixture"\nversion = "${cargoVersion}"\ndefault-run = "ai-visual-novel-studio"\n\n[dependencies]\n`,
  );
  writeFileSync(
    resolve(fixture, "src-tauri", "tauri.conf.json"),
    JSON.stringify(tauriConfig),
  );

  return fixture;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("verifyReleaseConfiguration", () => {
  it("accepts the checked-in Windows release configuration", () => {
    expect(verifyReleaseConfiguration()).toMatchObject({
      productName: "AI Visual Novel Studio",
      version: "0.1.0",
      target: "x86_64-pc-windows-msvc",
    });
  });

  it("rejects a version mismatch", () => {
    const fixture = createFixture({ cargoVersion: "0.1.1" });

    expect(() => verifyReleaseConfiguration(fixture)).toThrow(
      "package.jsonの0.1.0と一致しません",
    );
  });

  it("rejects non-NSIS bundle targets", () => {
    const fixture = createFixture({ targets: "all" });

    expect(() => verifyReleaseConfiguration(fixture)).toThrow(
      "bundle targetはNSISだけ",
    );
  });

  it("rejects a missing editor default binary", () => {
    const fixture = createFixture();
    writeFileSync(
      resolve(fixture, "src-tauri", "Cargo.toml"),
      '[package]\nname = "fixture"\nversion = "0.1.0"\n\n[dependencies]\n',
    );

    expect(() => verifyReleaseConfiguration(fixture)).toThrow(
      "default-runはai-visual-novel-studio",
    );
  });
});
