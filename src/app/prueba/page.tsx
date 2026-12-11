'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SECTORES, DIAS_PRUEBA } from '@/lib/prueba/reglas'
import { Check } from 'lucide-react'

const APPS = {
    gestion: {
        nombre: 'IndunexIA Gestión',
        frase: 'Presupuestos, albaranes, facturas, cobros y gastos en un solo sitio.',
        puntos: ['Del presupuesto a la factura con un clic', 'Cobros pendientes y vencidas de un vistazo', 'Tuerqui, tu asistente, te prepara documentos y correos'],
    },
    documentos: {
        nombre: 'IndunexIA Documentos',
        frase: 'Las facturas y tickets de proveedor se leen solos y quedan listos para la gestoría.',
        puntos: ['Foto o PDF: proveedor, CIF, base, IVA y total leídos', 'Avisa de repetidos y de cuentas que no cuadran', 'Carpetas por trimestre y ZIP para la gestoría'],
    },
} as const

function Formulario() {
    const sp = useSearchParams()
    const [app, setApp] = useState<'gestion' | 'documentos'>(sp.get('app') === 'documentos' ? 'documentos' : 'gestion')
    const [t, setT] = useState(0)
    const [enviando, setEnviando] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [hecho, setHecho] = useState<{ email: string; correoEnviado: boolean } | null>(null)
    useEffect(() => { setT(Date.now()) }, [])

    async function enviar(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault()
        setError(null)
        setEnviando(true)
        const f = new FormData(e.currentTarget)
        const datos: Record<string, unknown> = Object.fromEntries(f.entries())
        datos.privacidad = f.get('privacidad') === 'on'
        datos.app = app
        datos.t = t
        let ref = 'directo'
        try { if (document.referrer) ref = new URL(document.referrer).hostname } catch { }
        datos.origen = [sp.get('utm_source'), sp.get('utm_medium'), sp.get('utm_campaign')].filter(Boolean).join(' / ') || ref
        try {
            const r = await fetch('/api/prueba', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) })
            const j = await r.json()
            if (!j.ok) { setError(j.error || 'No se ha podido crear la prueba.'); return }
            if (j.bot) { setHecho({ email: String(datos.email || ''), correoEnviado: true }); return }
            // Entra directamente: sin esperar al correo.
            const { error: eLogin } = await createClient().auth.signInWithPassword({ email: j.email, password: j.password })
            if (eLogin) { setHecho({ email: j.email, correoEnviado: j.correoEnviado }); return }
            window.location.href = app === 'documentos' ? '/documentos?bienvenida=1' : '/?bienvenida=1'
        } catch {
            setError('Sin conexión. Inténtalo otra vez.')
        } finally {
            setEnviando(false)
        }
    }

    const a = APPS[app]
    return (
        <div className="min-h-screen bg-[#0b0614] text-white relative overflow-hidden">
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(900px_500px_at_10%_-10%,rgba(224,92,255,.35),transparent_60%),radial-gradient(800px_500px_at_110%_10%,rgba(91,60,255,.30),transparent_60%)]" />
            <div className="relative max-w-5xl mx-auto px-4 py-10 md:py-16 grid md:grid-cols-2 gap-10 items-center">
                <div>
                    <span className="inline-block rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-bold tracking-wide">🎁 Prueba gratis {DIAS_PRUEBA} días</span>
                    <h1 className="font-[family-name:var(--font-poppins)] text-3xl md:text-5xl font-extrabold leading-tight mt-4">
                        Pruébalo con <span className="texto-degradado">tu empresa</span>, no con una demo.
                    </h1>
                    <p className="text-white/70 mt-4 text-lg">{a.frase}</p>
                    <div className="flex gap-2 mt-6" role="tablist" aria-label="Qué quieres probar">
                        {(Object.keys(APPS) as (keyof typeof APPS)[]).map(k => (
                            <button key={k} type="button" role="tab" aria-selected={app === k} onClick={() => setApp(k)}
                                className={`rounded-xl px-4 py-2 text-sm font-bold border transition ${app === k ? 'degradado border-transparent shadow-[0_10px_26px_-8px_rgba(161,28,240,.7)]' : 'border-white/20 text-white/70 hover:text-white'}`}>
                                {APPS[k].nombre.replace('IndunexIA ', '')}
                            </button>
                        ))}
                    </div>
                    <ul className="mt-6 space-y-2">
                        {a.puntos.map(p => <li key={p} className="flex gap-2 text-white/85"><Check className="h-5 w-5 text-[#e05cff] shrink-0" />{p}</li>)}
                    </ul>
                    <p className="text-white/50 text-sm mt-6">Sin tarjeta · Sin instalar nada · Hecho en Murcia</p>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/tuerqui/senala.webp" alt="Tuerqui" className="hidden md:block h-36 w-36 object-contain mt-6 tuerqui-flota" />
                </div>

                <div className="rounded-3xl bg-white text-slate-900 shadow-2xl shadow-black/40 p-6 md:p-8">
                    {hecho ? (
                        <div className="text-center py-6">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src="/tuerqui/celebra.webp" alt="" className="h-28 w-28 mx-auto object-contain" />
                            <h2 className="text-2xl font-black mt-4">¡Tu prueba está lista!</h2>
                            <p className="text-slate-600 mt-2">{hecho.correoEnviado ? <>Te hemos mandado el acceso a <b>{hecho.email}</b>. Mira también en spam.</> : <>Te escribimos en un momento a <b>{hecho.email}</b> con tu acceso.</>}</p>
                            <a href="/login" className="inline-block mt-6 rounded-xl degradado text-white font-bold px-6 py-3">Entrar</a>
                        </div>
                    ) : (
                        <form onSubmit={enviar} className="space-y-4">
                            <div>
                                <h2 className="text-xl font-black">Empieza tu prueba de {a.nombre.replace('IndunexIA ', '')}</h2>
                                <p className="text-sm text-slate-500 mt-1">30 segundos. Entras al momento con datos de ejemplo.</p>
                            </div>
                            {error && <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 font-medium">{error}</div>}
                            <Campo id="nombre" label="Tu nombre" autoComplete="name" />
                            <Campo id="empresa" label="Empresa" autoComplete="organization" />
                            <div className="space-y-1.5">
                                <Label htmlFor="sector" className="text-xs font-bold uppercase tracking-widest text-slate-500">Sector</Label>
                                <select id="sector" name="sector" required defaultValue="" className="w-full h-11 rounded-xl border border-slate-200 bg-slate-50/50 px-3 text-sm">
                                    <option value="" disabled>Elige uno</option>
                                    {SECTORES.map(s => <option key={s}>{s}</option>)}
                                </select>
                            </div>
                            <Campo id="email" label="Email" type="email" autoComplete="email" />
                            <Campo id="movil" label="Móvil" type="tel" autoComplete="tel" placeholder="600 000 000" />
                            {/* Campo trampa para bots: las personas no lo ven */}
                            <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
                                <label htmlFor="web">Web</label><input id="web" name="web" tabIndex={-1} autoComplete="off" />
                            </div>
                            <label className="flex gap-2 items-start text-xs text-slate-600">
                                <input type="checkbox" name="privacidad" required className="mt-0.5" />
                                <span>He leído y acepto la <a href="https://transformaconia.com/privacidad/" target="_blank" rel="noopener noreferrer" className="underline">política de privacidad</a>. Usamos tus datos solo para darte acceso a la prueba y ayudarte con ella.</span>
                            </label>
                            <Button type="submit" disabled={enviando || !t} className="w-full h-12 rounded-xl font-bold text-base degradado text-white hover:brightness-110 shadow-[0_10px_26px_-8px_rgba(161,28,240,.7)]">
                                {enviando ? 'Preparando tu empresa…' : `Empezar mi prueba gratis`}
                            </Button>
                            <p className="text-center text-[11px] text-slate-400">¿Ya la tienes? <a href="/login" className="underline">Entra aquí</a></p>
                        </form>
                    )}
                </div>
            </div>
        </div>
    )
}

function Campo({ id, label, type = 'text', autoComplete, placeholder }: { id: string; label: string; type?: string; autoComplete?: string; placeholder?: string }) {
    return (
        <div className="space-y-1.5">
            <Label htmlFor={id} className="text-xs font-bold uppercase tracking-widest text-slate-500">{label}</Label>
            <Input id={id} name={id} type={type} required autoComplete={autoComplete} placeholder={placeholder} className="h-11 rounded-xl border-slate-200 bg-slate-50/50" />
        </div>
    )
}

export default function PaginaPrueba() {
    return <Suspense><Formulario /></Suspense>
}
