import { MENSAJE_PRUEBA_TERMINADA } from '@/lib/prueba/reglas'

export const metadata = { title: 'Tu prueba ha terminado · IndunexIA' }

export default function PruebaTerminada() {
    const videollamada = process.env.NEXT_PUBLIC_URL_VIDEOLLAMADA || 'https://transformaconia.com/contacto/?utm_source=erp&utm_medium=prueba'
    const contratar = process.env.NEXT_PUBLIC_URL_CONTRATAR || 'https://transformaconia.com/contacto/?utm_source=erp&utm_medium=prueba&utm_campaign=contratar&motivo=Quiero%20usar%20IndunexIA%20con%20mis%20datos'
    return (
        <div className="min-h-screen flex items-center justify-center p-4 bg-[#0b0614] relative overflow-hidden">
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(900px_500px_at_10%_-10%,rgba(224,92,255,.35),transparent_60%),radial-gradient(800px_500px_at_110%_10%,rgba(91,60,255,.30),transparent_60%)]" />
            <div className="w-full max-w-md relative text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/tuerqui/saluda.webp" alt="Tuerqui" className="mx-auto -mb-6 h-28 w-28 object-contain tuerqui-flota relative z-10" />
                <div className="rounded-3xl bg-white shadow-2xl shadow-black/40 p-8 pt-10">
                    <h1 className="text-2xl font-black text-slate-900">¡Gracias por probarlo!</h1>
                    <p className="text-slate-600 mt-3">{MENSAJE_PRUEBA_TERMINADA}</p>
                    <p className="text-slate-500 text-sm mt-2">Guardamos lo que hiciste durante 30 días.</p>
                    <div className="mt-6 flex flex-col gap-2">
                        <a href={contratar} className="rounded-xl degradado text-white font-bold px-6 py-3 shadow-[0_10px_26px_-8px_rgba(161,28,240,.7)]">Quiero usarlo con mis datos</a>
                        <a href={videollamada} className="rounded-xl border border-slate-200 text-slate-700 font-bold px-6 py-3">Antes, pedir videollamada</a>
                    </div>
                </div>
            </div>
        </div>
    )
}
