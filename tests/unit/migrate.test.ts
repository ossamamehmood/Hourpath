import { describe, it, expect } from "vitest";
import { createPglite, migrate } from "@/server/db";

describe("migrations", () => {
  it("apply cleanly and are idempotent", async () => {
    const db = await createPglite();
    const first = await migrate(db);
    expect(first).toContain("0001_init.sql");
    const second = await migrate(db);
    expect(second).toEqual([]);
    await db.close();
  });
});
