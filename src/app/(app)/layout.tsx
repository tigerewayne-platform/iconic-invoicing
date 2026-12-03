import { InstallHint } from "@/components/InstallHint";
import { Sidebar } from "@/components/Sidebar";
import { requireUser } from "@/lib/auth";
import { newAcceptances } from "@/lib/data";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, accepted] = await Promise.all([requireUser(), newAcceptances()]);
  return (
    <div className="min-h-screen">
      <Sidebar userName={user.name} newAccepted={accepted.length} />
      <main className="pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
          <InstallHint />
          {children}
        </div>
      </main>
    </div>
  );
}
