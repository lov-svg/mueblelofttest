import logo from "@/assets/logo-mueble-loft.png";
import logoWhite from "@/assets/logo-mueble-loft-white.png";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export const Logo = ({
  className = "h-10",
  variant = "default",
}: {
  className?: string;
  variant?: "default" | "white";
}) => (
  <Link
    to="/"
    className="relative inline-flex items-center gap-2"
    aria-label="Mueble Loft inicio"
  >
    <img
      src={logo}
      alt="Mueble Loft"
      className={cn(className, "block transition-opacity duration-300", variant === "white" ? "opacity-0" : "opacity-100")}
    />
    <img
      src={logoWhite}
      alt=""
      aria-hidden="true"
      className={cn(className, "absolute inset-0 transition-opacity duration-300", variant === "white" ? "opacity-100" : "opacity-0")}
    />
  </Link>
);
