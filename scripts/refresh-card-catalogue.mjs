#!/usr/bin/env node
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { refreshMtgjsonCatalogue } from "./mtgjson-catalogue-core.mjs";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const destination = path.resolve(process.argv[2] || path.join(root, "catalog", "AtomicCards.json"));
await mkdir(path.dirname(destination), { recursive: true });
const result = await refreshMtgjsonCatalogue(destination);
console.log(result.refreshed
  ? `Refreshed MTGJSON AtomicCards (${result.checksum}).`
  : `MTGJSON AtomicCards is current (${result.checksum}).`);
