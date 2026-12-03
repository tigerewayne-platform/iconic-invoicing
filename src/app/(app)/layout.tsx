import { Sidebar } from "@/components/Sidebar";
import { requireUser } from "@/lib/auth";
import { newAcceptances } from "@/lib/data";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, accepted] = await Promise.all([requireUser(), newAcceptances()]);
  return (
    <div className="min-h-screen">
      <Sidebar userName={user.name} newAccepted={accepted.length} />
      <main className="lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">{children}</div>
      </main>
    </div>
  );
}
