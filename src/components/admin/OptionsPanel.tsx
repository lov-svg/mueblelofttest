import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { HexColorField } from "./HexColorField";

type DisplayType = "text" | "color" | "image";

type OptionType = {
  id: string;
  name: string;
  slug: string;
  is_color: boolean;
  display_type: DisplayType;
  display_order: number;
};

type OptionValue = {
  id: string;
  option_type_id: string;
  value: string;
  hex: string | null;
  image_url: string | null;
  display_order: number;
};

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const DISPLAY_LABEL: Record<DisplayType, string> = {
  text: "Solo texto",
  color: "Color",
  image: "Imagen",
};

const uploadSwatch = async (file: File): Promise<string | null> => {
  const ext = file.name.split(".").pop() || "png";
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("option-swatches")
    .upload(path, file, { cacheControl: "3600", upsert: false });
  if (error) {
    toast.error(error.message);
    return null;
  }
  const { data } = supabase.storage.from("option-swatches").getPublicUrl(path);
  return data.publicUrl;
};

export const OptionsPanel = () => {
  const [types, setTypes] = useState<OptionType[]>([]);
  const [values, setValues] = useState<OptionValue[]>([]);
  const [loading, setLoading] = useState(true);
  const [newTypeName, setNewTypeName] = useState("");
  const [newTypeDisplay, setNewTypeDisplay] = useState<DisplayType>("text");
  const [newValueByType, setNewValueByType] = useState<
    Record<string, { value: string; hex: string; image_url: string }>
  >({});
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  const load = async () => {
    setLoading(true);
    const [{ data: t }, { data: v }] = await Promise.all([
      supabase.from("option_types").select("*").order("display_order").order("name"),
      supabase.from("option_values").select("*").order("display_order").order("value"),
    ]);
    setTypes((t ?? []) as OptionType[]);
    setValues((v ?? []) as OptionValue[]);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const addType = async () => {
    if (!newTypeName.trim()) return;
    const { error } = await supabase.from("option_types").insert({
      name: newTypeName.trim(),
      slug: slugify(newTypeName),
      is_color: newTypeDisplay === "color",
      display_type: newTypeDisplay,
      display_order: types.length,
    });
    if (error) return toast.error(error.message);
    toast.success("Opción creada");
    setNewTypeName("");
    setNewTypeDisplay("text");
    load();
  };

  const updateTypeDisplay = async (t: OptionType, display: DisplayType) => {
    const { error } = await supabase
      .from("option_types")
      .update({ display_type: display, is_color: display === "color" })
      .eq("id", t.id);
    if (error) return toast.error(error.message);
    toast.success("Tipo actualizado");
    load();
  };

  const removeType = async (t: OptionType) => {
    if (
      !confirm(
        `¿Eliminar "${t.name}"? Se eliminan también sus valores y se desvinculan de los productos.`,
      )
    )
      return;
    const { error } = await supabase.from("option_types").delete().eq("id", t.id);
    if (error) return toast.error(error.message);
    toast.success("Eliminada");
    load();
  };

  const addValue = async (typeId: string) => {
    const draft = newValueByType[typeId];
    if (!draft?.value?.trim()) return;
    const type = types.find((t) => t.id === typeId);
    const display = type?.display_type ?? "text";
    const { error } = await supabase.from("option_values").insert({
      option_type_id: typeId,
      value: draft.value.trim(),
      hex: display === "color" ? draft.hex || "#000000" : null,
      image_url: display === "image" ? draft.image_url || null : null,
      display_order: values.filter((v) => v.option_type_id === typeId).length,
    });
    if (error) return toast.error(error.message);
    setNewValueByType({
      ...newValueByType,
      [typeId]: { value: "", hex: "#000000", image_url: "" },
    });
    load();
  };

  const removeValue = async (v: OptionValue) => {
    const { error } = await supabase.from("option_values").delete().eq("id", v.id);
    if (error) return toast.error(error.message);
    load();
  };

  const updateValueImage = async (v: OptionValue, file: File) => {
    const url = await uploadSwatch(file);
    if (!url) return;
    const { error } = await supabase
      .from("option_values")
      .update({ image_url: url })
      .eq("id", v.id);
    if (error) return toast.error(error.message);
    toast.success("Imagen actualizada");
    load();
  };

  const updateValueHex = async (v: OptionValue, hex: string) => {
    if (v.hex === hex) return;
    const prevHex = v.hex;
    setValues((curr) => curr.map((x) => (x.id === v.id ? { ...x, hex } : x)));
    const { error } = await supabase
      .from("option_values")
      .update({ hex })
      .eq("id", v.id);
    if (error) {
      toast.error(error.message);
      setValues((curr) => curr.map((x) => (x.id === v.id ? { ...x, hex: prevHex } : x)));
    }
  };
  const handleNewImageFile = async (typeId: string, file: File) => {
    const url = await uploadSwatch(file);
    if (!url) return;
    const draft = newValueByType[typeId] ?? { value: "", hex: "#000000", image_url: "" };
    setNewValueByType({
      ...newValueByType,
      [typeId]: { ...draft, image_url: url },
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl">Opciones globales</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Estas opciones (Material, Color, Tela, etc.) se comparten entre todos los productos.
          Elegí cómo se muestran en la página de producto: solo texto, color o imagen.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Crear nueva opción</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <Label className="text-xs">Nombre (ej. Tamaño)</Label>
            <Input
              value={newTypeName}
              onChange={(e) => setNewTypeName(e.target.value)}
              placeholder="Ej. Tamaño"
            />
          </div>
          <div className="min-w-[180px]">
            <Label className="text-xs">Mostrar como</Label>
            <Select
              value={newTypeDisplay}
              onValueChange={(v) => setNewTypeDisplay(v as DisplayType)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="text">Solo texto</SelectItem>
                <SelectItem value="color">Color (swatch)</SelectItem>
                <SelectItem value="image">Imagen (swatch)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={addType}>
            <Plus className="mr-1.5 h-4 w-4" /> Crear
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {types.map((t) => {
          const tValues = values.filter((v) => v.option_type_id === t.id);
          const draft =
            newValueByType[t.id] ?? { value: "", hex: "#000000", image_url: "" };
          const display = t.display_type;
          return (
            <Card key={t.id}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                <div className="flex items-center gap-2">
                  <CardTitle className="text-base">{t.name}</CardTitle>
                  <Badge variant="outline" className="text-[10px]">
                    {DISPLAY_LABEL[display]}
                  </Badge>
                </div>
                <div className="flex items-center gap-1">
                  <Select
                    value={display}
                    onValueChange={(v) => updateTypeDisplay(t, v as DisplayType)}
                  >
                    <SelectTrigger className="h-8 w-[130px] text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="text">Solo texto</SelectItem>
                      <SelectItem value="color">Color</SelectItem>
                      <SelectItem value="image">Imagen</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button size="icon" variant="ghost" onClick={() => removeType(t)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {tValues.length === 0 && (
                    <p className="text-xs text-muted-foreground">Sin valores aún.</p>
                  )}
                  {tValues.map((v) => (
                    <div
                      key={v.id}
                      className="group flex items-center gap-1.5 rounded-full border bg-muted/30 py-1 pl-2 pr-1 text-xs"
                    >
                      {display === "color" && v.hex && (
                        <HexColorField
                          value={v.hex}
                          onChange={(hex) => updateValueHex(v, hex)}
                          swatchClassName="h-4 w-4 rounded-full"
                        />
                      )}
                      {display === "image" && (
                        <label className="relative cursor-pointer">
                          {v.image_url ? (
                            <img
                              src={v.image_url}
                              alt={v.value}
                              className="h-4 w-4 rounded-full border object-cover"
                            />
                          ) : (
                            <span className="grid h-4 w-4 place-items-center rounded-full border bg-background text-muted-foreground">
                              <ImagePlus className="h-2.5 w-2.5" />
                            </span>
                          )}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) updateValueImage(v, f);
                              e.currentTarget.value = "";
                            }}
                          />
                        </label>
                      )}
                      <span>{v.value}</span>
                      <button
                        onClick={() => removeValue(v)}
                        className="rounded-full p-0.5 opacity-50 transition hover:bg-destructive hover:text-destructive-foreground hover:opacity-100"
                        title="Eliminar valor"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="Nuevo valor"
                    value={draft.value}
                    onChange={(e) =>
                      setNewValueByType({
                        ...newValueByType,
                        [t.id]: { ...draft, value: e.target.value },
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addValue(t.id);
                      }
                    }}
                  />
                  {display === "color" && (
                    <HexColorField
                      value={draft.hex || "#000000"}
                      onChange={(hex) =>
                        setNewValueByType({
                          ...newValueByType,
                          [t.id]: { ...draft, hex },
                        })
                      }
                    />
                  )}
                  {display === "image" && (
                    <>
                      <input
                        ref={(el) => (fileInputs.current[t.id] = el)}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleNewImageFile(t.id, f);
                          e.currentTarget.value = "";
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => fileInputs.current[t.id]?.click()}
                        title="Subir imagen para el swatch"
                      >
                        {draft.image_url ? (
                          <img
                            src={draft.image_url}
                            alt=""
                            className="h-5 w-5 rounded object-cover"
                          />
                        ) : (
                          <ImagePlus className="h-4 w-4" />
                        )}
                      </Button>
                    </>
                  )}
                  <Button size="sm" variant="outline" onClick={() => addValue(t.id)}>
                    Añadir
                  </Button>
                </div>
                {display === "image" && (
                  <p className="text-[11px] text-muted-foreground">
                    Tip: subí una textura cuadrada (ej. 200×200px) para mejores resultados.
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
