// Maps product image paths stored in DB to imported assets
import salaOlivia from "@/assets/product-sala-olivia.jpg";
import salaBruno from "@/assets/product-sala-bruno.jpg";
import salaMilano from "@/assets/product-sala-milano.jpg";
import reposetAurora from "@/assets/product-reposet-aurora.jpg";
import reposetNordic from "@/assets/product-reposet-nordic.jpg";
import reposetZen from "@/assets/product-reposet-zen.jpg";
const categorySalas = "https://img.assets-d.muebleloft.com/assets/salas.jpg";
const categoryReposets = "https://img.assets-d.muebleloft.com/assets/reposets.jpg";

const imageMap: Record<string, string> = {
  "/src/assets/product-sala-olivia.jpg": salaOlivia,
  "/src/assets/product-sala-bruno.jpg": salaBruno,
  "/src/assets/product-sala-milano.jpg": salaMilano,
  "/src/assets/product-reposet-aurora.jpg": reposetAurora,
  "/src/assets/product-reposet-nordic.jpg": reposetNordic,
  "/src/assets/product-reposet-zen.jpg": reposetZen,
};

export const resolveProductImage = (path: string | null | undefined): string => {
  if (!path) return "/placeholder.svg";
  if (path.startsWith("http") || path.startsWith("blob:")) return path;
  return imageMap[path] ?? path;
};

/**
 * Reemplaza (o inyecta) el parámetro `width=` dentro del segmento
 * `/cdn-cgi/image/<opciones>/...` de una URL servida por Cloudflare Images.
 *
 * - Si la URL ya tiene `/cdn-cgi/image/.../`, se reemplaza el `width=NN`
 *   (o se agrega si no existía).
 * - Si la URL no es del CDN, se devuelve tal cual.
 */
// Hosts que sirven a través de Cloudflare Images (admiten /cdn-cgi/image/.../)
const CDN_HOSTS = [/(^|\.)assets-d\.muebleloft\.com$/i];

const DEFAULT_OPTS = ["format=auto", "quality=85", "fit=scale-down", "onerror=redirect"];

export const withImageWidth = (
  url: string | null | undefined,
  width: number
): string => {
  if (!url) return "/placeholder.svg";
  const w = Math.max(1, Math.round(width));

  // Caso 1: la URL ya tiene /cdn-cgi/image/.../ → reemplazar/insertar width
  const re = /\/cdn-cgi\/image\/([^/]+)\//;
  const m = url.match(re);
  if (m) {
    const opts = m[1].split(",");
    let found = false;
    const next = opts.map((o) => {
      if (/^width=/i.test(o)) {
        found = true;
        return `width=${w}`;
      }
      return o;
    });
    if (!found) next.unshift(`width=${w}`);
    return url.replace(re, `/cdn-cgi/image/${next.join(",")}/`);
  }

  // Caso 2: URL "base" del CDN sin transformación → inyectarla
  try {
    const u = new URL(url);
    if (CDN_HOSTS.some((rx) => rx.test(u.hostname))) {
      const opts = [`width=${w}`, ...DEFAULT_OPTS].join(",");
      // Insertar /cdn-cgi/image/<opts> antes del path original
      return `${u.origin}/cdn-cgi/image/${opts}${u.pathname}${u.search}`;
    }
  } catch { /* ignore */ }

  return url;
};

export const resolveProductImageAtWidth = (
  path: string | null | undefined,
  width: number
): string => withImageWidth(resolveProductImage(path), width);

export const categoryImages: Record<string, string> = {
  salas: categorySalas,
  reposets: categoryReposets,
};
