import { useEffect, useState } from "react";
import { HexColorPicker } from "react-colorful";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const BRIGHT_PRESETS = [
  "#FF3B30", "#FF9500", "#FFEE32", "#7AE85B",
  "#5AC8FA", "#1B1BFF", "#E84BFF",
];
const GREY_PRESETS = [
  "#000000", "#3A3A3A", "#7A7A7A", "#B8B8B8",
  "#D6D6D6", "#EEEEEE", "#FFFFFF",
];

const sanitize = (s: string) => {
  let v = s.trim();
  if (!v.startsWith("#")) v = `#${v}`;
  return v.toUpperCase();
};
const isValidHex = (s: string) => /^#([0-9A-F]{3}|[0-9A-F]{6})$/i.test(s);

interface Props {
  value: string;
  onChange: (hex: string) => void;
  className?: string;
  swatchClassName?: string;
  align?: "start" | "center" | "end";
}

export const HexColorField = ({ value, onChange, className, swatchClassName, align = "start" }: Props) => {
  const [open, setOpen] = useState(false);
  // Local draft — only commit upstream on close / preset click / Enter / blur
  const [draft, setDraft] = useState(value);
  const [text, setText] = useState(value);

  useEffect(() => {
    if (!open) {
      setDraft(value);
      setText(value);
    }
  }, [value, open]);

  const commit = (hex: string) => {
    const v = sanitize(hex);
    if (!isValidHex(v)) return;
    if (v !== value) onChange(v);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setDraft(value);
          setText(value);
        } else {
          commit(draft);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "h-9 w-9 shrink-0 rounded-md border shadow-sm transition hover:scale-[1.04]",
            swatchClassName,
          )}
          style={{ background: value }}
          aria-label="Elegir color"
        />
      </PopoverTrigger>
      <PopoverContent align={align} className={cn("w-[260px] p-3", className)}>
        <div className="[&_.react-colorful]:!w-full [&_.react-colorful]:!h-44 [&_.react-colorful__saturation]:rounded-md [&_.react-colorful__hue]:!h-3 [&_.react-colorful__hue]:mt-2 [&_.react-colorful__hue]:rounded-full">
          <HexColorPicker
            color={draft}
            onChange={(c) => {
              const up = c.toUpperCase();
              setDraft(up);
              setText(up);
            }}
          />
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-md border px-2 py-1">
          <span className="h-5 w-5 rounded border" style={{ background: draft }} />
          <Input
            value={text}
            onChange={(e) => {
              const v = sanitize(e.target.value);
              setText(v);
              if (isValidHex(v)) setDraft(v);
            }}
            onBlur={() => commit(draft)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit(draft);
                setOpen(false);
              }
            }}
            className="h-7 border-0 px-1 font-mono text-xs shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5">
          {BRIGHT_PRESETS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => { setDraft(c); setText(c); commit(c); setOpen(false); }}
              className="h-7 w-7 rounded-md border shadow-sm transition hover:scale-110"
              style={{ background: c }}
              aria-label={c}
            />
          ))}
        </div>
        <div className="mt-1.5 grid grid-cols-7 gap-1.5">
          {GREY_PRESETS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => { setDraft(c); setText(c); commit(c); setOpen(false); }}
              className="h-7 w-7 rounded-md border shadow-sm transition hover:scale-110"
              style={{ background: c }}
              aria-label={c}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
};
