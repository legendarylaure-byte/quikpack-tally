import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/invoices/quick-add/route";

test("invoice quick-add rejects requests without a member token", async () => {
  const response = await POST(
    new Request("http://localhost/api/invoices/quick-add", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "customer", name: "Ama" }),
    }),
  );
  assert.equal(response.status, 401);
});
