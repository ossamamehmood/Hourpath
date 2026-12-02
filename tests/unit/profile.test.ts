import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, addMember } from "./helpers";
import { withUser } from "@/server/db/context";
import { readAvatar, removeAvatar, setAvatar } from "@/server/services/profile";

beforeAll(async () => {
  await setupDb();
});

// Smallest valid-looking headers; the server sniffs bytes, it doesn't decode.
const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(40, 1)]);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 2)]);

describe("profile photos", () => {
  it("accepts real images only, and caps the size", async () => {
    const u = await makeUser("Photo Person");
    await expect(withUser(u.id, (tx) => setAvatar(tx, u.id, Buffer.from("<svg onload=alert(1)>")))).rejects.toThrow(/JPEG, PNG or WebP/);
    await expect(withUser(u.id, (tx) => setAvatar(tx, u.id, Buffer.concat([png, Buffer.alloc(210_000)])))).rejects.toThrow(/too large/);
    const v = await withUser(u.id, (tx) => setAvatar(tx, u.id, webp));
    expect(v).toBeGreaterThan(0);
    const self = await withUser(u.id, (tx) => readAvatar(tx, u.id));
    expect(self?.avatar_mime).toBe("image/webp");
  });

  it("is visible to workspace teammates and nobody else", async () => {
    const owner = await makeUser("Owner");
    const mate = await makeUser("Mate");
    const stranger = await makeUser("Stranger");
    const slug = await makeWorkspace(owner.id, "Photos");
    await addMember(slug, mate.id, "member");
    await withUser(owner.id, (tx) => setAvatar(tx, owner.id, png));

    expect(await withUser(mate.id, (tx) => readAvatar(tx, owner.id))).toBeTruthy();
    expect(await withUser(stranger.id, (tx) => readAvatar(tx, owner.id))).toBeNull();

    await withUser(owner.id, (tx) => removeAvatar(tx, owner.id));
    expect(await withUser(mate.id, (tx) => readAvatar(tx, owner.id))).toBeNull();
  });

  it("can't change someone else's photo", async () => {
    const a = await makeUser("A");
    const b = await makeUser("B");
    const slug = await makeWorkspace(a.id, "Shared");
    await addMember(slug, b.id, "admin");
    // Row Level Security keeps the update to the caller's own row.
    await expect(withUser(b.id, (tx) => setAvatar(tx, a.id, png))).rejects.toThrow();
    expect(await withUser(a.id, (tx) => readAvatar(tx, a.id))).toBeNull();
  });
});
