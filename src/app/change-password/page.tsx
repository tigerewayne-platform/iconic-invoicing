import { redirect } from "next/navigation";
import { AuthShell } from "@/components/AuthShell";
import { OwnPasswordForm } from "@/components/LoginForm";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Choose your password" };
export const dynamic = "force-dynamic";

export default async function ChangePasswordPage() {
  const me = await requireUser({ leads: true, tempPassword: true });
  if (!me.mustChangePassword) redirect(me.role === "leads" ? "/leads" : "/");
  return (
    <AuthShell title="Choose your password" sub={`Welcome, ${me.name.split(" ")[0]}. Swap the temporary password for one only you know. At least 8 characters.`}>
      <OwnPasswordForm />
    </AuthShell>
  );
}
