"use client";
import { motion } from "motion/react";

/** Every page in a workspace eases in: a short fade and a small rise. */
export default function WorkspaceTemplate({ children }: { children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
      {children}
    </motion.div>
  );
}
