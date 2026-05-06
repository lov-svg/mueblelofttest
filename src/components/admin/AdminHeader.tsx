import { Bell, Search, Mail } from "lucide-react";
import { Input } from "@/components/ui/input";

export const AdminHeader = ({
  greeting,
  user,
}: {
  greeting: string;
  user: { email: string | null; name: string | null };
}) => {
  return (
    <header className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm md:flex-row md:items-center md:justify-between">
      <div>
        <p className="text-sm text-muted-foreground">{greeting},</p>
        <h1 className="font-display text-2xl">{user.name ?? "Administrador"}</h1>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative hidden md:block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Buscar pedidos, productos…" className="w-64 rounded-full bg-muted/40 pl-9" />
        </div>

        <button className="relative flex h-10 w-10 items-center justify-center rounded-full bg-muted/40 text-foreground/80 hover:bg-muted">
          <Bell className="h-4 w-4" />
          <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-warning" />
        </button>
        <button className="relative flex h-10 w-10 items-center justify-center rounded-full bg-muted/40 text-foreground/80 hover:bg-muted">
          <Mail className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3 rounded-full border bg-background py-1 pl-1 pr-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
            {(user.name ?? user.email ?? "A").charAt(0).toUpperCase()}
          </div>
          <div className="hidden text-left sm:block">
            <p className="text-xs font-medium leading-tight">{user.name ?? "Admin"}</p>
            <p className="text-[10px] leading-tight text-muted-foreground">{user.email}</p>
          </div>
        </div>
      </div>
    </header>
  );
};
