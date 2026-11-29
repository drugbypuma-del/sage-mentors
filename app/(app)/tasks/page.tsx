import type { Metadata } from "next";
import { ActionBoard } from "./ActionBoard";

export const metadata: Metadata = { title: "Action Board" };

export default function TasksPage() {
  return <ActionBoard />;
}
