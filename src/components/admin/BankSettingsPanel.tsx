import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

type Form = {
  id?: string;
  bank_name: string; account_holder: string; account_number: string;
  clabe: string; reference_instructions: string; active: boolean;
};

const empty: Form = {
  bank_name: "", account_holder: "", account_number: "",
  clabe: "", reference_instructions: "", active: true,
};

export const BankSettingsPanel = () => {
  const [form, setForm] = useState<Form>(empty);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.from("bank_settings").select("*").eq("active", true).limit(1).maybeSingle()
      .then(({ data }) => {
        if (data) {
          setForm({
            id: data.id, bank_name: data.bank_name,
            account_holder: data.account_holder, account_number: data.account_number,
            clabe: data.clabe ?? "", reference_instructions: data.reference_instructions ?? "",
            active: data.active,
          });
        }
        setLoading(false);
      });
  }, []);

  const save = async () => {
    if (!form.bank_name || !form.account_holder) {
      return toast.error("Banco y titular son obligatorios");
    }
    setSaving(true);
    const payload = {
      bank_name: form.bank_name, account_holder: form.account_holder,
      account_number: form.account_number || "",
      clabe: form.clabe || null,
      reference_instructions: form.reference_instructions || null,
      active: form.active,
    };
    const { error } = form.id
      ? await supabase.from("bank_settings").update(payload).eq("id", form.id)
      : await supabase.from("bank_settings").insert(payload);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Datos bancarios guardados");
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin" /></div>;

  return (
    <div className="max-w-2xl">
      <h2 className="font-display text-2xl">Datos bancarios</h2>
      <p className="mt-1 text-sm text-muted-foreground">Estos datos se muestran al cliente en el checkout cuando elige transferencia.</p>

      <div className="mt-6 grid gap-4 rounded-xl border bg-card p-6">
        <div><Label>Banco</Label><Input value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} /></div>
        <div><Label>Titular</Label><Input value={form.account_holder} onChange={(e) => setForm({ ...form, account_holder: e.target.value })} /></div>
        <div><Label>CLABE</Label><Input value={form.clabe} onChange={(e) => setForm({ ...form, clabe: e.target.value })} /></div>
        <div>
          <Label>Instrucciones para el cliente</Label>
          <Textarea rows={3} value={form.reference_instructions} onChange={(e) => setForm({ ...form, reference_instructions: e.target.value })}
            placeholder="Ej: Indica el número de pedido en el concepto de la transferencia." />
        </div>
        <div className="flex items-center gap-2"><Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} /><Label>Mostrar en checkout</Label></div>

        <Button onClick={save} disabled={saving} className="mt-2 w-fit">
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Guardar
        </Button>
      </div>
    </div>
  );
};
