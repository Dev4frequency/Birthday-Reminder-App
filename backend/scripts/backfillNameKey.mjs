/**
 * Prepares the `birthdays` collection for the unique index that stops the same
 * person being saved twice.
 *
 * Run order matters, and the first attempt got it wrong:
 *
 *   1. **Remove existing duplicates.** A unique index refuses to build over
 *      data that violates it, so skipping this turns a deploy into a failed
 *      deploy.
 *   2. **Backfill `nameKey`** on rows written before the field existed.
 *   3. **Build the index.**
 *
 * Doing (2) before (1) fails, because writing a `nameKey` onto rows that are
 * already duplicates is the moment they collide. Mongoose also builds a
 * model's indexes the instant it connects, which created the unique index over
 * dirty data before this script could clean it — hence `autoIndex: false`
 * below, and the explicit build at the end.
 *
 * **Dry run by default.** It prints exactly what it would delete and changes
 * nothing. Pass `--apply` to carry it out.
 *
 *   node scripts/backfillNameKey.mjs            # show me
 *   node scripts/backfillNameKey.mjs --apply    # do it
 *
 * Safe to run twice: with the duplicates gone there is nothing for the second
 * pass to remove, and the backfill is a no-op once every row has a key.
 *
 * Of each duplicate group the **oldest row is kept** — it is the one the user
 * created deliberately; the rest are the artefacts of a double submit or a
 * race. Its photo and note survive with it.
 */
import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import Birthday, { toNameKey } from "../models/Birthday.js";

const INDEX_NAME = "uniq_user_nameKey_birthdate";
const APPLY = process.argv.includes("--apply");

const main = async () => {
  if (!process.env.MONGO_URL) {
    console.error("MONGO_URL is not set.");
    process.exit(1);
  }

  // `autoIndex: false` is load-bearing rather than tidiness. Mongoose builds a
  // model's indexes as soon as it connects, so on the first attempt the unique
  // index existed before this script had removed the rows that violate it, and
  // the backfill then died on E11000 against an index it had just caused to be
  // created. The index is built at the end, once the data can support it.
  await mongoose.connect(process.env.MONGO_URL, { autoIndex: false });
  console.log(
    APPLY
      ? "MODE: APPLY — changes will be written\n"
      : "MODE: dry run — nothing will be changed\n"
  );

  // A previous failed run can leave the index in place over dirty data. Drop
  // it so this run starts from the state a fresh deploy would see.
  if (APPLY) {
    try {
      await Birthday.collection.dropIndex(INDEX_NAME);
      console.log(`dropped a pre-existing ${INDEX_NAME}\n`);
    } catch {
      /* not there, which is the normal case */
    }
  }

  // ---- 1. Duplicates -----------------------------------------------------
  // Grouped on the normalised key, which is the rule the index will enforce.
  // Grouping on `name` would miss "Mum" / "mum" / "MUM" — and those are
  // exactly the rows that would then fail the build.
  const groups = await Birthday.aggregate([
    {
      $group: {
        _id: {
          userId: "$userId",
          nameKey: {
            $toLower: { $trim: { input: { $ifNull: ["$nameKey", "$name"] } } },
          },
          birthdate: "$birthdate",
        },
        rows: { $push: { id: "$_id", name: "$name", createdAt: "$createdAt" } },
        count: { $sum: 1 },
      },
    },
    { $match: { count: { $gt: 1 } } },
  ]);

  console.log(`duplicate groups: ${groups.length}`);

  const doomed = [];
  for (const group of groups) {
    const ordered = [...group.rows].sort(
      (a, b) => new Date(a.createdAt ?? 0) - new Date(b.createdAt ?? 0)
    );
    const [keep, ...remove] = ordered;
    doomed.push(...remove.map((row) => row.id));

    const on = group._id.birthdate?.toISOString?.().slice(0, 10);
    console.log(`\n  "${group._id.nameKey}" on ${on} — ${group.count} rows`);
    console.log(
      `    KEEP   "${keep.name}"  ${keep.createdAt?.toISOString?.().slice(0, 19)}  ${keep.id}`
    );
    for (const row of remove) {
      console.log(
        `    REMOVE "${row.name}"  ${row.createdAt?.toISOString?.().slice(0, 19)}  ${row.id}`
      );
    }
  }

  console.log(`\nrows to remove: ${doomed.length}`);
  if (doomed.length && APPLY) {
    const result = await Birthday.deleteMany({ _id: { $in: doomed } });
    console.log(`  removed ${result.deletedCount}`);
  }

  // ---- 2. Backfill -------------------------------------------------------
  const missing = await Birthday.find(
    { $or: [{ nameKey: { $exists: false } }, { nameKey: null }] },
    "name"
  )
    .select("+nameKey")
    .lean();

  console.log(`\nrows without a nameKey: ${missing.length}`);
  if (missing.length && APPLY) {
    const result = await Birthday.bulkWrite(
      missing.map((row) => ({
        updateOne: {
          filter: { _id: row._id },
          update: { $set: { nameKey: toNameKey(row.name) } },
        },
      })),
      { ordered: false }
    );
    console.log(`  backfilled ${result.modifiedCount}`);
  }

  // ---- 3. The index ------------------------------------------------------
  if (APPLY) {
    console.log("\nbuilding the unique index...");
    await Birthday.syncIndexes();
    const built = (await Birthday.collection.indexes()).find(
      (index) => index.name === INDEX_NAME
    );
    console.log(
      built
        ? `  built: ${JSON.stringify(built.key)} unique=${built.unique}`
        : "  NOT BUILT"
    );
  } else {
    console.log("\n(dry run — the index was not touched)");
  }

  console.log(`\ntotal birthdays: ${await Birthday.countDocuments()}`);
  await mongoose.disconnect();
};

main().catch(async (error) => {
  console.error("\nFAILED:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
