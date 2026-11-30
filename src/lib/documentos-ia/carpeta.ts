"use client";
// Guardar en una carpeta del PC desde el navegador (Chrome y Edge: File System Access API).
// La carpeta se elige una vez y se recuerda en IndexedDB; el navegador pide permiso al volver a usarla.

type Dir = FileSystemDirectoryHandle & {
  queryPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
};
declare global {
  interface Window { showDirectoryPicker?: (o?: { id?: string; mode?: "readwrite"; startIn?: string }) => Promise<FileSystemDirectoryHandle> }
}

export const soportado = () => typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";

const BD = "indunexia-documentos";
function bd(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("ajustes");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}
async function leerBD<T>(k: string): Promise<T | undefined> {
  const d = await bd();
  return new Promise((ok) => {
    const r = d.transaction("ajustes").objectStore("ajustes").get(k);
    r.onsuccess = () => ok(r.result as T);
    r.onerror = () => ok(undefined);
  });
}
async function escribirBD(k: string, v: unknown) {
  const d = await bd();
  await new Promise<void>((ok) => {
    const t = d.transaction("ajustes", "readwrite");
    t.objectStore("ajustes").put(v, k);
    t.oncomplete = () => ok();
    t.onerror = () => ok();
  });
}

export async function carpetaGuardada(): Promise<Dir | null> {
  try {
    return ((await leerBD<Dir>("carpeta")) as Dir) || null;
  } catch {
    return null;
  }
}

export async function elegirCarpeta(): Promise<Dir> {
  const h = (await window.showDirectoryPicker!({ id: "indunexia-documentos", mode: "readwrite", startIn: "documents" })) as Dir;
  await escribirBD("carpeta", h);
  return h;
}

/** Pide permiso de escritura si hace falta (tiene que llamarse desde un clic). */
export async function permiso(h: Dir) {
  if (!h.queryPermission) return true;
  if ((await h.queryPermission({ mode: "readwrite" })) === "granted") return true;
  return (await h.requestPermission?.({ mode: "readwrite" })) === "granted";
}

/** Escribe el archivo en carpeta/sub/sub/nombre. Si ya existe uno con ese nombre, añade (2), (3)… y devuelve la ruta final. */
export async function guardarEn(raiz: Dir, carpetas: string[], nombre: string, datos: Blob): Promise<string> {
  let d: FileSystemDirectoryHandle = raiz;
  for (const c of carpetas) d = await d.getDirectoryHandle(c, { create: true });
  const punto = nombre.lastIndexOf(".");
  const base = punto > 0 ? nombre.slice(0, punto) : nombre;
  const ext = punto > 0 ? nombre.slice(punto) : "";
  let final = nombre;
  for (let i = 2; i < 100; i++) {
    try {
      await d.getFileHandle(final);
      final = `${base} (${i})${ext}`;
    } catch {
      break;
    }
  }
  const f = await d.getFileHandle(final, { create: true });
  const w = await f.createWritable();
  await w.write(datos);
  await w.close();
  return [raiz.name, ...carpetas, final].join("/");
}

// ── ZIP sin compresión (para Firefox y Safari, que no dejan escribir en carpetas) ──
const TABLA = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

export async function zip(entradas: { ruta: string; datos: Blob }[]): Promise<Blob> {
  const enc = new TextEncoder();
  const partes: BlobPart[] = [];
  const central: BlobPart[] = [];
  let off = 0;
  for (const e of entradas) {
    const nombre = enc.encode(e.ruta);
    const datos = new Uint8Array(await e.datos.arrayBuffer());
    const crc = crc32(datos);
    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true); loc.setUint16(8, 0, true);
    loc.setUint32(14, crc, true); loc.setUint32(18, datos.length, true); loc.setUint32(22, datos.length, true); loc.setUint16(26, nombre.length, true);
    partes.push(loc.buffer, nombre as Uint8Array<ArrayBuffer>, datos);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
    cen.setUint32(16, crc, true); cen.setUint32(20, datos.length, true); cen.setUint32(24, datos.length, true); cen.setUint16(28, nombre.length, true); cen.setUint32(42, off, true);
    central.push(cen.buffer, nombre as Uint8Array<ArrayBuffer>);
    off += 30 + nombre.length + datos.length;
  }
  const tam = central.reduce<number>((a, b) => a + (b as ArrayBuffer | Uint8Array).byteLength, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, entradas.length, true); fin.setUint16(10, entradas.length, true); fin.setUint32(12, tam, true); fin.setUint32(16, off, true);
  return new Blob([...partes, ...central, fin.buffer], { type: "application/zip" });
}
