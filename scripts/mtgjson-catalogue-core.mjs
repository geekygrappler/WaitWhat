import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

export const MTGJSON_ATOMIC_CARDS_URL = "https://mtgjson.com/api/v5/AtomicCards.json";
export const MTGJSON_ATOMIC_CARDS_SHA256_URL = `${MTGJSON_ATOMIC_CARDS_URL}.sha256`;

const REQUEST_HEADERS = {
  "user-agent": "WaitWhatPodcasts/0.3",
  accept: "application/json;q=0.9,*/*;q=0.8",
};

export async function refreshMtgjsonCatalogue(destination, {
  fetchImpl = fetch,
  catalogueUrl = MTGJSON_ATOMIC_CARDS_URL,
  checksumUrl = MTGJSON_ATOMIC_CARDS_SHA256_URL,
} = {}) {
  const checksumResponse = await fetchImpl(checksumUrl, { headers: REQUEST_HEADERS });
  if (!checksumResponse.ok) throw new Error(`MTGJSON checksum download failed: ${checksumResponse.status}`);
  const expectedChecksum = (await checksumResponse.text()).trim().split(/\s+/)[0]?.toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expectedChecksum || "")) throw new Error("MTGJSON returned an invalid AtomicCards checksum");

  if (existsSync(destination) && await sha256File(destination) === expectedChecksum) {
    return { refreshed: false, path: destination, checksum: expectedChecksum };
  }

  const partial = `${destination}.part-${process.pid}-${Date.now()}`;
  try {
    const response = await fetchImpl(catalogueUrl, { headers: REQUEST_HEADERS });
    if (!response.ok || !response.body) throw new Error(`MTGJSON AtomicCards download failed: ${response.status}`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
    const actualChecksum = await sha256File(partial);
    if (actualChecksum !== expectedChecksum) {
      throw new Error(`MTGJSON AtomicCards checksum mismatch: expected ${expectedChecksum}, received ${actualChecksum}`);
    }
    await rename(partial, destination);
    return { refreshed: true, path: destination, checksum: expectedChecksum };
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}

async function sha256File(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}
