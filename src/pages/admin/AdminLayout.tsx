import { useEffect, useState } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/layout/Logo";
import { AdminSidebar } from "@/components/admin/AdminSidebar";

export type AdminUser = { email: string | null; name: string | null };

const AdminLayout = () => {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [user, setUser] = useState<AdminUser>({ email: null, name: null });

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      if (!data.session) {
        navigate("/auth", { replace: true });
        return;
      }
      const u = data.session.user;
      setUser({
        email: u.email ?? null,
        name: (u.user_metadata?.full_name as string) ?? (u.user_metadata?.name as string) ?? null,
      });
      const { data: roles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", u.id)
        .eq("role", "admin");
      setIsAdmin((roles?.length ?? 0) > 0);
      setChecking(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (!session) navigate("/auth", { replace: true });
    });
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, [navigate]);

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
        <Logo className="h-10" />
        <p className="text-muted-foreground">Tu cuenta no tiene permisos de administrador.</p>
        <Button variant="outline" onClick={() => supabase.auth.signOut().then(() => navigate("/auth"))}>
          Cerrar sesión
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-secondary/40">
      <div className="flex gap-4 p-3 lg:p-4">
        <AdminSidebar user={user} />
        <main className="flex-1 min-w-0 space-y-5">
          <Outlet context={{ user }} />
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
