import 'server-only'
import type { Contexto } from '@/lib/auth'
import { moduloActivo, FUNCIONES_PLAN, MODULOS } from '@/lib/modulos'

/** ¿Tiene la empresa activa esta función/módulo? (sin configurar = sí). */
export async function empresaTiene(ctx: Pick<Contexto, 'supabase' | 'empresaId'>, id: string): Promise<boolean> {
    const { data } = await ctx.supabase.from('empresas').select('modulos').eq('id', ctx.empresaId).maybeSingle()
    return moduloActivo(data?.modulos, id)
}

export function nombreFuncion(id: string) {
    return FUNCIONES_PLAN.find(f => f.id === id)?.nombre || MODULOS.find(m => m.id === id)?.nombre || id
}

/** Lanza un error legible si la función no está incluida en el plan de la empresa. */
export async function exigirFuncion(ctx: Pick<Contexto, 'supabase' | 'empresaId'>, id: string) {
    if (!(await empresaTiene(ctx, id))) throw new Error(`«${nombreFuncion(id)}» no está incluido en tu plan. Se activa en Ajustes → Módulos.`)
}

/** Nombre del asistente de la empresa (plan Pro: el que elija el cliente). */
export async function nombreAsistente(ctx: Pick<Contexto, 'supabase' | 'empresaId'>): Promise<string> {
    const { data } = await ctx.supabase.from('empresas').select('asistente_nombre').eq('id', ctx.empresaId).maybeSingle()
    return (data?.asistente_nombre || '').trim() || 'Tuerqui'
}
