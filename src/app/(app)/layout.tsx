import { InstallHint } from "@/components/InstallHint";
import { Sidebar } from "@/components/Sidebar";
import { requireUser } from "@/lib/auth";
import { newAcceptances } from "@/lib/data";
import { unseenLeads } from "@/lib/leads";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, accepted, leads] = await Promise.all([requireUser({ leads: true }), newAcceptances(), unseenLeads()]);
  return (
    <div className="min-h-screen">
      <Sidebar userName={user.name} newAccepted={accepted.length} newLeads={leads.length} leadsOnly={user.role === "leads"} />
      <main className="pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
          <InstallHint />
          {children}
        </div>
      </main>
    </div>
  );
}
