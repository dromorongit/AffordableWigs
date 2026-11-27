import { connectDB } from "@/lib/mongodb";
import StylingService from "@/models/StylingService";
import mongoose from "mongoose";

const TARGETS: { match: RegExp; price: number; label: string }[] = [
  { match: /^closure(\s+styling)?$/i, price: 80, label: "Closure" },
  { match: /^frontal(\s+styling)?$/i, price: 100, label: "Frontal" },
];

function matchesService(service: { name: string; slug: string }, match: RegExp): boolean {
  return match.test(service.name.trim()) || match.test(service.slug.trim().replace(/-/g, " "));
}

async function main() {
  const apply = process.argv.includes("--apply");

  if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI environment variable is not set.");
    process.exit(1);
  }

  await connectDB();

  const services = await StylingService.find({}).lean();

  for (const target of TARGETS) {
    const found = services.find((s) => matchesService(s as { name: string; slug: string }, target.match));

    if (!found) {
      console.log(`${target.label}: NOT FOUND`);
      continue;
    }

    const before = Number((found as { price: number }).price);
    console.log(`${target.label} (${(found as { name: string }).name}): before=${before} after=${target.price}`);

    if (apply && before !== target.price) {
      await StylingService.updateOne({ _id: (found as { _id: unknown })._id }, { $set: { price: target.price } });
      console.log(`  -> updated`);
    } else if (apply) {
      console.log(`  -> already up to date`);
    } else {
      console.log(`  -> dry run, no changes written`);
    }
  }

  await mongoose.connection.close();
}

main().catch((err) => {
  console.error("Failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
