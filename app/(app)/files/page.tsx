import type { Metadata } from "next";
import { FilesBoard } from "./FilesBoard";

export const metadata: Metadata = { title: "Shared Files" };

export default function FilesPage() {
  return <FilesBoard />;
}
