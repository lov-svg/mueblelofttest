# Optimización SEO para Vercel

## Aclaración importante (lee primero)

Tu proyecto es **Vite + React (SPA)**, no Next.js. Esto significa:

- **Partial Prerendering (PPR)** del primer link que compartiste **NO aplica**: es exclusivo de Next.js App Router.
- **Serverless Pre-Rendering (SPR)** del segundo y tercer link tampoco aplica directamente: es una característica de framework (Next.js / SvelteKit / etc.) que Vercel detecta automáticamente.
- Migrar a Next.js sería rehacer el proyecto completo. **No lo recomiendo.**

La buena noticia: **podemos lograr el mismo resultado SEO** (HTML pre-renderizado servido desde el CDN de Vercel) con un SPA Vite usando **prerendering en build time**. Google verá HTML completo con títulos, descripciones, productos y precios — exactamente lo que necesitas para posicionar.

## Objetivo

Que cuando Google (o cualquier crawler / preview de WhatsApp / Facebook) visite cualquier URL de tu tienda, reciba **HTML ya renderizado** con el contenido real, no un `<div id="root"></div>` vacío.

## Plan de implementación

### 1. Añadir prerendering en build con `vite-plugin-prerender-spa` (o `react-snap`)

Durante `vite build` lanzamos un navegador headless que visita cada ruta y guarda el HTML resultante como archivo estático. Vercel los servirá desde su CDN igual que cualquier sitio estático — equivalente al "pre-rendered" de SPR.

Rutas a prerenderizar:
- `/` (home)
- `/productos`
- `/salas`, `/reposets` y cualquier `/categoria/:slug` listado en la DB
- `/producto/:slug` para cada producto activo (consulta a Supabase en build time)
- `/contacto`

Rutas excluidas: `/auth`, `/admin/*`, `/checkout`, `/gracias/*`, `/pago/*`.

### 2. SEO dinámico por página

Revisar/añadir `<SEO />` con `title`, `description` y `ogImage` específicos en:
- `ProductPage` → nombre, descripción corta, primera imagen del producto, precio en JSON-LD `Product`
- `CatalogPage` / categorías → ya tiene parcialmente, pulir
- `Index` → ya está
- `Contact` → añadir si falta

Añadir **JSON-LD structured data**:
- `Organization` + `LocalBusiness` (con la dirección de Guadalajara y el WhatsApp) en el layout
- `Product` con `offers`, `price`, `availability` en cada `ProductPage`
- `BreadcrumbList` en catálogo y producto

### 3. Sitemap y robots

- Generar `public/sitemap.xml` dinámicamente en build (script Node que consulta Supabase y lista todas las URLs prerenderizadas con `lastmod`).
- Actualizar `public/robots.txt` añadiendo `Sitemap: https://tudominio.com/sitemap.xml`.

### 4. Meta tags base en `index.html`

- Añadir `<link rel="canonical">` dinámico (el componente `SEO` ya lo hace, pero asegurar fallback).
- Meta `og:locale="es_MX"`.
- Favicon y `apple-touch-icon` correctos.

### 5. Configuración de Vercel

- `vercel.json` actual ya hace SPA rewrite. Lo ajustaremos para que **no reescriba** las rutas que tengan HTML prerenderizado (Vercel servirá el `.html` antes que caer al rewrite).
- Confirmar que el comando de build queda en `vite build` (que internamente correrá el prerender).

## Detalles técnicos

```text
vite build
   │
   ├─► Vite genera dist/ (assets + index.html base SPA)
   │
   ├─► Script post-build:
   │     1. Lee lista de rutas (estáticas + Supabase: productos, categorías)
   │     2. Sirve dist/ con un server local
   │     3. Puppeteer visita cada ruta, espera a React + datos
   │     4. Guarda HTML renderizado en dist/<ruta>/index.html
   │     5. Genera dist/sitemap.xml
   │
   └─► Vercel sube dist/ al CDN
         /producto/sofa-firenzi/index.html  ← HTML real, indexable
```

**Dependencias nuevas (dev):** `puppeteer` (o `playwright`), un mini server estático (`sirv`), `fast-glob`.

**Variables necesarias en build:** `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` (ya existen en `.env`, Vercel las leerá del panel de Environment Variables).

**Tiempo de build:** crece con el número de productos (~0.5–1s por ruta). Para catálogos grandes se puede paralelizar.

**Datos dinámicos post-build:** los precios/stock se prerenderizan al momento del build. Cuando un usuario visita la página, React hidrata y vuelve a consultar Supabase, mostrando datos frescos. El crawler ya vio el HTML con el precio del último build (suficiente para SEO).

**Revalidación:** cada `git push` (= nuevo deploy en Vercel) regenera todo el HTML. Para refrescar tras cambios de catálogo sin push, después podemos añadir un Deploy Hook que se dispare desde el panel admin.

## Lo que NO hace falta hacer

- ❌ Migrar a Next.js
- ❌ Configurar ISR / SPR de Vercel manualmente (no aplica a Vite SPA)
- ❌ Tocar `src/integrations/supabase/client.ts` ni `types.ts`

## Entregables

1. `scripts/prerender.mjs` y `scripts/generate-sitemap.mjs`
2. `package.json` con `"build": "vite build && node scripts/prerender.mjs"`
3. `<SEO>` mejorado + JSON-LD en componentes clave
4. `public/robots.txt` con sitemap
5. `vercel.json` ajustado
6. Pequeño `README` explicando cómo funciona el prerender

¿Apruebas y avanzamos? Si tienes muchos productos (>200), avísame para considerar paralelización o limitar el prerender a categorías + top productos.
