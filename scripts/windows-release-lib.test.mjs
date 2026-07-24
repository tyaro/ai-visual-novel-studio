import { describe, expect, it } from "vitest";
import {
  createReleaseManifest,
  createTauriSigningConfig,
  resolveSigningConfiguration,
  validateExpectedSignerThumbprint,
  validateSignaturePair,
  verifyReleaseManifest,
} from "./windows-release-lib.mjs";

const metadata = {
  productName: "AI Visual Novel Studio",
  version: "0.1.0",
  identifier: "studio.aivisualnovel.app",
  publisher: "AI Visual Novel Studio contributors",
  target: "x86_64-pc-windows-msvc",
};
const revision = "1".repeat(40);
const file = {
  name: "AI Visual Novel Studio_0.1.0_x64-setup.exe",
  bytes: 123,
  sha256: "a".repeat(64),
};
const notSigned = {
  status: "NotSigned",
  signerSubject: null,
  signerThumbprint: null,
  timestampSubject: null,
};
const valid = {
  status: "Valid",
  signerSubject: "CN=AI Visual Novel Studio",
  signerThumbprint: "A".repeat(40),
  timestampSubject: "CN=Timestamp Authority",
};

function unsignedManifest() {
  return createReleaseManifest({
    metadata,
    sourceRevision: revision,
    file,
    applicationSignature: notSigned,
    installerSignature: notSigned,
    generatedAtUtc: "2026-07-25T00:00:00.000Z",
  });
}

describe("resolveSigningConfiguration", () => {
  it("allows an unsigned development release", () => {
    expect(resolveSigningConfiguration({}, false)).toBeNull();
  });

  it("normalizes a complete signing configuration", () => {
    const signingConfiguration = resolveSigningConfiguration({
      WINDOWS_CERTIFICATE_THUMBPRINT: `  ${"ab ".repeat(20)}`,
      WINDOWS_TIMESTAMP_URL: "https://timestamp.example.test/path",
    });
    expect(signingConfiguration).toEqual({
      certificateThumbprint: "AB".repeat(20),
      digestAlgorithm: "sha256",
      timestampUrl: "https://timestamp.example.test/path",
    });
    expect(createTauriSigningConfig(signingConfiguration)).toEqual({
      bundle: {
        windows: signingConfiguration,
      },
    });
  });

  it("rejects partial or insecure signing configuration", () => {
    expect(() =>
      resolveSigningConfiguration({
        WINDOWS_CERTIFICATE_THUMBPRINT: "A".repeat(40),
      }),
    ).toThrow("両方指定");
    expect(
      resolveSigningConfiguration({
        WINDOWS_CERTIFICATE_THUMBPRINT: "A".repeat(40),
        WINDOWS_TIMESTAMP_URL: "http://timestamp.example.test",
      })?.timestampUrl,
    ).toBe("http://timestamp.example.test/");
    expect(() =>
      resolveSigningConfiguration({
        WINDOWS_CERTIFICATE_THUMBPRINT: "A".repeat(40),
        WINDOWS_TIMESTAMP_URL: "ftp://timestamp.example.test",
      }),
    ).toThrow("HTTP(S)");
    expect(() =>
      resolveSigningConfiguration({
        WINDOWS_CERTIFICATE_THUMBPRINT: "A".repeat(40),
        WINDOWS_TIMESTAMP_URL:
          "https://user:password@timestamp.example.test",
      }),
    ).toThrow("資格情報");
  });

  it("requires configuration in signed mode", () => {
    expect(() => resolveSigningConfiguration({}, true)).toThrow(
      "署名必須リリース",
    );
  });
});

describe("release manifest integrity", () => {
  it("accepts matching unsigned artifacts", () => {
    const result = verifyReleaseManifest({
      manifest: unsignedManifest(),
      metadata,
      sourceRevision: revision,
      artifactFile: file,
      installerSignature: notSigned,
    });

    expect(result.signed).toBe(false);
  });

  it("accepts a valid signed release in required mode", () => {
    const manifest = createReleaseManifest({
      metadata,
      sourceRevision: revision,
      file,
      applicationSignature: valid,
      installerSignature: valid,
      requireSignature: true,
    });

    expect(
      verifyReleaseManifest({
        manifest,
        metadata,
        sourceRevision: revision,
        artifactFile: file,
        installerSignature: valid,
        requireSignature: true,
      }).signed,
    ).toBe(true);
  });

  it("rejects tampering and stale revisions", () => {
    expect(() =>
      verifyReleaseManifest({
        manifest: unsignedManifest(),
        metadata,
        sourceRevision: revision,
        artifactFile: { ...file, sha256: "b".repeat(64) },
        installerSignature: notSigned,
      }),
    ).toThrow("SHA-256");
    expect(() =>
      verifyReleaseManifest({
        manifest: unsignedManifest(),
        metadata,
        sourceRevision: "2".repeat(40),
        artifactFile: file,
        installerSignature: notSigned,
      }),
    ).toThrow("Git revision");
  });

  it("rejects invalid, partial, and missing required signatures", () => {
    expect(() =>
      validateSignaturePair(
        { ...notSigned, status: "HashMismatch" },
        notSigned,
        false,
      ),
    ).toThrow("異常");
    expect(() => validateSignaturePair(valid, notSigned, false)).toThrow(
      "不一致",
    );
    expect(() => validateSignaturePair(notSigned, notSigned, true)).toThrow(
      "有効なAuthenticode署名",
    );
    expect(() =>
      validateSignaturePair(
        { ...valid, timestampSubject: null },
        valid,
        true,
      ),
    ).toThrow("timestamp署名");
    expect(() =>
      validateExpectedSignerThumbprint(valid, valid, "B".repeat(40)),
    ).toThrow("指定した証明書");
  });
});
