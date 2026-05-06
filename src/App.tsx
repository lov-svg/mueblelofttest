import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout/Layout";
import Index from "./pages/Index.tsx";
import NotFound from "./pages/NotFound.tsx";
import CatalogPage from "./pages/CatalogPage.tsx";
import Contact from "./pages/Contact.tsx";
import ProductPage from "./pages/ProductPage.tsx";
import Checkout from "./pages/Checkout.tsx";
import ThankYou from "./pages/ThankYou.tsx";
import PaymentResult from "./pages/PaymentResult.tsx";
import Auth from "./pages/Auth.tsx";
import Admin from "./pages/Admin.tsx";
import AdminLayout from "./pages/admin/AdminLayout.tsx";
import ProductEditPage from "./pages/admin/ProductEditPage.tsx";
import VariantEditPage from "./pages/admin/VariantEditPage.tsx";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <HelmetProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<Index />} />
              <Route path="/productos" element={<CatalogPage title="Todos los productos" description="Salas y reposets de diseño." />} />
              <Route path="/categoria/:categorySlug" element={<CatalogPage />} />
              {/* Legacy redirects for the old hardcoded category routes */}
              <Route path="/salas" element={<CatalogPage categorySlug="salas" />} />
              <Route path="/reposets" element={<CatalogPage categorySlug="reposets" />} />
              <Route path="/producto/:slug" element={<ProductPage />} />
              <Route path="/contacto" element={<Contact />} />
              <Route path="/checkout" element={<Checkout />} />
              <Route path="/gracias/:orderId" element={<ThankYou />} />
              <Route path="/pago/exito" element={<PaymentResult variant="exito" />} />
              <Route path="/pago/fallido" element={<PaymentResult variant="fallido" />} />
              <Route path="/pago/pendiente" element={<PaymentResult variant="pendiente" />} />
            </Route>
            <Route path="/auth" element={<Auth />} />
            <Route element={<AdminLayout />}>
              <Route path="/admin" element={<Admin />} />
              <Route path="/admin/products/:id" element={<ProductEditPage />} />
              <Route path="/admin/products/:productId/variants/:variantId" element={<VariantEditPage />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </HelmetProvider>
  </QueryClientProvider>
);

export default App;
