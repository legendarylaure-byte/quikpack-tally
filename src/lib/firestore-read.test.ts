import assert from "node:assert/strict";
import test from "node:test";
import { FirestoreTimeoutError, withFirestoreReadTimeout } from "./firestore-read";

test("Firestore timeout returns a quota-style error for a slow read", async () => {
  await assert.rejects(
    withFirestoreReadTimeout(new Promise(() => {}), 5),
    (error: unknown) => error instanceof FirestoreTimeoutError && error.code === 8,
  );
});

test("Firestore timeout passes through a fast result", async () => {
  assert.equal(await withFirestoreReadTimeout(Promise.resolve("ok"), 100), "ok");
});
