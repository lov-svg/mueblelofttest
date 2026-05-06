import { Link } from "react-router-dom";
import { Logo } from "./Logo";
import { Instagram, Facebook, Mail, Phone } from "lucide-react";

export const Footer = () => (
  <footer className="mt-20 border-t bg-secondary/40">
    <div className="container-page py-14">
      <div className="grid gap-10 md:grid-cols-4">
        <div className="space-y-4">
          <Logo className="h-12" />
          <p className="max-w-xs text-sm text-muted-foreground">
            Salas y reposets de autor para transformar tu hogar. Diseño, calidad y servicio.
          </p>
        </div>

        <div>
          <h4 className="font-display text-lg">Tienda</h4>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            <li>
              <Link className="hover:text-primary" to="/productos">
                Todos los productos
              </Link>
            </li>
            <li>
              <Link className="hover:text-primary" to="/salas">
                Salas
              </Link>
            </li>
            <li>
              <Link className="hover:text-primary" to="/reposets">
                Reposets
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="font-display text-lg">Ayuda</h4>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            <li>
              <Link className="hover:text-primary" to="/contacto">
                Contacto
              </Link>
            </li>
            <li>
              <a
                className="hover:text-primary"
                href="https://wa.me/523316233838"
                target="_blank"
                rel="noopener noreferrer"
              >
                WhatsApp
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="font-display text-lg">Contacto</h4>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            <li className="flex items-center gap-2">
              <Mail className="h-4 w-4" /> hola@muebleloft.com
            </li>
            <li className="flex items-center gap-2">
              <Phone className="h-4 w-4" /> +52 33 1623 3838
            </li>
            <li className="mt-3 flex gap-3">
              <a
                aria-label="Instagram"
                href="https://www.instagram.com/muebleloft"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border p-2 hover:border-primary hover:text-primary"
              >
                <Instagram className="h-4 w-4" />
              </a>
              <a
                aria-label="Facebook"
                href="https://www.facebook.com/Mobanetmuebles/?locale=es_LA"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border p-2 hover:border-primary hover:text-primary"
              >
                <Facebook className="h-4 w-4" />
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t pt-6 text-xs text-muted-foreground md:flex-row">
        <p>© {new Date().getFullYear()} Mueble Loft. Todos los derechos reservados.</p>
        <p>Pago seguro · Envío a todo México</p>
      </div>
    </div>
  </footer>
);
