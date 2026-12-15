import 'server-only'
import { randomInt } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/server'
import { enviarCorreo } from '@/lib/email/mailer'
import { enviar, esc } from '@/lib/telegram/api'
import {
    leerPrueba, nuevaPrueba, pruebaCaducada, topeIAAlcanzado, hoyMadrid, correoQueToca, registrarUso, diasRestantes, seccionesTop, type EventoUso,
    MENSAJE_IA_PRUEBA, MENSAJE_PRUEBA_TERMINADA, type AltaPrueba, type Prueba,
} from './reglas'
import { sumarDiasISO } from './reglas'
import { datosEjemplo, ORDEN_EJEMPLO } from './ejemplo'

/** Límites contra abusos del formulario público (se pueden cambiar por variable de entorno). */
const MAX_HORA = () => Number(process.env.PRUEBAS_MAX_HORA || 15)
const MAX_MES = () => Number(process.env.PRUEBAS_MAX_MES || 150)
/** Tope INTERNO de IA por usuario de prueba, en euros. No se anuncia en ningún sitio. */
const TOPE_IA_PRUEBA = () => Number(process.env.PRUEBA_TOPE_IA_EUR || 0.2)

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
    // Aviso interno (solo al responsable) la primera vez que llega al tope.
    if (!topeIAAlcanzado(p, TOPE_IA_PRUEBA()) && gasto >= TOPE_IA_PRUEBA()) {
        avisarResponsable(`🔒 Prueba sin IA: un usuario ha llegado al tope interno de IA (${gasto.toFixed(2)} €). Sigue usando el resto del ERP.`).catch(() => { })
    }
}

export async function avisarResponsable(texto: string) {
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
 * propietario, el correo de bienvenida y el aviso al responsable por Telegram.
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
        avisarResponsable(`⚠️ Pruebas en pausa: se ha llegado al máximo (${hora}/h, ${mes}/mes). ${esc(d.email)} no ha podido apuntarse.`).catch(() => { })
        throw new ErrorAlta('Ahora mismo tenemos muchas pruebas abiertas. Déjanos tus datos en contacto y te damos acceso en cuanto haya hueco.')
    }

    const prueba: Prueba = { ...nuevaPrueba(d.app), ficha: { nombre: d.nombre, empresa: d.empresa, sector: d.sector, movil: d.movil, origen: d.origen } }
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

    await admin.auth.admin.updateUserById(userId, { app_metadata: { prueba: { ...prueba, ficha: { ...prueba.ficha, empresa_id: emp.id } } } }).catch(() => { })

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

    avisarResponsable(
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

Lleva unos pocos datos inventados para que veas todo funcionando desde el primer minuto: 3 clientes, 2 presupuestos, 2 facturas y 2 gastos. Puedes borrarlos y meter los tuyos.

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
 * Mete en la empresa de prueba unos pocos datos INVENTADOS (ver ejemplo.ts).
 * Nunca se copian datos de otras empresas. Si una tabla falla (columna que no
 * existe en esta base de datos...) se reintenta con lo mínimo y se sigue:
 * la prueba nunca se cae por esto.
 */
export async function copiarDatosEjemplo(empresaId: string): Promise<Record<string, number>> {
    const admin = createAdminClient()
    const datos = datosEjemplo(empresaId, hoyMadrid())
    const hecho: Record<string, number> = {}
    const OPCIONALES = ['observaciones', 'cliente_email', 'cliente_telefono', 'proveedor_cif', 'proveedor_id', 'categoria_habitual', 'categoria', 'ciudad', 'provincia', 'presupuesto_id', 'fecha_vencimiento', 'subtotal']
    for (const tabla of ORDEN_EJEMPLO) {
        const filas = datos[tabla]
        let { error } = await admin.from(tabla).insert(filas)
        if (error) {
            const minimas = filas.map(f => Object.fromEntries(Object.entries(f).filter(([k]) => !OPCIONALES.includes(k))))
            ;({ error } = await admin.from(tabla).insert(minimas))
        }
        if (error) console.error(`Prueba: no se metieron los ${tabla} de ejemplo:`, error.message)
        else hecho[tabla] = filas.length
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
 * terminan (se bloquea el acceso y se avisa al responsable).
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
                    await avisarResponsable(`⌛ Prueba terminada: ${esc(u.email)} (desde el ${p.desde}). Buen momento para llamarle.`).catch(() => { })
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
    try { await resumenDiarioPruebas() } catch (e) { console.error('Resumen de pruebas:', e) }
    return { correos, cerradas }
}

/** Resumen diario para el responsable (Telegram): altas, uso, instalaciones y quién termina pronto. */
export async function resumenDiarioPruebas() {
    const filas = await listarPruebas()
    if (!filas.length) return
    const hoy = hoyMadrid()
    const ayer = sumarDiasISO(hoy, -1)
    const activas = filas.filter(f => f.estado === 'activa')
    const nuevas = filas.filter(f => f.prueba.desde === ayer)
    // Solo se manda si ayer se apuntó alguien: sin altas nuevas, no hay mensaje.
    if (!nuevas.length) return
    const usaronAyer = activas.filter(f => f.prueba.uso?.dias?.includes(ayer))
    const instaladas = activas.filter(f => f.prueba.uso?.instalada)
    const acaban = activas.filter(f => f.diasRestantes <= 2)
    const dormidas = activas.filter(f => !f.prueba.uso?.dias?.length && f.prueba.desde < ayer)
    const nombre = (f: FilaPanel) => `${esc(f.prueba.ficha?.nombre || f.email)}${f.prueba.ficha?.empresa ? ' · ' + esc(f.prueba.ficha.empresa) : ''}`
    const lineas = [
        `📊 <b>Pruebas gratis</b>: ${activas.length} activas · ${instaladas.length} con la app instalada`,
        `🆕 Ayer se apuntaron: ${nuevas.length}${nuevas.length ? '\n' + nuevas.map(f => '  • ' + nombre(f)).join('\n') : ''}`,
        `👀 Ayer la usaron: ${usaronAyer.length}`,
        acaban.length ? `⏳ Terminan en 2 días o menos (buen momento para llamar):\n${acaban.map(f => `  • ${nombre(f)} · 📱 ${esc(f.prueba.ficha?.movil || '-')}`).join('\n')}` : '',
        dormidas.length ? `😴 Se apuntaron y no han vuelto a entrar: ${dormidas.length}` : '',
        `🔎 Detalle: ${APP_URL()}/prueba/panel`,
    ].filter(Boolean)
    await avisarResponsable(lineas.join('\n'))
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

// ───────────────────────── Control de uso ─────────────────────────

/** Apunta que el usuario de prueba ha abierto una pantalla o instalado la app. */
export async function apuntarUso(userId: string, e: EventoUso) {
    const admin = createAdminClient()
    const { data } = await admin.auth.admin.getUserById(userId)
    const p = leerPrueba(data?.user?.app_metadata)
    if (!p || !data?.user) return false
    const nueva = registrarUso(p, e)
    await admin.auth.admin.updateUserById(userId, { app_metadata: { ...data.user.app_metadata, prueba: nueva } })
    if (e.tipo === 'instalada' && !p.uso?.instalada) {
        avisarResponsable(`📲 ${esc(p.ficha?.nombre || data.user.email)} (${esc(p.ficha?.empresa || '')}) ha instalado la app${e.dispositivo === 'movil' ? ' en el móvil' : ''}.`).catch(() => { })
    }
    return true
}

export interface FilaPanel {
    userId: string
    email: string
    prueba: Prueba
    estado: 'activa' | 'terminada'
    diasRestantes: number
    creados: Record<string, number>
    top: string[]
}

const TABLAS_USO = ['presupuestos', 'albaranes', 'facturas', 'gastos', 'contactos'] as const

/** Todas las pruebas con su uso, para el panel. Las más recientes primero. */
export async function listarPruebas(): Promise<FilaPanel[]> {
    const admin = createAdminClient()
    const filas: FilaPanel[] = []
    for (let page = 1; page <= 20; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
        if (error || !data?.users?.length) break
        for (const u of data.users) {
            const p = leerPrueba(u.app_metadata)
            if (!p || !u.email) continue
            filas.push({ userId: u.id, email: u.email, prueba: p, estado: pruebaCaducada(p) ? 'terminada' : 'activa', diasRestantes: diasRestantes(p), creados: {}, top: seccionesTop(p.uso) })
        }
        if (data.users.length < 200) break
    }
    filas.sort((a, b) => b.prueba.desde.localeCompare(a.prueba.desde))
    // Lo que ha creado él (lo posterior al alta; los datos de ejemplo se crean en el mismo minuto).
    await Promise.all(filas.slice(0, 100).map(async f => {
        const empresaId = f.prueba.ficha?.empresa_id
        if (!empresaId) return
        const { data: u } = await admin.auth.admin.getUserById(f.userId)
        const desde = new Date(new Date(u?.user?.created_at || f.prueba.desde).getTime() + 120_000).toISOString()
        await Promise.all(TABLAS_USO.map(async t => {
            const { count } = await admin.from(t).select('id', { count: 'exact', head: true }).eq('empresa_id', empresaId).gt('created_at', desde)
            f.creados[t] = count || 0
        }))
    }))
    return filas
}

/** ¿Puede ver el panel? Solo los correos de PRUEBAS_ADMIN_EMAILS (si no está, el de GMAIL_USER) y nunca un usuario de prueba. */
export function esAdminPruebas(email: string | null | undefined, appMetadata: unknown) {
    if (!email || leerPrueba(appMetadata)) return false
    // 11-12-2026: el panel va por PRUEBAS_ADMIN_EMAILS; el correo de envío ya no decide quién entra
    const lista = (process.env.PRUEBAS_ADMIN_EMAILS || process.env.GMAIL_USER || '').toLowerCase().split(/[,\s]+/).filter(Boolean)
    return lista.includes(email.toLowerCase())
}
