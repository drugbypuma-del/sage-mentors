import type { Metadata } from "next";
import { ChiefOfStaff } from "./ChiefOfStaff";

export const metadata: Metadata = { title: "Chief of Staff" };

// Open to all 4 partners for continuity; Dario manages it. The (app) layout and proxy already limit it to the team.
export default function CosPage() {
  return <ChiefOfStaff />;
}
