import type { Metadata } from "next";
import { CalendarBoard } from "./CalendarBoard";

export const metadata: Metadata = { title: "Calendar" };

export default function CalendarPage() {
  return <CalendarBoard />;
}
