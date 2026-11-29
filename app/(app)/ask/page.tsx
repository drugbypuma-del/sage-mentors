import type { Metadata } from "next";
import { AskAI } from "./AskAI";

export const metadata: Metadata = { title: "Ask AI" };

export default function AskPage() {
  return <AskAI />;
}
