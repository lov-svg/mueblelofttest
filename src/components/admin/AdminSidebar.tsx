import { LayoutDashboard, ShoppingBag, Package, Images, Sparkles, FolderTree, Landmark, LogOut } from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { Logo } from "@/components/layout/Logo";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

type Tab = "dashboard" | "orders" | "products" | "content" | "options" | "categories" | "bank";

const general: { value: Tab; label: string; icon: any }[] = [
  { value: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { value: "orders", label: "Pedidos", icon: ShoppingBag },
  { value: "products", label: "Productos", icon: Package },
  { value: "content", label: "Contenido", icon: Images },
  { value: "options", label: "Opciones", icon: Sparkles },
  { value: "categories", label: "Categorías", icon: FolderTree },
];

const settings: { value: Tab; label: string; icon: any }[] = [
  { value: "bank", label: "Datos bancarios", icon: Landmark },
];

export const AdminSidebar = ({
  user,
}: {
  user: { email: string | null; name: string | null };
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  // Determine active tab from URL: /admin?tab=... or /admin/products/* → products
  const isProductRoute = location.pathname.startsWith("/admin/products");
  const params = new URLSearchParams(location.search);
  const tabParam = (params.get("tab") as Tab | null) ?? "dashboard";
  const active: Tab = isProductRoute ? "products" : tabParam;

  const goTo = (t: Tab) => {
    navigate(`/admin?tab=${t}`);
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate("/auth", { replace: true });
  };

  return (
    <aside className="sticky top-3 hidden h-[calc(100vh-1.5rem)] w-64 shrink-0 flex-col self-start rounded-2xl border bg-card shadow-sm lg:flex">
      <div className="flex items-center justify-between p-5">
        <Logo className="h-9" />
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
        <Section title="General" items={general} active={active} onChange={goTo} />
        <Section title="Help & Settings" items={settings} active={active} onChange={goTo} />
      </nav>

      <div className="border-t p-3">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">
            {(user.name ?? user.email ?? "A").charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user.name ?? "Administrador"}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          </div>
          <Button size="icon" variant="ghost" onClick={signOut} aria-label="Cerrar sesión">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </aside>
  );
};

const Section = ({
  title,
  items,
  active,
  onChange,
}: {
  title: string;
  items: { value: Tab; label: string; icon: any }[];
  active: Tab;
  onChange: (t: Tab) => void;
}) => (
  <div>
    <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>
    <div className="space-y-1">
      {items.map((it) => {
        const Icon = it.icon;
        const isActive = active === it.value;
        return (
          <button
            key={it.value}
            onClick={() => onChange(it.value)}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
              isActive
                ? "bg-primary/10 text-primary"
                : "text-foreground/70 hover:bg-muted hover:text-foreground"
            )}
          >
            <Icon className="h-4 w-4" />
            <span>{it.label}</span>
          </button>
        );
      })}
    </div>
  </div>
);
