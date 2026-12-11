import 'server-only'
import { randomInt } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/server'
import { enviarCorreo } from '@/lib/email/mailer'
import { enviar, esc } from '@/lib/telegram/api'
import {
    leerPrueba, nuevaPrueba, pruebaCaducada, topeIAAlcanzado, hoyMadrid, correoQueToca,
    MENSAJE_IA_PRUEBA, MENSAJE_PRUEBA_TERMINADA, type AltaPrueba, type Prueba,
} from './reglas'

/** Límites contra abusos del formulario público (se pueden cambiar por variable de entorno). */
const MAX_HORA = () => Number(process.env.PRUEBAS_MAX_HORA || 15)
const MAX_MES = () => Number(process.env.PRUEBAS_MAX_MES || 150)
/** Tope INTERNO de IA por usuario de prueba, en euros. No se anuncia en ningún sitio. */
const TOPE_IA_PRUEBA = () => Number(process.env.PRUEBA_TOPE_IA_EUR || 0.5)

/** Dirección pública de la prueba (los correos nunca enseñan «vercel.app»). */
export const APP_URL = () => (process.env.PRUEBA_URL || 'https://erp.transformaconia.com').replace(/\/$/, '')
export const URL_VIDEOLLAMADA = () => process.env.NEXT_PUBLIC_URL_VIDEOLLAMADA || 'https://transformaconia.com/contacto/?utm_source=erp&utm_medium=prueba'

const FIRMA = { nombre: 'Transforma con IA', email: process.env.PRUEBAS_RESPONDER_A || null }

/** Módulos de la prueba: ERP completo + Documentos. Sin presupuesto desde plano, calculadora ni Telegram. */
export const MODULOS_PRUEBA = {
    plan_contratado: 'pro',
    gastos_ia: true, firmados: true, informes: true, fiscal: true, asistente: true,
    telegram: false,
    documentos: true,
    presupuesto_plano: false,
    calculadora_mecanizado: false,
}

/** Prueba del usuario, leída siempre del servidor (app_metadata no la puede tocar el usuario). */
export async function pruebaDeUsuario(userId: string): Promise<Prueba | null> {
    try {
        const { data } = await createAdminClient().auth.admin.getUserById(userId)
        return leerPrueba(data?.user?.app_metadata)
    } catch {
        return null
    }
}

async function guardarPrueba(userId: string, p: Prueba) {
    const admin = createAdminClient()
    const { data } = await admin.auth.admin.getUserById(userId)
    await admin.auth.admin.updateUserById(userId, { app_metadata: { ...(data?.user?.app_metadata || {}), prueba: p } })
}

/**
 * ¿Puede este usuario usar la IA? Para los de prueba: no si terminó o si llegó
 * al tope interno. El mensaje nunca habla de dinero.
 */
export async function comprobarIAPrueba(userId: string): Promise<{ ok: boolean; mensaje: string }> {
    const p = await pruebaDeUsuario(userId)
    if (!p) return { ok: true, mensaje: '' }
    if (pruebaCaducada(p)) return { ok: false, mensaje: MENSAJE_PRUEBA_TERMINADA }
    if (topeIAAlcanzado(p, TOPE_IA_PRUEBA())) return { ok: false, mensaje: MENSAJE_IA_PRUEBA }
    return { ok: true, mensaje: '' }
}

/** Suma el coste estimado de una llamada a la IA al acumulado de la prueba (si lo es). */
export async function sumarGastoPrueba(userId: string, coste: number) {
    if (!(coste > 0)) return
    const p = await pruebaDeUsuario(userId)
    if (!p) return
    const gasto = Math.round(((Number(p.gasto) || 0) + coste) * 100000) / 100000
    await guardarPrueba(userId, { ...p, gasto })
    // Aviso interno (solo a Juanky) la primera vez que llega al tope.
    if (!topeIAAlcanzado(p, TOPE_IA_PRUEBA()) && gasto >= TOPE_IA_PRUEBA()) {
        avisarJuanky(`🔒 Prueba sin IA: un usuario ha llegado al tope interno de IA (${gasto.toFixed(2)} €). Sigue usando el resto del ERP.`).catch(() => { })
    }
}

export async function avisarJuanky(texto: string) {
    const chat = process.env.PRUEBAS_AVISO_CHAT_ID
    if (!chat || !process.env.TELEGRAM_BOT_TOKEN) return
    await enviar(chat, texto)
}

function contrasena() {
    const c = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
    let s = ''
    for (let i = 0; i < 10; i++) s += c[randomInt(c.length)]
    return s + '-' + randomInt(10, 99)
}

export class ErrorAlta extends Error { }

/**
 * Da de alta una prueba: su empresa (con datos de ejemplo), su usuario
 * propietario, el correo de bienvenida y el aviso a Juanky por Telegram.
 */
export async function crearPrueba(d: AltaPrueba): Promise<{ email: string; password: string; correoEnviado: boolean }> {
    const admin = createAdminClient()

    // Topes contra abusos: por hora y por mes (cuentan las empresas de prueba creadas).
    const haceUnaHora = new Date(Date.now() - 3600_000).toISOString()
    const inicioMes = hoyMadrid().slice(0, 8) + '01'
    const [{ count: hora }, { count: mes }] = await Promise.all([
        admin.from('empresas').select('id', { count: 'exact', head: true }).contains('modulos', { prueba: true }).gte('created_at', haceUnaHora),
        admin.from('empresas').select('id', { count: 'exact', head: true }).contains('modulos', { prueba: true }).gte('created_at', inicioMes),
    ])
    if ((hora || 0) >= MAX_HORA() || (mes || 0) >= MAX_MES()) {
        avisarJuanky(`⚠️ Pruebas en pausa: se ha llegado al máximo (${hora}/h, ${mes}/mes). ${esc(d.email)} no ha podido apuntarse.`).catch(() => { })
        throw new ErrorAlta('Ahora mismo tenemos muchas pruebas abiertas. Déjanos tus datos en contacto y te damos acceso en cuanto haya hueco.')
    }

    const prueba = nuevaPrueba(d.app)
    const password = contrasena()
    const { data: creado, error: eUser } = await admin.auth.admin.createUser({
        email: d.email,
        password,
        email_confirm: true,
        user_metadata: { nombre: d.nombre },
        app_metadata: { prueba },
    })
    if (eUser || !creado?.user) {
        if (/already|registered|exists/i.test(eUser?.message || '')) throw new ErrorAlta('Ese correo ya tiene acceso. Entra con él o escríbenos si no recuerdas la contraseña.')
        throw new Error(eUser?.message || 'No se pudo crear el usuario')
    }
    const userId = creado.user.id

    const { data: emp, error: eEmp } = await admin.from('empresas').insert({
        nombre: d.empresa,
        email: d.email,
        telefono: d.movil,
        ia_activa: true,
        ia_limite_mensual: 80,
        modulos: { ...MODULOS_PRUEBA, prueba: true },
    }).select('id').single()
    if (eEmp || !emp) {
        await admin.auth.admin.deleteUser(userId)
        throw new Error('No se pudo crear la empresa de prueba: ' + (eEmp?.message || ''))
    }

    const { error: ePerfil } = await admin.from('perfiles').insert({ user_id: userId, empresa_id: emp.id, email: d.email, nombre: d.nombre, rol: 'propietario' })
    if (ePerfil) {
        await admin.auth.admin.deleteUser(userId)
        await admin.from('empresas').delete().eq('id', emp.id)
        throw new Error('No se pudo crear el perfil de prueba: ' + ePerfil.message)
    }

    const copiados = await copiarDatosEjemplo(emp.id).catch(() => ({} as Record<string, number>))

    let correoEnviado = true
    try {
        await enviarCorreo({ to: d.email, subject: 'Tu prueba gratis de IndunexIA ya está lista', cuerpo: correoBienvenida(d, password, prueba) }, FIRMA)
    } catch { correoEnviado = false }

    avisarJuanky(
        `🆕 <b>Prueba nueva</b> (${d.app === 'documentos' ? 'Documentos' : 'Gestión'})\n` +
        `👤 ${esc(d.nombre)} · ${esc(d.empresa)}\n🏭 ${esc(d.sector)}\n📧 ${esc(d.email)}\n📱 ${esc(d.movil)}\n` +
        `🔗 Origen: ${esc(d.origen)}\n📅 Hasta el ${prueba.hasta}` +
        (correoEnviado ? '' : '\n⚠️ El correo de bienvenida no salió: mándale tú el acceso.') +
        (Object.keys(copiados).length ? '' : '\n⚠️ No se copiaron datos de ejemplo.')
    ).catch(() => { })

    return { email: d.email, password, correoEnviado }
}

function correoBienvenida(d: AltaPrueba, password: string, p: Prueba) {
    const inicio = d.app === 'documentos' ? '/documentos' : '/'
    return `Hola ${d.nombre},

Ya tienes tu prueba gratis de IndunexIA para ${d.empresa}. Hasta el ${fechaLarga(p.hasta)} puedes usarla como si fuera tuya.

Entra aquí: ${APP_URL()}/login?next=${encodeURIComponent(inicio)}
Usuario: ${d.email}
Contraseña: ${password}

Lleva datos de ejemplo para que veas todo funcionando desde el primer minuto: clientes, presupuestos, facturas y gastos. Puedes borrarlos y meter los tuyos.

Por dónde empezar (5 minutos):
1. Haz un presupuesto y pásalo a albarán y a factura con un clic.
2. En «Documentos de proveedores», sube la foto de una factura o un ticket: se lee solo.
3. Mira el panel de inicio: cobros pendientes y gastos del mes de un vistazo.

Para tenerlo como una app en el móvil o el ordenador: entra y pulsa «Instalar» en la barra de arriba.

Si quieres que lo veamos juntos, pide una videollamada aquí: ${URL_VIDEOLLAMADA()}

Un saludo.`
}

export function fechaLarga(iso: string) {
    return new Date(iso + 'T12:00:00Z').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' })
}

// ───────────────────────── Datos de ejemplo ─────────────────────────

/**
 * Copia a la empresa de prueba una muestra de los datos ficticios de la empresa
 * plantilla (Empresa X): clientes, proveedores, catálogo, presupuestos, albaranes,
 * facturas y gastos. Reasigna los ids enlazados y quita los archivos (son de otra
 * empresa). Si una tabla falla se sigue con las demás: la prueba nunca se cae por esto.
 */
export async function copiarDatosEjemplo(empresaId: string): Promise<Record<string, number>> {
    const admin = createAdminClient()
    let plantilla = process.env.PRUEBA_PLANTILLA_EMPRESA_ID
    if (!plantilla) {
        const { data } = await admin.from('empresas').select('id').order('created_at').limit(1).maybeSingle()
        plantilla = data?.id
    }
    if (!plantilla || plantilla === empresaId) return {}

    const mapa: Record<string, Map<string, string>> = {}
    const hecho: Record<string, number> = {}
    // tabla → { columna enlazada: tabla a la que apunta }. El resto de *_id se vacía.
    const pasos: { tabla: string; limite: number; enlaces: Record<string, string> }[] = [
        { tabla: 'contactos', limite: 15, enlaces: {} },
        { tabla: 'proveedores', limite: 12, enlaces: {} },
        { tabla: 'catalogo', limite: 40, enlaces: { proveedor_id: 'proveedores' } },
        { tabla: 'presupuestos', limite: 12, enlaces: { cliente_id: 'contactos' } },
        { tabla: 'albaranes', limite: 10, enlaces: { cliente_id: 'contactos', presupuesto_id: 'presupuestos' } },
        { tabla: 'facturas', limite: 10, enlaces: { cliente_id: 'contactos' } },
        { tabla: 'gastos', limite: 15, enlaces: { proveedor_id: 'proveedores' } },
    ]
    const ARCHIVOS = /(_url|_path|archivo|adjunto)$/
    for (const paso of pasos) {
        try {
            const { data: filas, error } = await admin.from(paso.tabla).select('*').eq('empresa_id', plantilla).order('created_at', { ascending: false }).limit(paso.limite)
            if (error || !filas?.length) continue
            const ids = new Map<string, string>()
            const nuevas = filas.map((f: Record<string, unknown>) => {
                const nuevoId = crypto.randomUUID()
                ids.set(String(f.id), nuevoId)
                const fila: Record<string, unknown> = { ...f, id: nuevoId, empresa_id: empresaId }
                for (const k of Object.keys(fila)) {
                    if (k === 'id' || k === 'empresa_id') continue
                    if (k in paso.enlaces) fila[k] = fila[k] ? (mapa[paso.enlaces[k]]?.get(String(fila[k])) ?? null) : null
                    else if (k.endsWith('_id') || k === 'usuario_id' || k === 'creado_por') fila[k] = null
                    else if (ARCHIVOS.test(k)) fila[k] = null
                    else if (k === 'albaranes_incluidos' || k === 'albaran_ids') fila[k] = Array.isArray(fila[k]) ? [] : null
                    else if (k === 'embedding' || k === 'search_vector') delete fila[k]
                }
                return fila
            })
            const { error: eIns } = await admin.from(paso.tabla).insert(nuevas)
            if (eIns) { console.error(`Prueba: no se copió ${paso.tabla}:`, eIns.message); continue }
            mapa[paso.tabla] = ids
            hecho[paso.tabla] = nuevas.length
        } catch (e) {
            console.error(`Prueba: error copiando ${paso.tabla}:`, e)
        }
    }
    return hecho
}

// ───────────────────────── Tarea diaria ─────────────────────────

const CORREOS: Record<number, { asunto: string; cuerpo: (nombre: string) => string }> = {
    1: {
        asunto: 'Tu primer presupuesto en 2 minutos',
        cuerpo: n => `Hola ${n},\n\nUn truco para empezar: en «Presupuestos» pulsa «Nuevo», elige un cliente de ejemplo y añade dos líneas del catálogo. Cuando lo tengas, pásalo a albarán y a factura con un clic: no se vuelve a escribir nada.\n\nEntra: ${APP_URL()}/presupuestos\n\nUn saludo.`,
    },
    3: {
        asunto: 'Sube una factura de proveedor y mira qué pasa',
        cuerpo: n => `Hola ${n},\n\nHaz una foto a una factura o ticket de proveedor y súbela en «Documentos de proveedores». Se lee sola (proveedor, CIF, fecha, base, IVA y total), comprueba las cuentas y avisa si está repetida. Luego todo queda archivado para la gestoría.\n\nEntra: ${APP_URL()}/documentos\n\nUn saludo.`,
    },
    7: {
        asunto: 'Mitad de la prueba: ¿lo vemos con tus datos?',
        cuerpo: n => `Hola ${n},\n\nLlevas una semana de prueba. Si quieres, lo vemos juntos en una videollamada de 20 minutos y te enseñamos cómo quedaría con tus clientes, tus precios y tu forma de trabajar.\n\nPide hora aquí: ${URL_VIDEOLLAMADA()}\n\nUn saludo.`,
    },
    12: {
        asunto: 'Te quedan 2 días de prueba',
        cuerpo: n => `Hola ${n},\n\nTu prueba termina en 2 días. Si te ha encajado, pide una videollamada y lo dejamos montado con tus datos para que no pierdas lo que has hecho.\n\nPide hora aquí: ${URL_VIDEOLLAMADA()}\n\nUn saludo.`,
    },
}

/**
 * Cada día: correos de ayuda (días 1, 3, 7 y 12), cierre de las pruebas que
 * terminan (se bloquea el acceso y se avisa a Juanky) y resumen para Juanky.
 */
export async function tareaDiariaPruebas(): Promise<{ correos: number; cerradas: number }> {
    const admin = createAdminClient()
    const hoy = hoyMadrid()
    let correos = 0, cerradas = 0
    for (let page = 1; page <= 20; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
        if (error || !data?.users?.length) break
        for (const u of data.users) {
            const p = leerPrueba(u.app_metadata)
            if (!p || !u.email) continue
            const nombre = String(u.user_metadata?.nombre || '').split(' ')[0] || ''
            try {
                if (pruebaCaducada(p, hoy)) {
                    if (p.cerrada) continue
                    // Se bloquea el acceso (no se borra nada: si contrata, se reactiva con sus datos).
                    await admin.auth.admin.updateUserById(u.id, { ban_duration: '87600h', app_metadata: { ...u.app_metadata, prueba: { ...p, cerrada: true } } })
                    await enviarCorreo({
                        to: u.email,
                        subject: 'Tu prueba gratis ha terminado',
                        cuerpo: `Hola ${nombre},\n\nTu prueba de IndunexIA terminó ayer. Guardamos lo que hiciste durante 30 días: si quieres seguir, pide una videollamada y lo dejamos montado con tus datos.\n\nPide hora aquí: ${URL_VIDEOLLAMADA()}\n\nGracias por probarlo.`,
                    }, FIRMA).catch(() => { })
                    await avisarJuanky(`⌛ Prueba terminada: ${esc(u.email)} (desde el ${p.desde}). Buen momento para llamarle.`).catch(() => { })
                    cerradas++
                    continue
                }
                const dia = correoQueToca(p, hoy)
                if (dia != null && CORREOS[dia]) {
                    await enviarCorreo({ to: u.email, subject: CORREOS[dia].asunto, cuerpo: CORREOS[dia].cuerpo(nombre) }, FIRMA)
                    await admin.auth.admin.updateUserById(u.id, { app_metadata: { ...u.app_metadata, prueba: { ...p, correos: [...(p.correos || []), dia] } } })
                    correos++
                }
            } catch (e) {
                console.error('Prueba: tarea diaria falló para un usuario:', e)
            }
        }
        if (data.users.length < 200) break
    }
    return { correos, cerradas }
}

// ───────────────────────── Correos desde una prueba ─────────────────────────

/**
 * En la prueba los correos (presupuestos, facturas, reclamaciones...) le llegan
 * al propio usuario para que vea cómo quedan: así nadie usa la prueba para
 * mandar correos a terceros con nuestra cuenta.
 */
export async function ajustarEnvioPrueba<T extends { to: string | string[]; cc?: string | string[]; subject: string }>(
    ctx: { userId: string; email: string | null }, envio: T,
): Promise<T> {
    const p = await pruebaDeUsuario(ctx.userId)
    if (!p) return envio
    if (!ctx.email) throw new Error('En la prueba los correos se envían a tu propio email y no lo encontramos.')
    return { ...envio, to: [ctx.email], cc: [], subject: '[Prueba] ' + envio.subject.replace(/^\[Prueba\]\s*/, '') }
}

/** En la prueba no se invitan más usuarios (la prueba es personal). */
export async function exigirNoPrueba(userId: string, que: string) {
    if (await pruebaDeUsuario(userId)) throw new Error(`${que} no está disponible en la prueba gratis. Pide una videollamada y lo dejamos montado.`)
}
