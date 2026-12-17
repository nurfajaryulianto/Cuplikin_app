import { describe, expect, it } from "vitest";
import { APP_NAME } from "@cuplikin/shared";
import { buildApp } from "../app.js";
import { createTestAppDeps } from "./testHelpers.js";

describe("API /health", () => {
  it("returns 200 ok with Cuplikin App metadata", async () => {
    const app = await buildApp(createTestAppDeps());
    try {
      const response = await app.inject({
        method: "GET",
        url: "/health"
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.status).toBe("ok");
      expect(body.app).toBe(APP_NAME);
    } finally {
      await app.close();
    }
  });
});
