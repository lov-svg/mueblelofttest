import { useEffect, useState } from "react";
import { GripVertical, Plus, Trash2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export type ProductFaq = {
  id?: string;
  question: string;
  answer: string;
  display_order: number;
  _new?: boolean;
};

type Props = {
  productId: string | null;
};

/**
 * Editor de Preguntas Frecuentes por producto.
 * Carga, edita y guarda en la tabla `product_faqs`. Las FAQs se renderizan
 * en la página pública del producto y se incluyen como JSON-LD `FAQPage`
 * para mejorar el SEO (rich results en Google).
 */
export const ProductFaqsPanel = ({ productId }: Props) => {
  const [faqs, setFaqs] = useState<ProductFaq[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!productId) {
      setFaqs([]);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data } = await supabase
        .from("product_faqs")
        .select("id, question, answer, display_order")
        .eq("product_id", productId)
        .order("display_order", { ascending: true });
      if (!cancelled) {
        setFaqs((data ?? []) as ProductFaq[]);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const addFaq = () => {
    setFaqs((prev) => [
      ...prev,
      { question: "", answer: "", display_order: prev.length, _new: true },
    ]);
  };

  const updateFaq = (idx: number, patch: Partial<ProductFaq>) => {
    setFaqs((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  };

  const removeFaq = (idx: number) => {
    setFaqs((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((f, i) => ({ ...f, display_order: i })),
    );
  };

  const move = (idx: number, dir: -1 | 1) => {
    setFaqs((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next.map((f, i) => ({ ...f, display_order: i }));
    });
  };

  const save = async () => {
    if (!productId) {
      toast.error("Guarda primero el producto para añadir preguntas frecuentes.");
      return;
    }
    // Validate
    const cleaned = faqs
      .map((f) => ({
        ...f,
        question: f.question.trim(),
        answer: f.answer.trim(),
      }))
      .filter((f) => f.question.length > 0 && f.answer.length > 0);

    setSaving(true);
    // Wipe-and-replace strategy: simple and consistent with other panels here.
    const { error: delErr } = await supabase
      .from("product_faqs")
      .delete()
      .eq("product_id", productId);
    if (delErr) {
      toast.error(`No se pudieron guardar: ${delErr.message}`);
      setSaving(false);
      return;
    }
    if (cleaned.length > 0) {
      const rows = cleaned.map((f, i) => ({
        product_id: productId,
        question: f.question.slice(0, 300),
        answer: f.answer.slice(0, 2000),
        display_order: i,
      }));
      const { error: insErr } = await supabase.from("product_faqs").insert(rows);
      if (insErr) {
        toast.error(`No se pudieron guardar: ${insErr.message}`);
        setSaving(false);
        return;
      }
    }
    setSaving(false);
    toast.success("Preguntas frecuentes guardadas");

    // Reload to get fresh ids
    const { data } = await supabase
      .from("product_faqs")
      .select("id, question, answer, display_order")
      .eq("product_id", productId)
      .order("display_order", { ascending: true });
    setFaqs((data ?? []) as ProductFaq[]);
  };

  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="text-[13.5px] font-semibold">Preguntas frecuentes</h3>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            Aparecen en la página del producto y como datos estructurados (FAQ) para Google.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={save}
          disabled={saving || loading || !productId}
        >
          {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
          Guardar FAQs
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-6">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="space-y-3">
          {faqs.length === 0 && (
            <p className="rounded-md border border-dashed bg-muted/30 px-3 py-4 text-center text-[12.5px] text-muted-foreground">
              Aún no hay preguntas. Añade la primera para mejorar el SEO.
            </p>
          )}

          {faqs.map((f, i) => (
            <div key={f.id ?? `new-${i}`} className="rounded-lg border bg-background p-3">
              <div className="mb-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                  aria-label="Subir"
                  title="Subir"
                >
                  <GripVertical className="h-3.5 w-3.5" />
                </button>
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Pregunta {i + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeFaq(i)}
                  className="ml-auto rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  aria-label="Eliminar"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <Input
                value={f.question}
                onChange={(e) => updateFaq(i, { question: e.target.value })}
                placeholder="¿El sofá viene armado?"
                maxLength={300}
                className="h-9"
              />
              <Textarea
                value={f.answer}
                onChange={(e) => updateFaq(i, { answer: e.target.value })}
                placeholder="Respuesta clara y útil (también para Google)."
                rows={3}
                maxLength={2000}
                className="mt-2"
              />
              <div className="mt-1 text-right text-[10.5px] text-muted-foreground">
                {f.answer.length}/2000
              </div>
            </div>
          ))}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addFaq}
            disabled={!productId}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Añadir pregunta
          </Button>
          {!productId && (
            <p className="text-[11.5px] text-muted-foreground">
              Guarda el producto antes de añadir preguntas frecuentes.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
