import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Helmet } from "react-helmet-async";
import { Button } from "@/components/ui/button";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404: ruta inexistente:", location.pathname);
  }, [location.pathname]);

  return (
    <>
      <Helmet>
        <title>Página no encontrada · Mueble Loft</title>
        <meta name="robots" content="noindex, follow" />
        <meta
          name="description"
          content="La página que buscas no existe. Vuelve al inicio o explora nuestro catálogo de salas y reposets."
        />
      </Helmet>
      <main className="flex min-h-screen items-center justify-center bg-muted px-4">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Error 404
          </p>
          <h1 className="mt-3 font-display text-5xl md:text-6xl">
            Página no encontrada
          </h1>
          <p className="mx-auto mt-4 max-w-md text-muted-foreground">
            La dirección que intentas abrir no existe o fue movida. Vuelve al inicio o
            explora nuestro catálogo.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button asChild size="lg" className="rounded-full">
              <Link to="/">Volver al inicio</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-full">
              <Link to="/productos">Ver catálogo</Link>
            </Button>
          </div>
        </div>
      </main>
    </>
  );
};

export default NotFound;
