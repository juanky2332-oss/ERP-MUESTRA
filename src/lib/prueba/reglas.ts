/**
 * Prueba gratis de IndunexIA Gestión + Documentos (desde el 11-12-2026).
 *
 * Quien se apunta en /prueba tiene su propia empresa con datos de ejemplo durante
 * DIAS_PRUEBA días. Además hay un tope INTERNO de uso de IA por usuario (servidor.ts): al
 * llegar a él la IA se para con un mensaje neutro, sin hablar de dinero.
 * Ese tope NO se anuncia en ningún texto público (web, Instagram, correos, app).
 *
 * La prueba se guarda en auth.users.app_metadata.prueba, que solo puede escribir
 * el servidor (clave de servicio): el usuario no puede alargarla ni borrarla.
 *
 * Este archivo no importa nada de servidor para poder probarlo con node --test.
 */

export const DIAS_PRUEBA = 14
/** Días, desde el alta, en que se manda un correo de ayuda. */
export const DIAS_CORREO = [1, 3, 7, 12] as const

export interface Prueba {
    /** Fecha de alta (YYYY-MM-DD, hora de España). */
    desde: string
    /** Último día incluido (YYYY-MM-DD, hora de España). */
    hasta: string
    /** Gasto de IA acumulado (estimado), en euros. */
    gasto?: number
    /** Qué le interesaba al apuntarse: gestion | documentos. */
    app?: string
    /** Correos de ayuda ya enviados (días). */
    correos?: number[]
    /** Ya se le avisó de que terminó. */
    cerrada?: boolean
    /** Datos del alta (para el panel de control). */
    ficha?: { nombre?: string; empresa?: string; sector?: string; movil?: string; origen?: string; empresa_id?: string }
    /** Cómo la usa (lo apunta la propia app). */
    uso?: UsoPrueba
}

export interface UsoPrueba {
    /** Días (YYYY-MM-DD) en que ha entrado. */
    dias: string[]
    /** Pantallas abiertas en total. */
    visitas: number
    /** Última vez que entró (ISO). */
    ultima?: string
    /** Pantallas abiertas por sección (facturas, presupuestos, documentos...). */
    secciones: Record<string, number>
    /** Día en que instaló la app (móvil u ordenador). */
    instalada?: string
    /** Desde dónde entra: movil | ordenador | app. */
    dispositivo?: string
}

export type EventoUso = { tipo: 'visita'; ruta: string; dispositivo?: string } | { tipo: 'instalada'; dispositivo?: string }

/** Sección a partir de la ruta: /facturas/123 → facturas, / → inicio. Solo letras, para no guardar ids. */
export function seccionDe(ruta: string): string {
    const s = String(ruta || '/').split('?')[0].split('/').filter(Boolean)[0] || 'inicio'
    return /^[a-z][a-z-]{1,30}$/.test(s) ? s : 'otra'
}

/** Apunta un evento de uso en la prueba (función pura: devuelve la prueba nueva). */
export function registrarUso(p: Prueba, e: EventoUso, ahora = new Date()): Prueba {
    const hoy = hoyMadrid(ahora)
    const u: UsoPrueba = { dias: [], visitas: 0, secciones: {}, ...(p.uso || {}) }
    const dias = u.dias.includes(hoy) ? u.dias : [...u.dias, hoy].slice(-60)
    const dispositivo = ['movil', 'ordenador', 'app'].includes(String(e.dispositivo)) ? e.dispositivo : u.dispositivo
    if (e.tipo === 'instalada') return { ...p, uso: { ...u, dias, dispositivo, instalada: u.instalada || hoy, ultima: ahora.toISOString() } }
    const sec = seccionDe(e.ruta)
    const secciones = { ...u.secciones, [sec]: (u.secciones[sec] || 0) + 1 }
    return { ...p, uso: { ...u, dias, dispositivo, visitas: u.visitas + 1, secciones, ultima: ahora.toISOString() } }
}

/** Secciones más usadas, de más a menos. */
export function seccionesTop(u: UsoPrueba | undefined, n = 3): string[] {
    return Object.entries(u?.secciones || {}).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k)
}

export function hoyMadrid(ahora = new Date()): string {
    return ahora.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
}

export function sumarDiasISO(fecha: string, dias: number): string {
    const d = new Date(fecha + 'T12:00:00Z')
    d.setUTCDate(d.getUTCDate() + dias)
    return d.toISOString().slice(0, 10)
}

export function diasEntre(desde: string, hasta: string): number {
    return Math.round((new Date(hasta + 'T12:00:00Z').getTime() - new Date(desde + 'T12:00:00Z').getTime()) / 86_400_000)
}

/** Prueba nueva que empieza hoy: 14 días contando hoy. */
export function nuevaPrueba(app: string, hoy = hoyMadrid()): Prueba {
    return { desde: hoy, hasta: sumarDiasISO(hoy, DIAS_PRUEBA - 1), gasto: 0, app, correos: [] }
}

/** Lee la prueba de app_metadata (o null si el usuario no es de prueba). */
export function leerPrueba(appMetadata: unknown): Prueba | null {
    const p = (appMetadata as { prueba?: Prueba } | null | undefined)?.prueba
    if (!p || typeof p !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(p.hasta || '') || !/^\d{4}-\d{2}-\d{2}$/.test(p.desde || '')) return null
    return p as Prueba
}

export function pruebaCaducada(p: Prueba, hoy = hoyMadrid()): boolean {
    return hoy > p.hasta
}

/** Días que le quedan contando hoy (14 el día del alta, 1 el último día, 0 si terminó). */
export function diasRestantes(p: Prueba, hoy = hoyMadrid()): number {
    return Math.max(0, diasEntre(hoy, p.hasta) + 1)
}

/** ¿Ha llegado al tope interno de IA? (el tope vive solo en el servidor: prueba/servidor.ts) */
export function topeIAAlcanzado(p: Prueba, tope: number): boolean {
    return (Number(p.gasto) || 0) >= tope
}

/** Mensaje cuando se para la IA: sin cifras ni dinero, invita a la videollamada. */
export const MENSAJE_IA_PRUEBA =
    'En la prueba gratis la lectura con IA tiene un uso limitado y ya lo has aprovechado. ' +
    'Todo lo demás sigue funcionando. Si quieres seguir usando la IA, pide una videollamada y te la dejamos activada con tus datos.'

export const MENSAJE_PRUEBA_TERMINADA =
    'Tu prueba gratis ha terminado. Pide una videollamada y lo dejamos montado con tus datos.'

/** Día de correo de ayuda que toca hoy (o null). Nunca repite uno enviado ni manda varios atrasados. */
export function correoQueToca(p: Prueba, hoy = hoyMadrid()): number | null {
    const dia = diasEntre(p.desde, hoy)
    if (pruebaCaducada(p, hoy)) return null
    const enviados = new Set(p.correos || [])
    return (DIAS_CORREO as readonly number[]).includes(dia) && !enviados.has(dia) ? dia : null
}

/** Limpia y valida los datos del formulario público. Devuelve el error o los datos. */
export interface AltaPrueba {
    nombre: string
    empresa: string
    sector: string
    email: string
    movil: string
    app: 'gestion' | 'documentos'
    origen: string
}

export const SECTORES = [
    'Mecanizado / calderería / metal',
    'Instalaciones (electricidad, fontanería, clima)',
    'Taller de vehículos o maquinaria',
    'Fabricación / industria',
    'Distribución / ferretería / suministros',
    'Construcción y reformas',
    'Otro',
] as const

export function validarAlta(d: Record<string, unknown>): { ok: true; datos: AltaPrueba } | { ok: false; error: string } {
    const t = (v: unknown, max = 120) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
    const nombre = t(d.nombre, 80)
    const empresa = t(d.empresa, 120)
    const sector = t(d.sector, 80)
    const email = t(d.email, 160).toLowerCase()
    const movil = t(d.movil, 20).replace(/[^\d+ ]/g, '').trim()
    const app = d.app === 'documentos' ? 'documentos' : 'gestion'
    const origen = t(d.origen, 80) || 'directo'
    if (nombre.length < 2) return { ok: false, error: 'Escribe tu nombre.' }
    if (empresa.length < 2) return { ok: false, error: 'Escribe el nombre de tu empresa.' }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: 'El correo no parece válido.' }
    if (movil.replace(/\D/g, '').length < 9) return { ok: false, error: 'Escribe un móvil de contacto (9 cifras).' }
    if (d.privacidad !== true && d.privacidad !== 'on' && d.privacidad !== 'true') return { ok: false, error: 'Tienes que aceptar la política de privacidad.' }
    return { ok: true, datos: { nombre, empresa, sector: sector || 'Otro', email, movil, app, origen } }
}

/** Antispam: campo trampa relleno o formulario enviado en menos de 3 s. */
export function pareceBot(d: Record<string, unknown>, ahora = Date.now()): boolean {
    if (String(d.web ?? '').trim()) return true
    const t = Number(d.t)
    return !Number.isFinite(t) || ahora - t < 3000 || ahora - t > 24 * 3600 * 1000
}
