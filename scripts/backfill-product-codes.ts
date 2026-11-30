/**
 * scripts/backfill-product-codes.ts
 *
 * Backfills the new optional `code` field on products by extracting a
 * conservative code token from the product name.
 *
 * IMPORTANT: This script does NOT load .env. MONGODB_URI must be exported in
 * the shell before running, e.g. (PowerShell):
 *   $env:MONGODB_URI="mongodb://..."
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/backfill-product-codes.ts
 * The URI is read from the environment and is never printed.
 *
 * DRY-RUN by default: prints a table (name, proposed code, status) and writes
 * nothing. Pass --apply to write the OK rows to the database.
 *
 * Extraction rule: a standalone whitespace-delimited token matching
 * ^[A-Za-z]{1,3}[-]?\d{1,4}$ (e.g. "Code C5" -> C5, "G1" -> G1). Codes are
 * stored UPPERCASE.
 *
 * Rules:
 * - Products that already have a code are left untouched (idempotent).
 * - A proposed code that already exists in the DB, or that is proposed for two
 *   or more products, is marked DUPLICATE and never assigned.
 * - The product name is never modified.
 */
import { connectDB } from "@/lib/mongodb";
import Product from "@/models/Product";

const CODE_TOKEN = /^[A-Za-z]{1,3}[-]?\d{1,4}$/;

function extractCode(name: string): string | null {
  const tokens = String(name).split(/\s+/);
  for (const token of tokens) {
    if (CODE_TOKEN.test(token)) {
      return token.toUpperCase();
    }
  }
  return null;
}

interface Row {
  id: any;
  name: string;
  proposed: string | null;
  status: "OK" | "DUPLICATE" | "NONE FOUND";
}

async function main(apply: boolean) {
  if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI is not set. Export it before running this script.");
    process.exit(1);
  }

  await connectDB();

  // Codes already stored in the database (uppercase via the model setter).
  const existingCodes = new Set<string>();
  for (const p of await Product.find({}, { code: 1 }).lean()) {
    if (p.code) {
      existingCodes.add(String(p.code).toUpperCase());
    }
  }

  // Products without a code.
  const withoutCode = await Product.find(
    { $or: [{ code: { $exists: false } }, { code: null }, { code: "" }] },
    { _id: 1, name: 1 }
  ).lean();

  // Count how many products propose each candidate code.
  const proposalCount = new Map<string, number>();
  const rows: Row[] = [];
  for (const p of withoutCode) {
    const code = extractCode(p.name);
    if (!code) {
      rows.push({ id: p._id, name: p.name, proposed: null, status: "NONE FOUND" });
      continue;
    }
    proposalCount.set(code, (proposalCount.get(code) || 0) + 1);
    rows.push({ id: p._id, name: p.name, proposed: code, status: "OK" });
  }

  // A code proposed for two or more products, or already in the DB, is a duplicate.
  for (const row of rows) {
    if (!row.proposed) continue;
    if ((proposalCount.get(row.proposed) || 0) > 1 || existingCodes.has(row.proposed)) {
      row.status = "DUPLICATE";
    }
  }

  const pad = (s: string, width: number) => s + " ".repeat(Math.max(0, width - s.length));

  console.log(`${pad("NAME", 46)} ${pad("PROPOSED CODE", 15)} STATUS`);
  console.log("-".repeat(72));
  for (const row of rows) {
    console.log(`${pad(row.name, 46)} ${pad(row.proposed ?? "-", 15)} ${row.status}`);
  }

  const okCount = rows.filter((r) => r.status === "OK").length;
  const duplicateCount = rows.filter((r) => r.status === "DUPLICATE").length;
  const noneCount = rows.filter((r) => r.status === "NONE FOUND").length;
  console.log(
    `\n${rows.length} product(s) without a code: ${okCount} OK, ${duplicateCount} DUPLICATE, ${noneCount} NONE FOUND`
  );

  if (!apply) {
    console.log("Dry run complete. No changes were made. Re-run with --apply to write OK rows.");
    await mongooseDisconnect();
    return;
  }

  let written = 0;
  let skipped = 0;
  for (const row of rows) {
    if (row.status !== "OK") {
      skipped++;
      continue;
    }
    // Re-check at write time: skip if another product already holds the code
    // (idempotent re-runs and races are safe).
    const conflict = await Product.findOne({ code: row.proposed, _id: { $ne: row.id } }).lean();
    if (conflict) {
      skipped++;
      continue;
    }
    await Product.updateOne({ _id: row.id }, { $set: { code: row.proposed } });
    written++;
  }

  console.log(`Applied: ${written} product(s) assigned a code. Skipped: ${skipped}.`);
  await mongooseDisconnect();
}

async function mongooseDisconnect(): Promise<void> {
  const mongoose = await import("mongoose");
  if (mongoose.connection.readyState) {
    await mongoose.connection.close();
  }
  process.exit(0);
}

const apply = process.argv.includes("--apply");
main(apply).catch((error) => {
  console.error("Backfill failed:", error);
  process.exit(1);
});
