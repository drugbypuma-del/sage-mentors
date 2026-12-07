import { redirect } from "next/navigation";
import { getTeamUser } from "@/lib/supabase/server";
import { isChiefEmail, nameForEmail, type MemberName } from "@/lib/team";
import { Providers, type Me } from "@/components/providers";
import { Header } from "@/components/Header";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = await getTeamUser();
  if (!user) redirect("/login");

  const me: Me = {
    id: user.id,
    email: user.email!.toLowerCase(),
    name: nameForEmail(user.email) as MemberName,
    isChief: isChiefEmail(user.email),
  };

  return (
    <Providers me={me}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-card focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <Header />
      <main id="main" className="mx-auto w-full min-w-0 max-w-6xl overflow-x-clip px-4 pb-6 pt-4 sm:px-6 sm:py-8">
        {children}
      </main>
    </Providers>
  );
}
