"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

const SIZE = 256;

/** Center-crops to a square and shrinks to 256 px, so uploads are ~15 KB. */
async function prepare(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const sx = (bitmap.width - side) / 2;
    const sy = (bitmap.height - side) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, SIZE, SIZE);
    const blob =
      (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.86))) ??
      (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.86)));
    if (!blob) throw new Error("encode");
    return blob;
  } finally {
    bitmap.close();
  }
}

export function AvatarUploader({ userId, name, version, size = 64 }: { userId: string; name: string; version: number | null; size?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(version);
  const router = useRouter();
  const { toast } = useToast();

  const upload = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast({ tone: "error", title: "Choose an image file." });
      return;
    }
    setBusy(true);
    try {
      const blob = await prepare(file);
      const fd = new FormData();
      fd.append("photo", blob, "photo.webp");
      const r = await fetch("/api/me/avatar", { method: "POST", body: fd });
      const j = (await r.json().catch(() => ({}))) as { version?: number; error?: string };
      if (!r.ok || !j.version) throw new Error(j.error ?? "Couldn't save your photo.");
      setCurrent(j.version);
      toast({ tone: "success", title: "Photo updated." });
      router.refresh();
    } catch (e) {
      toast({ tone: "error", title: e instanceof Error && e.message !== "encode" ? e.message : "That image couldn't be read. Try a JPEG or PNG." });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const remove = async () => {
    setBusy(true);
    const r = await fetch("/api/me/avatar", { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (r?.ok) {
      setCurrent(null);
      toast({ tone: "success", title: "Photo removed." });
      router.refresh();
    } else toast({ tone: "error", title: "Couldn't remove your photo." });
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Avatar name={name} size={size} userId={userId} version={current} />
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label="Choose a profile photo"
          onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])}
        />
        <Button size="sm" variant="secondary" icon={<Camera className="h-4 w-4" />} loading={busy} onClick={() => input.current?.click()}>
          {current ? "Change photo" : "Add a photo"}
        </Button>
        {current && (
          <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} disabled={busy} onClick={() => void remove()}>
            Remove
          </Button>
        )}
      </div>
    </div>
  );
}
