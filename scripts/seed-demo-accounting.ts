import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as admin from "firebase-admin";
import { getDemoRecords } from "../src/lib/demo-fallback";

const COMPANY_ID = "quikpack-main";
const SEED_UID = "demo-seed";
const serviceAccountPath = resolve(process.cwd(), ".secrets/firebase-dev-service-account.json");
const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, "utf8")) as {
  project_id: string;
};
if (serviceAccount.project_id.includes("prod")) {
  throw new Error("Refusing to seed a production Firebase project.");
}

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount as admin.ServiceAccount),
  projectId: serviceAccount.project_id,
});

const db = admin.firestore();
const now = admin.firestore.FieldValue.serverTimestamp();

type SeedGroup = {
  collectionName: string;
  records: Array<Record<string, unknown> & { id: string }>;
};

async function main() {
  const records = getDemoRecords();
  const list = (name: keyof typeof records) => records[name] ?? [];

  const groups: SeedGroup[] = [
    { collectionName: "settings", records: list("settings") },
    { collectionName: "accounts", records: list("accounts") },
    { collectionName: "parties", records: list("parties") },
    { collectionName: "vouchers", records: list("vouchers") },
    { collectionName: "invoices", records: list("invoices") },
    { collectionName: "payments", records: list("payments") },
  ];

  let written = 0;
  for (const group of groups) {
    const target = db.collection(group.collectionName).doc(COMPANY_ID).collection(group.collectionName);
    let batch = db.batch();
    let pending = 0;
    for (const record of group.records) {
      const { id, ...fields } = record;
      batch.set(
        target.doc(id),
        {
          ...fields,
          companyId: COMPANY_ID,
          createdBy: SEED_UID,
          updatedBy: SEED_UID,
          createdAt: now,
          updatedAt: now,
        },
        { merge: true },
      );
      pending += 1;
      written += 1;
      if (pending === 400) {
        await batch.commit();
        batch = db.batch();
        pending = 0;
      }
    }
    if (pending > 0) {
      await batch.commit();
    }
    console.log(`${group.collectionName}: ${group.records.length}`);
  }

  console.log(JSON.stringify({ project: serviceAccount.project_id, companyId: COMPANY_ID, written }));
}

main().catch((error) => {
  console.error("Accounting demo seed failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
