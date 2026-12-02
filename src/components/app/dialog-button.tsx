"use client";
import { useState, type ReactNode } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

/** A button that opens a dialog. `openParam` lets a URL like ?new=1 open it directly. */
export function DialogButton({
  label,
  title,
  description,
  icon,
  variant = "primary",
  size = "sm",
  openParam,
  dialogSize = "md",
  children,
}: {
  label: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  variant?: ButtonVariant;
  size?: "sm" | "md";
  openParam?: string;
  dialogSize?: "sm" | "md" | "lg";
  children: (close: () => void) => ReactNode;
}) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [manual, setOpen] = useState(false);
  const fromUrl = Boolean(openParam && sp.get(openParam));
  const open = manual || fromUrl;
  const close = () => {
    setOpen(false);
    if (fromUrl) router.replace(pathname);
  };
  return (
    <>
      <Button variant={variant} size={size} icon={icon} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog open={open} onClose={close} title={title} description={description} size={dialogSize}>
        {open && children(() => {
          close();
          router.refresh();
        })}
      </Dialog>
    </>
  );
}
