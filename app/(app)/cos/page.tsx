import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTeamUser } from "@/lib/supabase/server";
import { isChiefEmail } from "@/lib/team";
import { ChiefOfStaff } from "./ChiefOfStaff";

export const metadata: Metadata = { title: "Chief of Staff" };

export default async function CosPage() {
  const { user } = await getTeamUser();
  // Hidden from everyone but Dario (the proxy redirects too; this is a second lock).
  if (!user || !isChiefEmail(user.email)) notFound();
  return <ChiefOfStaff />;
}
