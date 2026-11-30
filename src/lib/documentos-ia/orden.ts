// Cómo se nombra y en qué carpeta va cada documento (puro: se usa en el navegador y en el servidor, con tests).

export const TIPOS = {
  factura: { nombre: "Factura", carpeta: "Facturas recibidas" },
  ticket: { nombre: "Ticket / factura simplificada", carpeta: "Tickets" },
  abono: { nombre: "Abono / rectificativa", carpeta: "Abonos" },
  albaran: { nombre: "Albarán", carpeta: "Albaranes" },
  presupuesto: { nombre: "Presupuesto de proveedor", carpeta: "Presupuestos de proveedores" },
  pedido: { nombre: "Pedido", carpeta: "Pedidos" },
  otro: { nombre: "Otro documento", carpeta: "Otros documentos" },
} as const;
export type Tipo = keyof typeof TIPOS;

export interface Datos {
  tipo: Tipo;
  proveedor: string;
  cif: string;
  numero: string;
  fecha: string; // AAAA-MM-DD
  vencimiento: string;
  referencia: string; // pedido / obra
  base: number | null;
  iva: number | null;
  retencion: number | null;
  total: number | null;
}

export interface Ajustes {
  carpeta?: string; // plantilla de carpeta
  nombre?: string; // plantilla de nombre de archivo
  borrarAlArchivar?: boolean;
}

export const CARPETA_DEFECTO = "{tipo}/{año}/{trimestre}/{proveedor}";
export const NOMBRE_DEFECTO = "{fecha} {proveedor} {numero}";
export const MARCAS = ["{tipo}", "{año}", "{trimestre}", "{mes}", "{proveedor}", "{fecha}", "{numero}", "{total}", "{referencia}"];

const MESES = ["01 Enero", "02 Febrero", "03 Marzo", "04 Abril", "05 Mayo", "06 Junio", "07 Julio", "08 Agosto", "09 Septiembre", "10 Octubre", "11 Noviembre", "12 Diciembre"];

/** Quita lo que Windows no deja en un nombre de archivo o carpeta. */
export const limpio = (s: string, max = 60) =>
  String(s ?? "")
    .normalize("NFC")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, max)
    .trim() || "Sin nombre";

/** Proveedor corto y uniforme: sin «S.L.», «S.A.», comas finales… para que la misma empresa caiga en la misma carpeta. */
const PEQUENAS = new Set(["de", "del", "la", "las", "los", "y", "e", "el"]);
/** «HIERROS DEL SUR» → «Hierros del Sur» (solo si viene todo en mayúsculas; las siglas cortas se respetan). */
const tipoTitulo = (s: string) =>
  /[a-zñáéíóú]/.test(s) ? s : s.toLowerCase().split(" ").map((w, i) => (w.length <= 3 && /^[a-z]+$/.test(w) && !PEQUENAS.has(w) ? w.toUpperCase() : i > 0 && PEQUENAS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");

export function proveedorCorto(p: string) {
  return limpio(
    tipoTitulo(String(p || "").trim())
      .replace(/,?\s*\b(S\.?\s?L\.?\s?U?\.?|S\.?\s?A\.?\s?U?\.?|S\.?\s?C\.?|S\.?\s?COOP\.?|C\.?\s?B\.?|SLL|SLNE)\s*$/i, "")
      .replace(/[,.\s]+$/, ""),
    50,
  );
}

export function rellenar(plantilla: string, d: Datos, ext = "") {
  const f = /^\d{4}-\d{2}-\d{2}$/.test(d.fecha) ? d.fecha : "";
  const [a, m] = f ? [f.slice(0, 4), +f.slice(5, 7)] : ["Sin fecha", 0];
  const val: Record<string, string> = {
    "{tipo}": TIPOS[d.tipo]?.carpeta || TIPOS.otro.carpeta,
    "{año}": a,
    "{trimestre}": m ? `${Math.ceil(m / 3)}T` : "Sin fecha",
    "{mes}": m ? MESES[m - 1] : "Sin fecha",
    "{proveedor}": proveedorCorto(d.proveedor) || "Sin proveedor",
    "{fecha}": f || "sin-fecha",
    "{numero}": limpio(d.numero || "sin-numero", 40),
    "{total}": d.total != null ? `${d.total.toFixed(2).replace(".", ",")} EUR` : "",
    "{referencia}": limpio(d.referencia || "", 40),
  };
  const r = plantilla.replace(/\{[a-zñ]+\}/g, (k) => val[k] ?? "");
  return { partes: r.split("/").map((x) => limpio(x)).filter(Boolean), ext };
}

export function destino(d: Datos, aj: Ajustes, ext: string) {
  const carpeta = rellenar(aj.carpeta || CARPETA_DEFECTO, d).partes;
  const nombre = limpio(rellenar(aj.nombre || NOMBRE_DEFECTO, d).partes.join(" "), 120) + (ext ? `.${ext}` : "");
  return { carpeta, nombre, ruta: [...carpeta, nombre].join("/") };
}

export const extDe = (tipo: string) => (tipo.includes("pdf") ? "pdf" : tipo.includes("png") ? "png" : tipo.includes("webp") ? "webp" : "jpg");

// ── comprobaciones (las hace el código, no la IA) ──
const r2 = (v: number) => Math.round(v * 100) / 100;

export function avisos(d: Datos): string[] {
  const a: string[] = [];
  if (!d.proveedor) a.push("Falta el proveedor.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) a.push("Falta la fecha.");
  else if (d.fecha > new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)) a.push("La fecha es futura: revísala.");
  if (["factura", "abono"].includes(d.tipo)) {
    if (!d.numero) a.push("Falta el número de factura.");
    if (!d.cif) a.push("Falta el CIF/NIF del proveedor.");
    else if (!cifValido(d.cif)) a.push("El CIF/NIF no parece válido: revísalo.");
    if (d.base != null && d.iva != null && d.total != null && Math.abs(r2(d.base + d.iva - (d.retencion || 0)) - d.total) > 0.05)
      a.push(`Las cuentas no cuadran: base ${d.base} + IVA ${d.iva}${d.retencion ? ` − retención ${d.retencion}` : ""} ≠ total ${d.total}.`);
  }
  if (d.total == null && ["factura", "ticket", "abono"].includes(d.tipo)) a.push("Falta el total.");
  return a;
}

/** NIF/NIE/CIF español (con letra o dígito de control). Los extranjeros intracomunitarios (ES…, PT…) se aceptan por forma. */
export function cifValido(v: string) {
  const s = v.toUpperCase().replace(/[\s.-]/g, "").replace(/^ES/, "");
  if (/^[A-Z]{2}[0-9A-Z]{6,12}$/.test(v.toUpperCase().replace(/[\s.-]/g, ""))) return true; // intracomunitario
  const L = "TRWAGMYFPDXBNJZSQVHLCKE";
  if (/^\d{8}[A-Z]$/.test(s)) return L[+s.slice(0, 8) % 23] === s[8];
  if (/^[XYZ]\d{7}[A-Z]$/.test(s)) return L[+("XYZ".indexOf(s[0]) + s.slice(1, 8)) % 23] === s[8];
  if (/^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(s)) {
    const d = s.slice(1, 8).split("").map(Number);
    let suma = 0;
    d.forEach((n, i) => (suma += i % 2 ? n : ((n * 2) % 10) + Math.floor((n * 2) / 10)));
    const c = (10 - (suma % 10)) % 10;
    return s[8] === String(c) || s[8] === "JABCDEFGHI"[c];
  }
  return false;
}

export const eur = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" } as Intl.NumberFormatOptions);
