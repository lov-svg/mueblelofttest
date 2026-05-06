import { useOutletContext, useSearchParams } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { OrdersPanel } from "@/components/admin/OrdersPanel";
import { ProductsPanel } from "@/components/admin/ProductsPanel";
import { CategoriesPanel } from "@/components/admin/CategoriesPanel";
import { BankSettingsPanel } from "@/components/admin/BankSettingsPanel";
import { OptionsPanel } from "@/components/admin/OptionsPanel";
import { ContentPanel } from "@/components/admin/ContentPanel";
import { DashboardPanel } from "@/components/admin/DashboardPanel";
import { AdminHeader } from "@/components/admin/AdminHeader";
import type { AdminUser } from "@/pages/admin/AdminLayout";

type Tab = "dashboard" | "orders" | "products" | "content" | "options" | "categories" | "bank";
const VALID_TABS: Tab[] = ["dashboard", "orders", "products", "content", "options", "categories", "bank"];

const greetingFor = (date = new Date()) => {
  const h = date.getHours();
  if (h < 12) return "Buenos días";
  if (h < 19) return "Buenas tardes";
  return "Buenas noches";
};

const labelFor = (t: Tab) =>
  ({ dashboard: "Dashboard", orders: "Pedidos", products: "Productos", content: "Contenido", options: "Opciones", categories: "Categorías", bank: "Bancarios" } as const)[t];

const Admin = () => {
  const { user } = useOutletContext<{ user: AdminUser }>();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get("tab") as Tab | null;
  const tab: Tab = tabParam && VALID_TABS.includes(tabParam) ? tabParam : "dashboard";

  const setTab = (t: Tab) => {
    const next = new URLSearchParams(params);
    next.set("tab", t);
    setParams(next, { replace: true });
  };

  return (
    <>
      <SEO title="Panel Admin · Mueble Loft" />
      <AdminHeader greeting={greetingFor()} user={user} />

      {/* Mobile tab switcher (sidebar is hidden on small screens) */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 lg:hidden">
        {VALID_TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium ${
              tab === t ? "border-primary bg-primary text-primary-foreground" : "bg-card"
            }`}
          >
            {labelFor(t)}
          </button>
        ))}
      </div>

      <section className="rounded-2xl border bg-card p-5 shadow-sm lg:p-6">
        {tab === "dashboard" && <DashboardPanel />}
        {tab === "orders" && <OrdersPanel />}
        {tab === "products" && <ProductsPanel />}
        {tab === "content" && <ContentPanel />}
        {tab === "options" && <OptionsPanel />}
        {tab === "categories" && <CategoriesPanel />}
        {tab === "bank" && <BankSettingsPanel />}
      </section>
    </>
  );
};

export default Admin;
