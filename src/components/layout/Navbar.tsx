import { Link, NavLink, useLocation } from "react-router-dom";
import { Menu, X, Instagram, Facebook } from "lucide-react";

const WhatsAppIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
  </svg>
);
import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

type NavLinkItem = { to: string; label: string };

const CONTACT_LINK: NavLinkItem = { to: "/contacto", label: "Contacto" };

export const Navbar = () => {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [categoryLinks, setCategoryLinks] = useState<NavLinkItem[]>([]);
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("categories")
        .select("slug, name, display_order, visible_in_nav")
        .eq("visible_in_nav", true)
        .order("display_order", { ascending: true })
        .order("name", { ascending: true });
      if (cancelled || !data) return;
      setCategoryLinks(
        data.map((c) => ({ to: `/categoria/${c.slug}`, label: c.name })),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const links: NavLinkItem[] = [...categoryLinks, CONTACT_LINK];

  const isHome = location.pathname === "/";
  const overlay = isHome && !scrolled;

  return (
    <header
      className={cn(
        "fixed top-0 left-0 right-0 z-40 w-full border-b transition-all duration-300",
        overlay
          ? "border-transparent bg-transparent"
          : "border-border bg-background/85 backdrop-blur-md shadow-sm"
      )}
    >
      <div className="container-page flex h-16 items-center justify-between gap-6 md:h-20">
        <Logo
          className="h-9 md:h-11"
          variant={overlay ? "white" : "default"}
        />

        <nav className="hidden items-center gap-8 md:flex">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end
              className={({ isActive }) =>
                cn(
                  "text-sm font-medium uppercase tracking-wide transition-colors",
                  overlay
                    ? isActive
                      ? "text-white"
                      : "text-white/85 hover:text-white"
                    : isActive
                    ? "text-primary"
                    : "text-foreground/75 hover:text-primary"
                )
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-1">
          <a
            href="https://www.instagram.com/muebleloft"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Instagram"
            className={cn(
              "hidden md:inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors",
              overlay
                ? "text-white hover:bg-white/10"
                : "text-foreground/75 hover:bg-accent hover:text-primary"
            )}
          >
            <Instagram className="h-4 w-4" />
          </a>
          <a
            href="https://www.facebook.com/Mobanetmuebles/?locale=es_LA"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Facebook"
            className={cn(
              "hidden md:inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors",
              overlay
                ? "text-white hover:bg-white/10"
                : "text-foreground/75 hover:bg-accent hover:text-primary"
            )}
          >
            <Facebook className="h-4 w-4" />
          </a>
          <a
            href="https://api.whatsapp.com/send?phone=523316233838"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="WhatsApp"
            className="hidden md:inline-flex h-9 items-center gap-2 rounded-full bg-[#25D366] px-3 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#1DA851]"
          >
            <WhatsAppIcon className="h-4 w-4" />
            WhatsApp
          </a>
          <button
            aria-label="Abrir menú"
            className={cn("rounded-md p-2 md:hidden", overlay && "text-white")}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t bg-background md:hidden">
          <div className="container-page flex flex-col py-4">
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end
                className={({ isActive }) =>
                  cn(
                    "py-3 text-base font-medium uppercase tracking-wide",
                    isActive ? "text-primary" : "text-foreground/80"
                  )
                }
              >
                {l.label}
              </NavLink>
            ))}
            <Link to="/admin" className="py-3 text-base text-foreground/80">
              Admin
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};
