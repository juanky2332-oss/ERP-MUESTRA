import { describe, it } from "node:test";
import { expect } from "./_expect.ts";
import { destino, avisos, cifValido, proveedorCorto, limpio, type Datos } from "./orden.ts";

const D = (c: Partial<Datos> = {}): Datos => ({ tipo: "factura", proveedor: "Suministros Ejemplo, S.L.", cif: "B12345674", numero: "F-2026/0123", fecha: "2026-10-14", vencimiento: "", referencia: "", base: 100, iva: 21, retencion: null, total: 121, ...c });

describe("carpetas y nombres", () => {
  it("tipo / año / trimestre / proveedor sin «S.L.»", () => {
    const r = destino(D(), {}, "pdf");
    expect(r.carpeta).toEqual(["Facturas recibidas", "2026", "4T", "Suministros Ejemplo"]);
    expect(r.nombre).toBe("2026-10-14 Suministros Ejemplo F-2026 0123.pdf");
  });
  it("plantilla propia por meses", () => expect(destino(D(), { carpeta: "{año}/{mes}/{tipo}" }, "jpg").carpeta).toEqual(["2026", "10 Octubre", "Facturas recibidas"]));
  it("sin fecha va a «Sin fecha»", () => expect(destino(D({ fecha: "" }), {}, "pdf").carpeta[1]).toBe("Sin fecha"));
  it("nombres válidos en Windows", () => expect(limpio(`a<b>c:d"e/f${String.fromCharCode(92)}g|h?i*j. `)).toBe("a b c d e f g h i j"));
  it("proveedor corto", () => expect(proveedorCorto("Hierros del Sur S.A.U.")).toBe("Hierros del Sur"));
  it("mayúsculas a nombre normal", () => expect(proveedorCorto("HIERROS DEL EJEMPLO, S.A.")).toBe("Hierros del Ejemplo"));
  it("siglas cortas se respetan", () => expect(proveedorCorto("ABC MONTAJES SL")).toBe("ABC Montajes"));
});

describe("comprobaciones", () => {
  it("todo bien = sin avisos", () => expect(avisos(D())).toEqual([]));
  it("cuentas que no cuadran", () => expect(avisos(D({ total: 125 })).join()).toMatch(/no cuadran/));
  it("retención IRPF cuadra", () => expect(avisos(D({ base: 100, iva: 21, retencion: 15, total: 106 }))).toEqual([]));
  it("albarán sin importes no avisa", () => expect(avisos(D({ tipo: "albaran", base: null, iva: null, total: null, numero: "", cif: "" }))).toEqual([]));
  it("CIF, NIF y NIE", () => {
    expect(cifValido("B12345674")).toBe(true);
    expect(cifValido("12345678Z")).toBe(true);
    expect(cifValido("X1234567L")).toBe(true);
    expect(cifValido("12345678A")).toBe(false);
  });
});

import { zip } from "./carpeta.ts";
describe("zip", () => {
  it("genera un ZIP válido (cabecera y directorio)", async () => {
    const b = await zip([{ ruta: "Facturas recibidas/2026/a.txt", datos: new Blob(["hola"]) }]);
    const u = new Uint8Array(await b.arrayBuffer());
    expect([...u.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect([...u.slice(-22, -18)]).toEqual([0x50, 0x4b, 0x05, 0x06]);
    expect(new DataView(u.buffer).getUint32(14, true)).toBe(0x6fa0f988); // CRC32 de «hola»
  });
});
