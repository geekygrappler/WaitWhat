import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { refreshMtgjsonCatalogue } from "../scripts/mtgjson-catalogue-core.mjs";

test("MTGJSON refresh replaces a stale catalogue and skips a verified current file", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "waitwhat-mtgjson-refresh-"));
  const destination = path.join(directory, "AtomicCards.json");
  const catalogueUrl = "https://example.test/AtomicCards.json";
  const checksumUrl = `${catalogueUrl}.sha256`;
  const fresh = JSON.stringify({ meta: { date: "2026-11-08" }, data: { "Preview Card": [] } });
  const checksum = sha256(fresh);
  const requests = [];
  const fetchImpl = async (url) => {
    requests.push(url);
    if (url === checksumUrl) return new Response(`${checksum}  AtomicCards.json\n`);
    if (url === catalogueUrl) return new Response(fresh);
    return new Response(null, { status: 404 });
  };

  try {
    await writeFile(destination, "stale");
    const first = await refreshMtgjsonCatalogue(destination, { fetchImpl, catalogueUrl, checksumUrl });
    assert.equal(first.refreshed, true);
    assert.equal(await readFile(destination, "utf8"), fresh);

    requests.length = 0;
    const second = await refreshMtgjsonCatalogue(destination, { fetchImpl, catalogueUrl, checksumUrl });
    assert.equal(second.refreshed, false);
    assert.deepEqual(requests, [checksumUrl]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("MTGJSON refresh preserves the existing catalogue after checksum failure", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "waitwhat-mtgjson-failure-"));
  const destination = path.join(directory, "AtomicCards.json");
  const catalogueUrl = "https://example.test/AtomicCards.json";
  const checksumUrl = `${catalogueUrl}.sha256`;
  try {
    await writeFile(destination, "known-good");
    await assert.rejects(refreshMtgjsonCatalogue(destination, {
      catalogueUrl,
      checksumUrl,
      fetchImpl: async (url) => url === checksumUrl
        ? new Response(`${sha256("expected")}\n`)
        : new Response("corrupt"),
    }), /checksum mismatch/);
    assert.equal(await readFile(destination, "utf8"), "known-good");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}
