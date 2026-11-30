import 'server-only'
import { createHash } from 'crypto'
import type { Contexto } from '@/lib/auth'
import { assertPermiso } from '@/lib/auth'
import { auditar } from '@/lib/auditoria'
import { comprobarCupoIA, registrarUsoIA } from '@/lib/ai/uso'
import { moduloActivo } from '@/lib/modulos'
import { leerDocumento } from './ia'
import { leerMercado } from './mercado'
import { aLineas, claveCatalogo, type Ajustes } from './partidas'
import { totales } from './calculo'
import { sectorDe } from './sectores'

// Núcleo del «Presupuesto desde plano» (lo usan la web y Telegram, 30-11-2026).
// Pensado para gastar poca IA: UNA llamada por plano (la IA solo lee y mide; kilos y euros los pone el programa),
// fotos reducidas en el navegador, el mismo archivo nunca se vuelve a leer (se reutiliza la lectura) y un tope
// mensual de planos por empresa (Ajustes del plano, «planos al mes»; 40 por defecto).

import type { AjustesPlano } from './ia-tipos'
export type { AjustesPlano }

const TIPOS = /^(image\/(jpeg|png|webp)|application\/pdf)$/
const MAX_BYTES = 4 * 1024 * 1024
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const LIMITE_PLANOS_MES = 40

export async function ajustesPlanoDe(ctx: Pick<Contexto, 'supabase' | 'empresaId'>): Promise<AjustesPlano> {
    const { data } = await ctx.supabase.from('calculadora_config').select('parametros').eq('empresa_id', ctx.empresaId).maybeSingle()
    return { margen: 30, iva: 21, formato: 'unico', usarMercado: true, largoBarra: 6000, chapaA: 3000, chapaB: 1500, sector: 'calderia', ...(data?.parametros?.plano_ia || {}) }
}

/** Catálogo del ERP como lista de precios de coste para los componentes que lea la IA. */
export async function catalogoPlanoDe(ctx: Pick<Contexto, 'supabase'>) {
    const { data } = await ctx.supabase.from('catalogo').select('nombre, referencia, precio_coste').eq('activo', true).gt('precio_coste', 0).limit(5000)
    const m = new Map<string, number>()
    for (const x of data || []) {
        m.set(claveCatalogo(x.nombre), Number(x.precio_coste))
        if (x.referencia) m.set(claveCatalogo(x.nombre, x.referencia), Number(x.precio_coste))
    }
    return m
}

export const conceptoPorDefecto = (titulo: string, cantidad: number) =>
    `${cantidad > 1 ? `${cantidad} uds. de ${titulo.charAt(0).toLowerCase()}${titulo.slice(1)}` : titulo} según plano y medidas facilitadas. Incluye material, mano de obra y acabados indicados.`

/** ¿Cuántos planos ha leído la empresa este mes? (para el tope). */
export async function planosEsteMes(ctx: Pick<Contexto, 'supabase'>) {
    const inicio = new Date(); inicio.setDate(1); inicio.setHours(0, 0, 0, 0)
    const { count } = await ctx.supabase.from('ia_uso').select('id', { count: 'exact', head: true }).eq('accion', 'plano_ia').gte('created_at', inicio.toISOString())
    return count || 0
}

export async function exigirModuloPlano(ctx: Contexto) {
    assertPermiso(ctx, 'presupuestos')
    if (ctx.rol === 'lectura') throw new Error('Tu usuario es de solo lectura.')
    const { data: emp } = await ctx.supabase.from('empresas').select('modulos').eq('id', ctx.empresaId).maybeSingle()
    if (!moduloActivo(emp?.modulos, 'presupuesto_plano')) throw new Error('El módulo extra «Presupuesto desde plano» no está activo en tu empresa.')
}

/** Lee el plano (o reutiliza una lectura del mismo archivo), calcula con los precios de la empresa y lo guarda. */
export async function crearPlanoDesdeArchivos(
    ctx: Contexto,
    archivos: { nombre: string; tipo: string; datos: Buffer }[],
    o: { sector?: string; indicaciones?: string; clienteId?: string; cantidad?: number | null; origen?: 'web' | 'telegram' } = {},
): Promise<{ id: string; titulo: string; total: number; base: number; dudas: string[]; reutilizado: boolean }> {
    await exigirModuloPlano(ctx)
    if (!archivos.length) throw new Error('Sube al menos un plano, foto o PDF.')
    if (archivos.length > 4) throw new Error('Máximo 4 archivos por presupuesto.')
    let total = 0
    for (const a of archivos) {
        if (!TIPOS.test(a.tipo)) throw new Error(`«${a.nombre}»: solo JPG, PNG, WEBP o PDF.`)
        total += a.datos.length
    }
    if (total > MAX_BYTES) throw new Error('Los archivos pasan de 4 MB en total. Reduce la foto o divide el PDF.')

    const ajustes = await ajustesPlanoDe(ctx)
    const s = sectorDe(String(o.sector || ajustes.sector || 'calderia'))
    const indicaciones = String(o.indicaciones || '').slice(0, 1500)
    const huella = createHash('sha256').update(s.id + '|' + indicaciones + '|' + archivos.map(a => createHash('sha256').update(a.datos).digest('hex')).join(',')).digest('hex')

    // Mismo plano, mismo sector y mismas indicaciones → se reutiliza la lectura (0 € de IA)
    const { data: previo } = await ctx.supabase.from('planos_presupuestos').select('lectura, modelo').eq('lectura->>_huella', huella).limit(1).maybeSingle()
    let lectura = previo?.lectura
    let modelo: string = previo?.modelo || ''
    let ms = 0
    const reutilizado = !!lectura
    if (!lectura) {
        const limite = Number(ajustes.limiteMes) > 0 ? Number(ajustes.limiteMes) : LIMITE_PLANOS_MES
        if ((await planosEsteMes(ctx)) >= limite) throw new Error(`Este mes ya se han leído ${limite} planos (el tope de tu módulo). Se puede ampliar en «Mis precios y ajustes».`)
        const cupo = await comprobarCupoIA(ctx)
        if (!cupo.ok) throw new Error(cupo.mensaje)
        const r = await leerDocumento(archivos, s, indicaciones)
        registrarUsoIA(ctx, { accion: 'plano_ia', modelo: r.modelo, tokensEntrada: r.tokens.entrada, tokensSalida: r.tokens.salida }).catch(() => { })
        lectura = { ...r.lectura, _huella: huella }
        modelo = r.modelo
        ms = r.ms
    }

    const mercado = ajustes.usarMercado !== false ? await leerMercado().then(m => m.precios).catch(() => null) : null
    const lineas = aLineas(lectura, s, ajustes, await catalogoPlanoDe(ctx), mercado)
    const cantidad = Math.max(1, Math.round(Number(o.cantidad) || lectura.cantidad_conjuntos || 1))
    const margen = ajustes.margen ?? s.margen
    const iva = ajustes.iva ?? 21
    const t = totales(lineas, cantidad, margen, iva)
    const titulo = lectura.titulo || 'Presupuesto desde plano'
    const clienteId = String(o.clienteId || '')

    const { data: fila, error } = await ctx.supabase.from('planos_presupuestos').insert({
        empresa_id: ctx.empresaId, titulo, sector: s.id, cliente_id: UUID.test(clienteId) ? clienteId : null, lectura, lineas, cantidad, margen, iva,
        dudas: lectura.dudas || [], supuestos: lectura.supuestos || [], formato: ajustes.formato === 'desglosado' ? 'desglosado' : 'unico',
        concepto: conceptoPorDefecto(titulo, cantidad), base: t.base, total: t.total, modelo, ms, creado_por: ctx.userId,
    }).select('id').single()
    if (error) throw error

    // Los planos se guardan en el almacén privado de la empresa
    const subidos: { ruta: string; nombre: string; tipo: string }[] = []
    for (const [i, a] of archivos.entries()) {
        const ext = a.tipo === 'application/pdf' ? 'pdf' : a.tipo.split('/')[1].replace('jpeg', 'jpg')
        const ruta = `${ctx.empresaId}/planos/${fila.id}/${i + 1}.${ext}`
        const up = await ctx.supabase.storage.from('documentos').upload(ruta, a.datos, { contentType: a.tipo, upsert: true })
        if (!up.error) subidos.push({ ruta, nombre: a.nombre.slice(0, 120), tipo: a.tipo })
    }
    if (subidos.length) await ctx.supabase.from('planos_presupuestos').update({ archivos: subidos }).eq('id', fila.id)
    await auditar(ctx, 'plano_ia_leido', { tipo: 'plano', id: fila.id, ref: titulo }, { sector: s.id, lineas: lineas.length, dudas: lectura.dudas?.length || 0, origen: o.origen || 'web', reutilizado })
    return { id: fila.id, titulo, total: t.total, base: t.base, dudas: lectura.dudas || [], reutilizado }
}
