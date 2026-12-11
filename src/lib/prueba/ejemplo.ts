/**
 * Datos de ejemplo de la prueba gratis: POCOS y 100 % inventados.
 *
 * Desde el 11-12-2026 ya NO se copian datos de ninguna empresa de la base de
 * datos (salían clientes reales). Todo lo que ve una prueba sale de aquí:
 * nombres claramente ficticios, CIF de muestra y correos @ejemplo.com.
 *
 * Sin imports de servidor: se prueba con node --test.
 */
import { calcularTotales } from '../documentos/totales.ts'

type Fila = Record<string, unknown>

export interface DatosEjemplo {
    contactos: Fila[]
    proveedores: Fila[]
    catalogo: Fila[]
    presupuestos: Fila[]
    albaranes: Fila[]
    facturas: Fila[]
    gastos: Fila[]
}

const dia = (hoy: string, n: number) => {
    const d = new Date(hoy + 'T12:00:00Z')
    d.setUTCDate(d.getUTCDate() + n)
    return d.toISOString().slice(0, 10)
}

function doc(base: Fila, lineas: { descripcion: string; cantidad: number; precio_unitario: number }[]): Fila {
    const t = calcularTotales(lineas, 21)
    return { ...base, lineas: t.lineas, subtotal: t.subtotal, base_imponible: t.base, iva_porcentaje: t.ivaPct, iva_importe: t.ivaImporte, total: t.total }
}

/** Datos de ejemplo para una empresa de prueba. `id` genera los identificadores. */
export function datosEjemplo(empresaId: string, hoy: string, id: () => string = () => crypto.randomUUID()): DatosEjemplo {
    const año = hoy.slice(0, 4)
    const e = { empresa_id: empresaId }

    const clientes = [
        { id: id(), razon_social: 'Talleres Ejemplo Norte, S.L.', cif: 'B00000001', ciudad: 'Murcia', provincia: 'Murcia', email: 'compras@ejemplo.com', telefono: '600 000 001' },
        { id: id(), razon_social: 'Montajes Demo Levante, S.L.', cif: 'B00000002', ciudad: 'Cartagena', provincia: 'Murcia', email: 'admin@ejemplo.com', telefono: '600 000 002' },
        { id: id(), razon_social: 'Industrias Muestra, S.A.', cif: 'A00000003', ciudad: 'Alicante', provincia: 'Alicante', email: 'pedidos@ejemplo.com', telefono: '600 000 003' },
    ].map(c => ({ ...e, ...c }))

    const proveedores = [
        { id: id(), razon_social: 'Aceros Ficticios, S.L.', cif: 'B00000011', email: 'ventas@ejemplo.com', categoria_habitual: 'Material' },
        { id: id(), razon_social: 'Suministros Demo, S.L.', cif: 'B00000012', email: 'facturas@ejemplo.com', categoria_habitual: 'Herramienta' },
    ].map(p => ({ ...e, ...p }))

    const catalogo = [
        { tipo: 'servicio', nombre: 'Hora de taller', unidad: 'h', precio_coste: 22, precio_venta: 38 },
        { tipo: 'servicio', nombre: 'Desplazamiento', unidad: 'ud', precio_coste: 15, precio_venta: 30 },
        { tipo: 'material', nombre: 'Chapa acero S275 3 mm', unidad: 'm2', precio_coste: 24, precio_venta: 36, proveedor_id: proveedores[0].id },
        { tipo: 'material', nombre: 'Tubo inox 40x2', unidad: 'm', precio_coste: 9.5, precio_venta: 15.2, proveedor_id: proveedores[0].id },
        { tipo: 'producto', nombre: 'Juego de tornillería M8', unidad: 'ud', precio_coste: 3.1, precio_venta: 6, proveedor_id: proveedores[1].id },
    ].map(c => ({ ...e, id: id(), ...c }))

    const cli = (c: Fila) => ({ cliente_id: c.id, cliente_razon_social: c.razon_social, cliente_cif: c.cif, cliente_email: c.email, cliente_telefono: c.telefono })

    const presupuestos = [
        doc({ ...e, id: id(), numero: `PREP-1-${año}`, fecha: dia(hoy, -6), ...cli(clientes[0]), observaciones: 'Ejemplo: bancada soldada para máquina' },
            [{ descripcion: 'Chapa acero S275 3 mm', cantidad: 4, precio_unitario: 36 }, { descripcion: 'Hora de taller', cantidad: 6, precio_unitario: 38 }]),
        doc({ ...e, id: id(), numero: `PREP-2-${año}`, fecha: dia(hoy, -12), ...cli(clientes[1]), observaciones: 'Ejemplo: barandilla inox' },
            [{ descripcion: 'Tubo inox 40x2', cantidad: 12, precio_unitario: 15.2 }, { descripcion: 'Hora de taller', cantidad: 5, precio_unitario: 38 }, { descripcion: 'Desplazamiento', cantidad: 1, precio_unitario: 30 }]),
    ]

    const albaranes = [
        doc({ ...e, id: id(), numero: `ALB-1-${año}`, fecha: dia(hoy, -8), ...cli(clientes[1]), presupuesto_id: presupuestos[1].id },
            presupuestos[1].lineas as { descripcion: string; cantidad: number; precio_unitario: number }[]),
    ]

    const facturas = [
        doc({ ...e, id: id(), numero: `FAC-1-${año}`, fecha: dia(hoy, -40), fecha_vencimiento: dia(hoy, -10), ...cli(clientes[2]) },
            [{ descripcion: 'Reparación de transportador', cantidad: 1, precio_unitario: 420 }, { descripcion: 'Hora de taller', cantidad: 3, precio_unitario: 38 }]),
        doc({ ...e, id: id(), numero: `FAC-2-${año}`, fecha: dia(hoy, -5), fecha_vencimiento: dia(hoy, 25), ...cli(clientes[0]) },
            [{ descripcion: 'Soportes mecanizados', cantidad: 8, precio_unitario: 27.5 }]),
    ]

    const gasto = (p: Fila, concepto: string, base: number, dias: number, categoria: string): Fila => {
        const iva = Math.round(base * 21) / 100
        return { ...e, id: id(), fecha: dia(hoy, dias), proveedor: p.razon_social, proveedor_cif: p.cif, proveedor_id: p.id, concepto, base_imponible: base, iva_porcentaje: 21, iva_importe: iva, total: Math.round((base + iva) * 100) / 100, categoria }
    }
    const gastos = [
        gasto(proveedores[0], 'Chapa y tubo para pedidos del mes', 310, -9, 'Material'),
        gasto(proveedores[1], 'Discos de corte y tornillería', 64.8, -3, 'Herramienta'),
    ]

    return { contactos: clientes, proveedores, catalogo, presupuestos, albaranes, facturas, gastos }
}

/** Orden de inserción (respeta los enlaces entre tablas). */
export const ORDEN_EJEMPLO: (keyof DatosEjemplo)[] = ['contactos', 'proveedores', 'catalogo', 'presupuestos', 'albaranes', 'facturas', 'gastos']
