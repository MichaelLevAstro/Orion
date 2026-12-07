import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import test from "node:test";
import { isAbsolute, join, relative, resolve } from "node:path";

import * as publicApi from "../dist/index.js";
import { resolveOrionBinaryForRuntime } from "../dist/resolve-binary.js";

const supportedPlatforms = [
  ["darwin", "arm64", "@aaif/orion-binary-darwin-arm64", "orion"],
  ["darwin", "x64", "@aaif/orion-binary-darwin-x64", "orion"],
  ["linux", "arm64", "@aaif/orion-binary-linux-arm64", "orion"],
  ["linux", "x64", "@aaif/orion-binary-linux-x64", "orion"],
  ["win32", "x64", "@aaif/orion-binary-win32-x64", "orion.exe"],
];

function setOrionBinary(t, value) {
  const original = process.env.ORION_BINARY;
  process.env.ORION_BINARY = value;
  t.after(() => {
    if (original === undefined) {
      delete process.env.ORION_BINARY;
    } else {
      process.env.ORION_BINARY = original;
    }
  });
}

for (const [
  platform,
  arch,
  packageName,
  executableName,
] of supportedPlatforms) {
  test(`resolves ${platform}-${arch}`, () => {
    let resolvedSpecifier;
    let checkedPath;
    const fixturePackageRoot = join("/fixtures", packageName);

    const result = resolveOrionBinaryForRuntime(platform, arch, {
      resolvePackageJson(specifier) {
        resolvedSpecifier = specifier;
        return join(fixturePackageRoot, "package.json");
      },
      isFile(path) {
        checkedPath = path;
        return true;
      },
    });

    assert.equal(resolvedSpecifier, `${packageName}/package.json`);
    assert.equal(result, resolve(fixturePackageRoot, "bin", executableName));
    assert.equal(checkedPath, result);
    assert.equal(isAbsolute(result), true);
  });
}

test("exports only the public resolver from the package root", () => {
  assert.deepEqual(Object.keys(publicApi), ["resolveOrionBinary"]);
});

test("uses ORION_BINARY as an explicit override", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "orion-acp-override-"));
  const binaryPath = join(directory, "orion");
  writeFileSync(binaryPath, "");
  setOrionBinary(t, relative(process.cwd(), binaryPath));

  t.after(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  assert.equal(publicApi.resolveOrionBinary(), binaryPath);
});

test("rejects an invalid ORION_BINARY override", (t) => {
  setOrionBinary(t, "missing-orion-binary");

  assert.throws(
    () => publicApi.resolveOrionBinary(),
    /ORION_BINARY does not point to a file/,
  );
});

test("reports unsupported platform and architecture combinations", () => {
  assert.throws(
    () =>
      resolveOrionBinaryForRuntime("freebsd", "x64", {
        resolvePackageJson() {
          throw new Error("should not resolve a package");
        },
        isFile() {
          return false;
        },
      }),
    /No Orion npm binary is available for freebsd-x64/,
  );
});

test("reports a missing optional platform package", () => {
  assert.throws(
    () =>
      resolveOrionBinaryForRuntime("linux", "x64", {
        resolvePackageJson() {
          throw new Error("module not found");
        },
        isFile() {
          return false;
        },
      }),
    /Orion binary package @aaif\/orion-binary-linux-x64 is not installed/,
  );
});

test("reports a missing executable in an installed platform package", () => {
  assert.throws(
    () =>
      resolveOrionBinaryForRuntime("darwin", "arm64", {
        resolvePackageJson() {
          return join(
            "/fixtures",
            "@aaif/orion-binary-darwin-arm64/package.json",
          );
        },
        isFile() {
          return false;
        },
      }),
    /Orion executable from @aaif\/orion-binary-darwin-arm64 was not found/,
  );
});
