import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { esAdminPruebas, listarPruebas, type FilaPanel } from '@/lib/prueba/servidor'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Control de pruebas · IndunexIA', robots: { index: false, follow: false } }

const NOMBRES: Record<string, string> = { inicio: 'Inicio', facturas: 'Facturas', presupuestos: 'Presupuestos', albaranes: 'Albaranes', gastos: 'Gastos', documentos: 'Documentos', contactos: 'Clientes', cobros: 'Cobros', informes: 'Informes', catalogo: 'Catálogo', proveedores: 'Proveedores', agenda: 'Agenda', fiscal: 'Fiscal', ajustes: 'Ajustes' }
const fecha = (iso?: string) => iso ? new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
const dia = (iso?: string) => iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—'

/** Temperatura del contacto: lo que más ayuda a decidir a quién llamar. */
function interes(f: FilaPanel): { txt: string; cls: string } {
    const dias = f.prueba.uso?.dias?.length || 0
    const creados = Object.values(f.creados).reduce((a, b) => a + b, 0)
    if (f.prueba.uso?.instalada || dias >= 4 || creados >= 5) return { txt: '🔥 Caliente', cls: 'bg-red-100 text-red-700' }
    if (dias >= 2 || creados >= 1) return { txt: '🙂 Interesado', cls: 'bg-amber-100 text-amber-700' }
    if (dias === 1) return { txt: '👀 Ha mirado', cls: 'bg-sky-100 text-sky-700' }
    return { txt: '😴 Sin entrar', cls: 'bg-slate-100 text-slate-600' }
}

export default async function PanelPruebas() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect('/login?next=/prueba/panel')
    if (!esAdminPruebas(user.email, user.app_metadata)) {
        return <div className="min-h-screen flex items-center justify-center p-6 text-center text-slate-600">Este panel es solo para el responsable de las pruebas.</div>
    }
    const filas = await listarPruebas()
    const activas = filas.filter(f => f.estado === 'activa')
    const kpis = [
        ['Pruebas', filas.length], ['Activas', activas.length],
        ['App instalada', filas.filter(f => f.prueba.uso?.instalada).length],
        ['Han vuelto (2+ días)', filas.filter(f => (f.prueba.uso?.dias?.length || 0) >= 2).length],
        ['Sin entrar', filas.filter(f => !f.prueba.uso?.dias?.length).length],
    ] as const

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900 p-4 md:p-8">
            <div className="max-w-7xl mx-auto">
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h1 className="text-2xl md:text-3xl font-black">Control de pruebas gratis</h1>
                        <p className="text-slate-500 text-sm">Quién se apunta, si instala la app, qué días entra y qué usa. Solo lo ves tú.</p>
                    </div>
                    <a href="/prueba/panel/csv" className="rounded-xl degradado text-white font-bold px-4 py-2 text-sm">Descargar Excel (CSV)</a>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-6">
                    {kpis.map(([k, v]) => (
                        <div key={k} className="rounded-2xl bg-white border p-4"><div className="text-xs font-bold uppercase tracking-wide text-slate-500">{k}</div><div className="text-3xl font-black mt-1">{v}</div></div>
                    ))}
                </div>

                {!filas.length && <p className="mt-10 text-center text-slate-500">Todavía no se ha apuntado nadie.</p>}

                <div className="mt-6 grid gap-3">
                    {filas.map(f => {
                        const p = f.prueba, u = p.uso, it = interes(f)
                        const creados = Object.entries(f.creados).filter(([, n]) => n > 0)
                        return (
                            <div key={f.userId} className="rounded-2xl bg-white border p-4 md:p-5">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-black text-lg">{p.ficha?.nombre || f.email}</span>
                                    <span className="text-slate-500">· {p.ficha?.empresa || '—'}</span>
                                    <span className={`text-xs font-bold rounded-full px-2 py-0.5 ${it.cls}`}>{it.txt}</span>
                                    <span className={`text-xs font-bold rounded-full px-2 py-0.5 ${f.estado === 'activa' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>{f.estado === 'activa' ? `Le quedan ${f.diasRestantes} días` : 'Terminada'}</span>
                                    {u?.instalada && <span className="text-xs font-bold rounded-full px-2 py-0.5 bg-violet-100 text-violet-700">📲 App instalada el {dia(u.instalada)}</span>}
                                </div>
                                <div className="mt-2 grid md:grid-cols-4 gap-x-6 gap-y-1 text-sm">
                                    <div><span className="text-slate-500">Sector:</span> {p.ficha?.sector || '—'}</div>
                                    <div><span className="text-slate-500">Probando:</span> {p.app === 'documentos' ? 'Documentos' : 'Gestión'}</div>
                                    <div><span className="text-slate-500">Vino de:</span> {p.ficha?.origen || '—'}</div>
                                    <div><span className="text-slate-500">Alta:</span> {dia(p.desde)}</div>
                                    <div><span className="text-slate-500">Días que ha entrado:</span> <b>{u?.dias?.length || 0}</b></div>
                                    <div><span className="text-slate-500">Pantallas abiertas:</span> {u?.visitas || 0}</div>
                                    <div><span className="text-slate-500">Última vez:</span> {fecha(u?.ultima)}</div>
                                    <div><span className="text-slate-500">Desde:</span> {u?.dispositivo === 'app' ? 'la app' : u?.dispositivo === 'movil' ? 'el móvil' : u?.dispositivo === 'ordenador' ? 'el ordenador' : '—'}</div>
                                    <div className="md:col-span-2"><span className="text-slate-500">Lo que más usa:</span> {f.top.length ? f.top.map(s => NOMBRES[s] || s).join(', ') : '—'}</div>
                                    <div className="md:col-span-2"><span className="text-slate-500">Ha creado:</span> {creados.length ? creados.map(([t, n]) => `${n} ${t}`).join(', ') : 'nada todavía'}</div>
                                    <div><span className="text-slate-500">IA usada:</span> {(Number(p.gasto) || 0).toFixed(2)} €</div>
                                </div>
                                <div className="mt-3 flex flex-wrap gap-2 text-sm">
                                    {p.ficha?.movil && <a className="rounded-lg border px-3 py-1.5 font-bold" href={`tel:${p.ficha.movil.replace(/\s/g, '')}`}>📞 {p.ficha.movil}</a>}
                                    {p.ficha?.movil && <a className="rounded-lg border px-3 py-1.5 font-bold" href={`https://wa.me/34${p.ficha.movil.replace(/\D/g, '').slice(-9)}`} target="_blank" rel="noopener noreferrer">💬 WhatsApp</a>}
                                    <a className="rounded-lg border px-3 py-1.5 font-bold" href={`mailto:${f.email}`}>✉️ {f.email}</a>
                                </div>
                            </div>
                        )
                    })}
                </div>
            </div>
        </div>
    )
}
