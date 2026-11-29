import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as admin from "firebase-admin";

const DEV_PROJECT_ID = "quikpack-tally-dev-787fd";
const IMPORT_UID = "whatsapp-catalog-import";

interface CatalogItem {
  sku: string;
  title: string;
  description: string;
  category: string;
  image: string;
}

function readEnv(name: string): string {
  const source = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
  const start = source.indexOf(`${name}=`);
  if (start < 0) {
    throw new Error(`Missing ${name} in .env.local`);
  }
  let raw = source.slice(start + name.length + 1);
  const quote = raw[0];
  if (quote === "'" || quote === '"') {
    const end = raw.indexOf(quote, 1);
    if (end < 0) {
      throw new Error(`Unterminated ${name} in .env.local`);
    }
    raw = raw.slice(0, end + 1);
  } else {
    raw = raw.split(/\r?\n/, 1)[0];
  }
  return raw.trim();
}

function parseEnvValue(raw: string): unknown {
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    const inner = raw.slice(1, -1);
    try {
      return JSON.parse(inner);
    } catch {
      return inner;
    }
  }
  return raw;
}

async function main() {
  const serviceAccount = parseEnvValue(
    readEnv("FIREBASE_SERVICE_ACCOUNT_JSON"),
  ) as admin.ServiceAccount & { project_id?: string };
  const configuredProject = parseEnvValue(readEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID"));

  if (
    !serviceAccount.project_id ||
    serviceAccount.project_id !== DEV_PROJECT_ID ||
    configuredProject !== DEV_PROJECT_ID
  ) {
    throw new Error(`Refusing to import outside ${DEV_PROJECT_ID}.`);
  }

  if (admin.apps.length === 0) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      projectId: DEV_PROJECT_ID,
    });
  }

  const db = admin.firestore();
  const catalog = JSON.parse(
    readFileSync(resolve(process.cwd(), "scripts/whatsapp-catalog.json"), "utf8"),
  ) as { items: CatalogItem[] };

  const catalogueCol = db.collection("catalogue");
  const batch = db.batch();
  const now = admin.firestore.FieldValue.serverTimestamp();
  const seen = new Set<string>();

  for (const item of catalog.items) {
    if (seen.has(item.sku)) {
      continue;
    }
    seen.add(item.sku);

    // Static fields only: never overwrite priceConfirmed or accountant-approved prices.
    batch.set(
      catalogueCol.doc(`catalogue-${item.sku}`),
      {
        sku: item.sku,
        title: item.title,
        description: item.title,
        pack: item.description,
        category: item.category,
        image: item.image,
        source: "WhatsApp catalogue",
        resellable: true,
        createdBy: IMPORT_UID,
        updatedBy: IMPORT_UID,
        createdAt: now,
        updatedAt: now,
      },
      { merge: true },
    );
  }

  await batch.commit();
  console.log(JSON.stringify({ project: DEV_PROJECT_ID, written: seen.size, pricesUpdated: 0 }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
