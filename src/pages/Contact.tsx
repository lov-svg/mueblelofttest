import { useState } from "react";
import { z } from "zod";
import { Facebook, Instagram, Loader2, Mail, MapPin, MessageCircle, Phone, Send } from "lucide-react";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

// === Brand contact data — single source of truth for this page ===
const CONTACT = {
  email: "hola@muebleloft.com",
  phoneDisplay: "+52 33 1623 3838",
  phoneTel: "+523316233838",
  whatsappNumber: "523316233838", // international format, no +, used in wa.me
  address: "Maria benites 526, Guadalajara, Jalisco",
  hours: "Lun – Sáb · 10:00 a 19:00",
  instagram: "https://www.instagram.com/muebleloft",
  facebook: "https://www.facebook.com/Mobanetmuebles/?locale=es_LA",
};

const schema = z.object({
  name: z.string().trim().min(2, "Ingresa tu nombre").max(100, "Máximo 100 caracteres"),
  email: z.string().trim().email("Email inválido").max(255),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  subject: z.string().trim().min(2, "Agrega un asunto").max(120),
  message: z.string().trim().min(10, "Cuéntanos un poco más (mín. 10 caracteres)").max(1000, "Máximo 1000 caracteres"),
});

const Contact = () => {
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    subject: "",
    message: "",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }

    setSubmitting(true);
    // Send via WhatsApp (no backend dependency). Pre-fills the message safely.
    const lines = [
      `Hola, soy ${parsed.data.name}.`,
      `Asunto: ${parsed.data.subject}`,
      "",
      parsed.data.message,
      "",
      `Email: ${parsed.data.email}`,
      parsed.data.phone ? `Teléfono: ${parsed.data.phone}` : "",
    ].filter(Boolean);
    const url = `https://wa.me/${CONTACT.whatsappNumber}?text=${encodeURIComponent(lines.join("\n"))}`;
    window.open(url, "_blank", "noopener,noreferrer");

    toast.success("Te redirigimos a WhatsApp con tu mensaje listo para enviar.");
    setForm({ name: "", email: "", phone: "", subject: "", message: "" });
    setSubmitting(false);
  };

  const waDirectUrl = `https://wa.me/${CONTACT.whatsappNumber}?text=${encodeURIComponent(
    "Hola, me gustaría más información sobre sus productos.",
  )}`;

  return (
    <>
      <SEO
        title="Contacto"
        description="Escríbenos por formulario, WhatsApp, email o teléfono. Estamos para ayudarte a encontrar la sala o reposet ideal."
      />

      {/* Hero */}
      <section className="bg-gradient-soft">
        <div className="container-page py-14 md:py-20">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Hablemos</p>
          <h1 className="mt-2 font-display text-4xl md:text-6xl">Contacto</h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            ¿Dudas sobre un producto, medidas, telas o envío? Cuéntanos y te respondemos lo antes posible.
          </p>
        </div>
      </section>

      <section className="container-page grid gap-10 py-12 lg:grid-cols-[1.3fr_1fr] lg:gap-16">
        {/* === Form === */}
        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <h2 className="font-display text-2xl">Envíanos un mensaje</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Completa el formulario y te abriremos WhatsApp con tu mensaje precargado.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="name">Nombre</Label>
              <Input
                id="name"
                required
                value={form.name}
                maxLength={100}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                required
                value={form.email}
                maxLength={255}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="phone">Teléfono (opcional)</Label>
              <Input
                id="phone"
                type="tel"
                value={form.phone}
                maxLength={20}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="subject">Asunto</Label>
              <Input
                id="subject"
                required
                placeholder="Consulta sobre producto"
                value={form.subject}
                maxLength={120}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="message">Mensaje</Label>
            <Textarea
              id="message"
              required
              rows={6}
              placeholder="Cuéntanos en qué podemos ayudarte..."
              value={form.message}
              maxLength={1000}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
            />
            <p className="mt-1 text-right text-xs text-muted-foreground">
              {form.message.length}/1000
            </p>
          </div>

          <Button type="submit" size="lg" className="w-full rounded-full sm:w-auto" disabled={submitting}>
            {submitting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Send className="mr-2 h-4 w-4" />
            )}
            Enviar mensaje
          </Button>
        </form>

        {/* === Sidebar info === */}
        <aside className="space-y-6">
          {/* WhatsApp CTA card */}
          <a
            href={waDirectUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group block rounded-2xl border bg-card p-6 shadow-card-soft transition hover:border-primary hover:shadow-md"
          >
            <div className="flex items-start gap-4">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                <MessageCircle className="h-6 w-6" />
              </div>
              <div className="flex-1">
                <h3 className="font-display text-lg">Chatea por WhatsApp</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  La forma más rápida de respondernos. Atención directa con un asesor.
                </p>
                <span className="mt-3 inline-flex items-center text-sm font-medium text-primary group-hover:underline">
                  Abrir chat →
                </span>
              </div>
            </div>
          </a>

          {/* Contact details */}
          <div className="rounded-2xl border bg-card p-6 shadow-card-soft">
            <h3 className="font-display text-lg">Datos de contacto</h3>
            <ul className="mt-5 space-y-4 text-sm">
              <li className="flex items-start gap-3">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="text-muted-foreground">Email</p>
                  <a href={`mailto:${CONTACT.email}`} className="font-medium hover:text-primary">
                    {CONTACT.email}
                  </a>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="text-muted-foreground">Teléfono</p>
                  <a href={`tel:${CONTACT.phoneTel}`} className="font-medium hover:text-primary">
                    {CONTACT.phoneDisplay}
                  </a>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="text-muted-foreground">Ubicación</p>
                  <p className="font-medium">{CONTACT.address}</p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center text-primary">
                  <span className="block h-2 w-2 rounded-full bg-primary" />
                </span>
                <div>
                  <p className="text-muted-foreground">Horario</p>
                  <p className="font-medium">{CONTACT.hours}</p>
                </div>
              </li>
            </ul>

            <div className="mt-6 flex gap-3 border-t pt-5">
              <a
                aria-label="Instagram"
                href={CONTACT.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border p-2.5 transition hover:border-primary hover:text-primary"
              >
                <Instagram className="h-4 w-4" />
              </a>
              <a
                aria-label="Facebook"
                href={CONTACT.facebook}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border p-2.5 transition hover:border-primary hover:text-primary"
              >
                <Facebook className="h-4 w-4" />
              </a>
            </div>
          </div>
        </aside>
      </section>
    </>
  );
};

export default Contact;
