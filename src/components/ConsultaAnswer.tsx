import type { ComponentType } from "react";
import {
  MapPin,
  UtensilsCrossed,
  BedDouble,
  Landmark,
  Trees,
  Waves,
  Coffee,
  TrainFront,
  ShoppingBag,
  Church,
  Wine,
  Camera,
  Bus,
} from "lucide-react";

const URL_RE = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s)<>\]]+)/g;

type IconType = ComponentType<{ className?: string }>;

const RULES: Array<[RegExp, IconType]> = [
  [/restauran|marisquer|asador|taberna|tapas|comida|pizzer|hamburgues|kebab/i, UtensilsCrossed],
  [/hotel|hostal|alojamiento|apartament|albergue|pensi[oó]n/i, BedDouble],
  [/museo|monument|palacio|castillo|torre|teatro|biblioteca/i, Landmark],
  [/parque|jard[ií]n|bosque|monta[ñn]a/i, Trees],
  [/playa|puerto|r[ií]o|lago|mar\b/i, Waves],
  [/caf[eé]|cafeter[ií]a|desayun|panader/i, Coffee],
  [/bar\b|coctel|pub|discotec|vino|bodega/i, Wine],
  [/metro|estaci[oó]n|tren|tranv[ií]a|cercan[ií]as/i, TrainFront],
  [/autob[uú]s|bus\b|parada|billete|abono|tarjeta de transporte/i, Bus],
  [/mercado|tienda|centro comercial|compras/i, ShoppingBag],
  [/iglesia|catedral|bas[ií]lica|ermita|monasterio|templo/i, Church],
  [/mirador|vista|foto/i, Camera],
];

function iconFor(label: string, context: string): IconType {
  for (const [re, Icon] of RULES) if (re.test(label)) return Icon;
  for (const [re, Icon] of RULES) if (re.test(context)) return Icon;
  return MapPin;
}

function LinkIcon({ label, url, context }: { label: string; url: string; context: string }) {
  const Icon = iconFor(label, context);
  return (
    <button
      type="button"
      title={`Abrir ${label} en Google Maps`}
      aria-label={`Abrir ${label} en Google Maps`}
      onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
      className="mx-1 inline-flex size-6 -translate-y-px items-center justify-center rounded-md border border-primary/30 bg-primary/10 align-middle text-primary transition hover:bg-primary/20"
    >
      <Icon className="size-3.5" />
    </button>
  );
}

/**
 * Muestra la respuesta de la IA sustituyendo los enlaces (Google Maps y demás)
 * por un icono según el tipo de lugar, que abre el enlace en otra ventana.
 */
export function ConsultaAnswer({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1 text-sm leading-relaxed">
      {lines.map((line, li) => {
        const nodes: React.ReactNode[] = [];
        let last = 0;
        let m: RegExpExecArray | null;
        URL_RE.lastIndex = 0;
        while ((m = URL_RE.exec(line))) {
          const before = line.slice(last, m.index);
          if (before) nodes.push(before);
          const label = m[1] ?? "";
          const url = m[2] ?? m[3]!;
          nodes.push(
            <LinkIcon key={`${li}-${m.index}`} label={label || line} url={url} context={line} />,
          );
          last = m.index + m[0].length;
        }
        const rest = line.slice(last);
        if (rest) nodes.push(rest);
        if (nodes.length === 0) return <div key={li} className="h-3" />;
        return (
          <p key={li} className="whitespace-pre-wrap">
            {nodes}
          </p>
        );
      })}
    </div>
  );
}
