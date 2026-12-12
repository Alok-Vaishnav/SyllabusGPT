import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";

test("health exposes upload size without requiring authentication", async () => {
  const app = createApp({
    config: {
      clientUrl: "http://localhost:5173",
      clerkSecretKey: "test-secret",
      maxFileSizeBytes: 5242880,
      maxFilesPerUpload: 3,
      downloadUrlTtlSeconds: 120,
    },
    storage: {},
  });

  const response = await request(app).get("/api/health");
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    success: true,
    status: "ok",
    upload: { maxFileSizeBytes: 5242880 },
  });
});
