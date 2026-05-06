import { useEffect, useMemo, useState } from "react";
import { Loader2, ArrowUpRight, MoreHorizontal, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatPrice } from "@/lib/format";
import { Area, AreaChart, ResponsiveContainer, PieChart, Pie, Cell, RadialBarChart, RadialBar } from "recharts";

type Order = {
  id: string;
  total: number;
  status: string;
  created_at: string;
};

type OrderItem = {
  id: string;
  product_id: string | null;
  product_name: string;
  product_image: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
};

type Product = {
  id: string;
  name: string;
  base_price: number;
  images: string[];
  category_id: string | null;
};

type Category = { id: string; name: string };

const sparklineUp = [3, 4, 5, 4, 6, 7, 8, 9, 8, 10];
const sparklineDown = [10, 9, 8, 9, 7, 6, 5, 4, 5, 3];

export const DashboardPanel = () => {
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    (async () => {
      const [{ data: o }, { data: it }, { data: p }, { data: c }] = await Promise.all([
        supabase.from("orders").select("id,total,status,created_at"),
        supabase.from("order_items").select("id,product_id,product_name,product_image,quantity,unit_price,line_total"),
        supabase.from("products").select("id,name,base_price,images,category_id"),
        supabase.from("categories").select("id,name"),
      ]);
      setOrders((o ?? []) as Order[]);
      setItems((it ?? []) as OrderItem[]);
      setProducts((p ?? []) as Product[]);
      setCategories((c ?? []) as Category[]);
      setLoading(false);
    })();
  }, []);

  const stats = useMemo(() => {
    const totalRevenue = orders
      .filter((o) => o.status !== "pending" && o.status !== "cancelled")
      .reduce((s, o) => s + Number(o.total), 0);
    const totalDeals = orders.length;
    const totalCustomers = new Set(orders.map((o) => o.id)).size;
    return { totalRevenue, totalDeals, totalCustomers };
  }, [orders]);

  const funnel = useMemo(() => {
    const pending = orders.filter((o) => o.status === "pending").length;
    const paid = orders.filter((o) => o.status === "paid").length;
    const shipped = orders.filter((o) => o.status === "shipped").length;
    const delivered = orders.filter((o) => o.status === "delivered").length;
    return [
      { label: "Pedidos creados", value: orders.length, sub: "Total", color: "hsl(var(--primary) / 0.85)" },
      { label: "Pagados", value: paid + shipped + delivered, sub: "Confirmados", color: "hsl(var(--primary) / 0.65)" },
      { label: "Enviados", value: shipped + delivered, sub: "En tránsito", color: "hsl(var(--primary) / 0.45)" },
      { label: "Entregados", value: delivered, sub: "Completados", color: "hsl(var(--primary) / 0.3)" },
    ];
  }, [orders]);

  const topProducts = useMemo(() => {
    const byId = new Map<string, { name: string; image: string | null; qty: number; earnings: number; price: number }>();
    items.forEach((i) => {
      const key = i.product_id ?? i.product_name;
      const cur = byId.get(key) ?? { name: i.product_name, image: i.product_image, qty: 0, earnings: 0, price: Number(i.unit_price) };
      cur.qty += i.quantity;
      cur.earnings += Number(i.line_total);
      byId.set(key, cur);
    });
    const arr = Array.from(byId.values()).sort((a, b) => b.earnings - a.earnings).slice(0, 5);
    if (arr.length === 0) {
      return products.slice(0, 5).map((p) => ({
        name: p.name, image: p.images?.[0] ?? null,
        qty: 0, earnings: 0, price: Number(p.base_price),
      }));
    }
    return arr;
  }, [items, products]);

  const categoryBreakdown = useMemo(() => {
    const byCat = new Map<string, number>();
    const productMap = new Map(products.map((p) => [p.id, p]));
    items.forEach((i) => {
      if (!i.product_id) return;
      const prod = productMap.get(i.product_id);
      const catId = prod?.category_id ?? "other";
      byCat.set(catId, (byCat.get(catId) ?? 0) + Number(i.line_total));
    });
    const total = Array.from(byCat.values()).reduce((s, v) => s + v, 0);
    const palette = ["hsl(var(--primary))", "hsl(var(--primary) / 0.55)", "hsl(38 90% 55%)"];
    const entries = Array.from(byCat.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, value], idx) => ({
        name: categories.find((c) => c.id === id)?.name ?? "Otros",
        value,
        pct: total > 0 ? (value / total) * 100 : 0,
        color: palette[idx],
      }));
    return { entries, total };
  }, [items, products, categories]);

  const orderStats = useMemo(() => {
    const pending = orders.filter((o) => o.status === "pending").length;
    const processing = orders.filter((o) => o.status === "paid" || o.status === "shipped").length;
    const delivered = orders.filter((o) => o.status === "delivered").length;
    const total = pending + processing + delivered || 1;
    const deliveredPct = Math.round((delivered / total) * 100);
    return {
      data: [
        { name: "Pendientes", value: pending, color: "hsl(36 18% 80%)" },
        { name: "En proceso", value: processing, color: "hsl(0 72% 65%)" },
        { name: "Entregados", value: delivered, color: "hsl(73 39% 36%)" },
      ],
      deliveredPct,
    };
  }, [orders]);

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
      {/* LEFT: KPIs + funnel + top products */}
      <div className="space-y-5">
        {/* KPI cards */}
        <div className="grid gap-4 sm:grid-cols-3">
          <KpiCard
            label="Pedidos totales"
            value={stats.totalDeals.toString()}
            delta="+30%"
            deltaPositive
            tint="bg-sky-100/70"
            spark={sparklineUp}
            sparkColor="hsl(73 39% 36%)"
          />
          <KpiCard
            label="Ingresos confirmados"
            value={formatPrice(stats.totalRevenue)}
            delta="-15%"
            deltaPositive={false}
            tint="bg-emerald-100/60"
            spark={sparklineDown}
            sparkColor="hsl(0 72% 55%)"
          />
          <KpiCard
            label="Productos activos"
            value={products.length.toString()}
            delta="+23%"
            deltaPositive
            tint="bg-indigo-100/60"
            spark={sparklineUp}
            sparkColor="hsl(73 39% 36%)"
          />
        </div>

        {/* Sales funnel */}
        <Card>
          <CardHeaderRow title="Embudo de ventas" />
          <div className="grid gap-4 px-5 pb-2 sm:grid-cols-4">
            {funnel.map((f) => (
              <div key={f.label}>
                <p className="text-xs text-muted-foreground">{f.label}</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-display text-2xl">{f.value}</span>
                  <span className="rounded-full bg-success/15 px-1.5 py-0.5 text-[10px] font-medium text-success">
                    <ArrowUpRight className="inline h-3 w-3" /> 8.32%
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{f.sub}</p>
              </div>
            ))}
          </div>
          <div className="grid h-32 grid-cols-4 gap-1 px-5 pb-5">
            {funnel.map((f, idx) => (
              <div key={idx} className="rounded-md" style={{ background: f.color, height: `${100 - idx * 18}%`, alignSelf: "end" }} />
            ))}
          </div>
        </Card>

        {/* Top selling products */}
        <Card>
          <CardHeaderRow title="Productos más vendidos" />
          <div className="overflow-x-auto px-2 pb-4">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-2 text-left font-medium">Producto</th>
                  <th className="px-3 py-2 text-right font-medium">Vendidos</th>
                  <th className="px-3 py-2 text-right font-medium">Precio</th>
                  <th className="px-3 py-2 text-right font-medium">Ingresos</th>
                </tr>
              </thead>
              <tbody>
                {topProducts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">Aún no hay ventas registradas.</td>
                  </tr>
                ) : (
                  topProducts.map((p, i) => (
                    <tr key={i} className="border-t">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 overflow-hidden rounded-md bg-muted">
                            {p.image && <img src={p.image} alt="" className="h-full w-full object-cover" />}
                          </div>
                          <span className="font-medium">{p.name}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right">{p.qty}</td>
                      <td className="px-3 py-3 text-right">{formatPrice(p.price)}</td>
                      <td className="px-3 py-3 text-right font-semibold">{formatPrice(p.earnings)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* RIGHT: categories + order stats */}
      <div className="space-y-5">
        <Card>
          <CardHeaderRow title="Top categorías" />
          <div className="px-5 pb-5">
            <div className="relative mx-auto h-44 w-full">
              <ResponsiveContainer>
                <RadialBarChart
                  innerRadius="65%"
                  outerRadius="100%"
                  data={categoryBreakdown.entries.length > 0 ? categoryBreakdown.entries : [{ name: "—", value: 1, color: "hsl(var(--muted))" }]}
                  startAngle={180}
                  endAngle={0}
                >
                  <RadialBar dataKey="value" cornerRadius={8} background={{ fill: "hsl(var(--muted))" }}>
                    {(categoryBreakdown.entries.length > 0 ? categoryBreakdown.entries : [{ color: "hsl(var(--muted))" }]).map(
                      (e: any, i) => <Cell key={i} fill={e.color} />,
                    )}
                  </RadialBar>
                </RadialBarChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Total ventas</p>
                <p className="font-display text-xl">{formatPrice(categoryBreakdown.total)}</p>
              </div>
            </div>
            <ul className="mt-3 space-y-2">
              {categoryBreakdown.entries.length === 0 && (
                <li className="text-center text-xs text-muted-foreground">Sin datos aún</li>
              )}
              {categoryBreakdown.entries.map((e) => (
                <li key={e.name} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: e.color }} />
                    {e.name}
                  </span>
                  <span className="font-medium tabular-nums">{e.pct.toFixed(2)}%</span>
                </li>
              ))}
            </ul>
            <button className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border py-2 text-sm font-medium hover:bg-muted">
              Ver detalle <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </Card>

        <Card>
          <CardHeaderRow title="Estado de pedidos" />
          <div className="px-5 pb-5">
            <div className="relative mx-auto h-48 w-full">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={orderStats.data} dataKey="value" innerRadius={55} outerRadius={80} paddingAngle={3}>
                    {orderStats.data.map((d, i) => <Cell key={i} fill={d.color} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Entregados</p>
                <p className="font-display text-2xl">{orderStats.deliveredPct}%</p>
              </div>
            </div>
            <ul className="mt-3 space-y-1.5 text-xs">
              {orderStats.data.map((d) => (
                <li key={d.name} className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ background: d.color }} />
                  <span className="text-muted-foreground">{d.name} ({d.value})</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>
    </div>
  );
};

const Card = ({ children }: { children: React.ReactNode }) => (
  <section className="rounded-2xl border bg-card shadow-sm">{children}</section>
);

const CardHeaderRow = ({ title }: { title: string }) => (
  <div className="flex items-center justify-between px-5 py-4">
    <h3 className="font-display text-lg">{title}</h3>
    <button className="rounded-full p-1.5 text-muted-foreground hover:bg-muted">
      <MoreHorizontal className="h-4 w-4" />
    </button>
  </div>
);

const KpiCard = ({
  label, value, delta, deltaPositive, tint, spark, sparkColor,
}: {
  label: string; value: string; delta: string; deltaPositive: boolean;
  tint: string; spark: number[]; sparkColor: string;
}) => {
  const data = spark.map((v, i) => ({ x: i, y: v }));
  const id = `g-${label.replace(/\s/g, "")}`;
  return (
    <div className={`relative overflow-hidden rounded-2xl border p-5 ${tint}`}>
      <p className="font-display text-3xl tracking-tight">{value}</p>
      <p className="mt-1 text-sm text-foreground/70">{label}</p>
      <div className="mt-3 flex items-end justify-between">
        <div>
          <span className={`text-sm font-semibold ${deltaPositive ? "text-success" : "text-destructive"}`}>{delta}</span>
          <p className="text-[11px] text-foreground/60">Este mes</p>
        </div>
        <div className="h-10 w-24">
          <ResponsiveContainer>
            <AreaChart data={data} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={sparkColor} stopOpacity={0.4} />
                  <stop offset="100%" stopColor={sparkColor} stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area type="monotone" dataKey="y" stroke={sparkColor} strokeWidth={2} fill={`url(#${id})`} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
