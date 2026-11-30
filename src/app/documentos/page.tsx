'use client'

// Módulo extra «Documentos» (IndunexIA Documentos dentro del ERP, 30-11-2026): facturas, tickets y albaranes de proveedor
// de golpe → leídos, comprobados, sin repetidos, a Gastos y archivados por carpetas; listado y ZIP para la gestoría.
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { FolderArchive, UploadCloud, AlertTriangle, CheckCircle2, Copy, Download, FolderDown, Trash2, Pencil, FileText, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Boton, Campo, Tarjeta, Insignia } from '@/components/plano-ia/ui'
import { getDocumentosIA, subirDocumentoIA, corregirDocumentoIA, marcarDocumentoListo, borrarDocumentoIA, guardarAjustesDocumentos, type DocVista } from '@/actions/documentos-ia'
import { TIPOS, eur, destino, MARCAS, type Datos, type Tipo, type Ajustes } from '@/lib/documentos-ia/orden'
import { soportado, carpetaGuardada, elegirCarpeta, permiso, guardarEn, zip } from '@/lib/documentos-ia/carpeta'

const LADO = 1600
const inputCls = 'w-full rounded-xl border border-borde bg-card px-3 py-2 text-sm focus:border-acento focus:outline-none'

/** Fotos grandes → JPG de 1.600 px (la IA lee igual y cuesta menos). PDF tal cual. */
async function preparar(f: File): Promise<File> {
    if (f.type === 'application/pdf' || !f.type.startsWith('image/')) return f
    const url = URL.createObjectURL(f)
    try {
        const img = await new Promise<HTMLImageElement>((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error(`No se puede abrir «${f.name}».`)); i.src = url })
        const esc = Math.min(1, LADO / Math.max(img.naturalWidth, img.naturalHeight))
        if (esc === 1 && f.size < 1.2 * 1024 * 1024 && /jpe?g|png|webp/.test(f.type)) return f
        const c = document.createElement('canvas')
        c.width = Math.round(img.naturalWidth * esc); c.height = Math.round(img.naturalHeight * esc)
        const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
        const blob = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.85))
        return new File([blob], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
    } finally { URL.revokeObjectURL(url) }
}

const trimestre = (f: string) => (/^\d{4}-\d{2}/.test(f) ? `${f.slice(0, 4)}-${Math.ceil(Number(f.slice(5, 7)) / 3)}T` : 'Sin fecha')
const csvCelda = (v: unknown) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
const num = (v: number | null) => (v == null ? '' : v.toFixed(2).replace('.', ','))

type Cola = { nombre: string; estado: 'esperando' | 'leyendo' | 'hecho' | 'error'; texto?: string }

export default function DocumentosPage() {
    const [docs, setDocs] = useState<DocVista[] | null>(null)
    const [ajustes, setAjustes] = useState<Ajustes>({})
    const [error, setError] = useState('')
    const [cola, setCola] = useState<Cola[]>([])
    const [filtroT, setFiltroT] = useState('todos')
    const [filtroE, setFiltroE] = useState<'todos' | 'revisar' | 'listo'>('todos')
    const [editando, setEditando] = useState<DocVista | null>(null)
    const [arrastrando, setArrastrando] = useState(false)
    const [exportando, setExportando] = useState(false)
    const [verAjustes, setVerAjustes] = useState(false)
    const input = useRef<HTMLInputElement>(null)
    // Solo en el navegador (si se mira al pintar en el servidor, la página no casa y falla al abrirla)
    const [puedeCarpeta, setPuedeCarpeta] = useState(false)
    useEffect(() => { setPuedeCarpeta(soportado()) }, [])

    const cargar = () => getDocumentosIA().then((r) => (r.success ? (setDocs(r.data.docs), setAjustes(r.data.ajustes)) : setError(r.error)))
    useEffect(() => { cargar() }, [])

    const trimestres = useMemo(() => [...new Set((docs || []).map((d) => trimestre(d.datos.fecha)))].sort().reverse(), [docs])
    const visibles = (docs || []).filter((d) => (filtroT === 'todos' || trimestre(d.datos.fecha) === filtroT) && (filtroE === 'todos' || d.estado === filtroE))
    const pendientes = (docs || []).filter((d) => d.estado === 'revisar').length
    const ocupado = cola.some((c) => c.estado === 'esperando' || c.estado === 'leyendo')

    /** De uno en uno (el servidor lee cada documento con una sola llamada a la IA). */
    const subir = async (files: File[]) => {
        const validos = files.filter((f) => /^(image\/|application\/pdf)/.test(f.type))
        if (!validos.length) return toast.error('Solo fotos (JPG, PNG, WEBP) o PDF.')
        if (validos.length > 40) return toast.error('Como mucho 40 documentos de golpe.')
        setCola(validos.map((f) => ({ nombre: f.name, estado: 'esperando' })))
        let nuevos = 0, repetidos = 0
        for (const [i, f] of validos.entries()) {
            setCola((c) => c.map((x, k) => (k === i ? { ...x, estado: 'leyendo' } : x)))
            try {
                const fd = new FormData()
                fd.append('archivo', await preparar(f))
                const r = await subirDocumentoIA(fd)
                if (!r.success) throw new Error(r.error)
                if (r.data.nuevo) nuevos++; else repetidos++
                const d = r.data.doc
                setDocs((l) => [d, ...(l || []).filter((x) => x.id !== d.id)])
                setCola((c) => c.map((x, k) => (k === i ? { ...x, estado: 'hecho', texto: r.data.nuevo ? `${TIPOS[d.datos.tipo].nombre} · ${d.datos.proveedor || 'sin proveedor'} · ${eur(d.datos.total)}` : 'Ya estaba archivado (mismo archivo)' } : x)))
            } catch (e) {
                setCola((c) => c.map((x, k) => (k === i ? { ...x, estado: 'error', texto: (e as Error).message } : x)))
            }
        }
        toast.success(`${nuevos} documento(s) archivados${repetidos ? `, ${repetidos} ya estaban` : ''}.`)
    }

    const guardarCorreccion = async (d: DocVista, cambios: Partial<Datos>) => {
        const r = await corregirDocumentoIA(d.id, cambios)
        if (!r.success) return toast.error(r.error)
        setDocs((l) => (l || []).map((x) => (x.id === d.id ? r.data : x)))
        setEditando(null)
        toast.success(r.data.avisos.length ? 'Guardado; aún tiene avisos.' : 'Guardado y comprobado.')
    }
    const darPorBueno = async (d: DocVista) => {
        const r = await marcarDocumentoListo(d.id)
        if (!r.success) return toast.error(r.error)
        setDocs((l) => (l || []).map((x) => (x.id === d.id ? { ...x, estado: 'listo' } : x)))
    }
    const borrar = async (d: DocVista) => {
        if (!confirm(`¿Quitar «${d.nombre}» del archivo?${d.gasto_numero ? ` Su gasto ${d.gasto_numero}, si sigue sin revisar, también se borra.` : ''}`)) return
        const r = await borrarDocumentoIA(d.id)
        if (!r.success) return toast.error(r.error)
        setDocs((l) => (l || []).filter((x) => x.id !== d.id))
    }

    /** Listado para la gestoría (se abre con Excel). */
    const listado = (lista: DocVista[]) => {
        const cab = ['Fecha', 'Tipo', 'Proveedor', 'CIF/NIF', 'Nº documento', 'Base', 'IVA', 'Retención', 'Total', 'Referencia', 'Gasto en el ERP', 'Archivo', 'Avisos']
        const filas = [...lista].sort((a, b) => a.datos.fecha.localeCompare(b.datos.fecha)).map((d) => [d.datos.fecha, TIPOS[d.datos.tipo].nombre, d.datos.proveedor, d.datos.cif, d.datos.numero, num(d.datos.base), num(d.datos.iva), num(d.datos.retencion), num(d.datos.total), d.datos.referencia, d.gasto_numero || '', [...d.carpeta, d.nombre].join('/'), [...d.avisos, d.repetido || ''].filter(Boolean).join(' · ')])
        return new Blob(['﻿' + [cab, ...filas].map((f) => f.map(csvCelda).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
    }
    const nombreLote = filtroT === 'todos' ? 'todos' : filtroT
    const descargar = (b: Blob, nombre: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
    const archivos = async (lista: DocVista[]) => Promise.all(lista.map(async (d) => ({ d, blob: await fetch(d.url).then((r) => { if (!r.ok) throw new Error(`No se ha podido bajar ${d.nombre}`); return r.blob() }) })))

    const exportarZip = async () => {
        if (!visibles.length) return toast.error('No hay documentos en este filtro.')
        setExportando(true)
        try {
            const bajados = await archivos(visibles)
            const z = await zip([...bajados.map(({ d, blob }) => ({ ruta: [...d.carpeta, d.nombre].join('/'), datos: blob })), { ruta: `Listado gestoria ${nombreLote}.csv`, datos: listado(visibles) }])
            descargar(z, `Documentos ${nombreLote}.zip`)
        } catch (e) { toast.error((e as Error).message) } finally { setExportando(false) }
    }
    const aCarpeta = async () => {
        if (!visibles.length) return toast.error('No hay documentos en este filtro.')
        setExportando(true)
        try {
            let raiz = await carpetaGuardada()
            if (!raiz || !(await permiso(raiz))) raiz = await elegirCarpeta()
            const bajados = await archivos(visibles)
            for (const { d, blob } of bajados) await guardarEn(raiz, d.carpeta, d.nombre, blob)
            await guardarEn(raiz, [], `Listado gestoria ${nombreLote}.csv`, listado(visibles))
            toast.success(`${bajados.length} documentos guardados en la carpeta «${raiz.name}», cada uno en su sitio.`)
        } catch (e) { if ((e as Error).name !== 'AbortError') toast.error((e as Error).message) } finally { setExportando(false) }
    }

    if (error) return <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">{error} <Link href="/ajustes" className="underline">Ir a Ajustes</Link></div>

    return (
        <div className="space-y-6 animate-in fade-in duration-300">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl md:text-3xl font-black tracking-tight flex items-center gap-2"><FolderArchive className="h-7 w-7 text-acento" /> Documentos de proveedores</h1>
                    <p className="text-muted-foreground mt-1 max-w-3xl">Haz fotos a las facturas, tickets y albaranes (o arrastra los PDF), <b>todos de golpe</b>. Se leen solos, se comprueban las cuentas y los repetidos, las facturas y tickets pasan a <Link href="/gastos" className="text-acento underline">Gastos</Link> y cada documento queda en su carpeta, con su nombre. A final de trimestre, el listado para tu gestor con un clic.</p>
                </div>
                <Boton onClick={() => setVerAjustes((v) => !v)}>Cómo se archiva</Boton>
            </div>

            {verAjustes && <AjustesArchivo ajustes={ajustes} alGuardar={(a) => { setAjustes(a); setVerAjustes(false) }} />}

            <div
                onDragOver={(e) => { e.preventDefault(); setArrastrando(true) }} onDragLeave={() => setArrastrando(false)}
                onDrop={(e) => { e.preventDefault(); setArrastrando(false); if (!ocupado) subir([...e.dataTransfer.files]) }}
                onClick={() => !ocupado && input.current?.click()}
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${arrastrando ? 'border-acento bg-acento-suave/50' : 'border-borde hover:border-acento/60 hover:bg-acento-suave/20'}`}
                data-testid="zona-documentos"
            >
                <input ref={input} type="file" accept="image/*,application/pdf" multiple capture={undefined} className="hidden" onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; subir(f) }} />
                <UploadCloud className="mx-auto h-10 w-10 text-acento" />
                <p className="mt-2 font-bold">{ocupado ? 'Leyendo documentos…' : 'Arrastra aquí las fotos o los PDF, o pulsa para elegirlos'}</p>
                <p className="text-sm text-muted-foreground">Hasta 40 a la vez. En el móvil puedes hacer las fotos directamente. Un mismo archivo nunca se lee dos veces.</p>
            </div>

            {cola.length > 0 && (
                <Tarjeta titulo={ocupado ? `Leyendo ${cola.filter((c) => c.estado === 'hecho' || c.estado === 'error').length + 1} de ${cola.length}…` : 'Hecho'} extra={!ocupado && <Boton pequeno tipo="fantasma" onClick={() => setCola([])}>Cerrar</Boton>}>
                    <ul className="space-y-1 text-sm">
                        {cola.map((c, i) => (
                            <li key={i} className="flex items-center gap-2">
                                {c.estado === 'leyendo' ? <Loader2 className="h-4 w-4 animate-spin text-acento" /> : c.estado === 'hecho' ? <CheckCircle2 className="h-4 w-4 text-bien" /> : c.estado === 'error' ? <AlertTriangle className="h-4 w-4 text-mal" /> : <span className="h-4 w-4 rounded-full border border-borde" />}
                                <span className="truncate font-medium">{c.nombre}</span>
                                {c.texto && <span className={`truncate ${c.estado === 'error' ? 'text-mal' : 'text-muted-foreground'}`}>— {c.texto}</span>}
                            </li>
                        ))}
                    </ul>
                </Tarjeta>
            )}

            <Tarjeta
                titulo={`Archivo${docs ? ` · ${docs.length} documentos` : ''}`}
                sub={pendientes ? `${pendientes} con algo que revisar (en amarillo).` : docs?.length ? 'Todo comprobado: cuentas, CIF y repetidos.' : undefined}
                extra={<div className="flex flex-wrap gap-2">
                    <select className={inputCls + ' !w-auto'} value={filtroT} onChange={(e) => setFiltroT(e.target.value)} aria-label="Trimestre">
                        <option value="todos">Todos los trimestres</option>
                        {trimestres.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <select className={inputCls + ' !w-auto'} value={filtroE} onChange={(e) => setFiltroE(e.target.value as typeof filtroE)} aria-label="Estado">
                        <option value="todos">Todos</option><option value="revisar">Con algo que revisar</option><option value="listo">Comprobados</option>
                    </select>
                </div>}
            >
                <div className="mb-3 flex flex-wrap gap-2">
                    <Boton tipo="primario" onClick={() => descargar(listado(visibles), `Listado gestoria ${nombreLote}.csv`)} disabled={!visibles.length}><FileText className="h-4 w-4" /> Listado para la gestoría</Boton>
                    <Boton onClick={exportarZip} disabled={exportando || !visibles.length}>{exportando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} ZIP con las carpetas</Boton>
                    {puedeCarpeta && <Boton onClick={aCarpeta} disabled={exportando || !visibles.length}><FolderDown className="h-4 w-4" /> Guardar en una carpeta de mi ordenador</Boton>}
                </div>
                {!docs ? <div className="h-40 animate-pulse rounded-xl bg-muted" /> : !visibles.length ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">Aún no hay documentos aquí. Sube el primero arriba.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground"><th className="py-2 pr-3">Fecha</th><th className="pr-3">Documento</th><th className="pr-3">Proveedor</th><th className="pr-3 text-right">Total</th><th className="pr-3">Carpeta</th><th className="pr-3">Estado</th><th /></tr></thead>
                            <tbody>
                                {visibles.map((d) => (
                                    <tr key={d.id} className={`border-t border-borde align-top ${d.estado === 'revisar' ? 'bg-aviso-suave/40' : ''}`}>
                                        <td className="py-2 pr-3 whitespace-nowrap">{d.datos.fecha ? d.datos.fecha.split('-').reverse().join('/') : '—'}</td>
                                        <td className="pr-3"><a href={d.url} target="_blank" className="font-medium text-acento hover:underline">{TIPOS[d.datos.tipo].nombre}{d.datos.numero ? ` ${d.datos.numero}` : ''}</a>{d.resumen && <div className="text-xs text-muted-foreground">{d.resumen}</div>}</td>
                                        <td className="pr-3">{d.datos.proveedor || '—'}<div className="text-xs text-muted-foreground">{d.datos.cif}</div></td>
                                        <td className="pr-3 text-right whitespace-nowrap font-semibold">{eur(d.datos.total)}{d.datos.iva != null && <div className="text-xs font-normal text-muted-foreground">IVA {eur(d.datos.iva)}</div>}</td>
                                        <td className="pr-3 text-xs text-muted-foreground">{d.carpeta.join(' / ')}{d.gasto_numero && <div><Link href="/gastos" className="text-acento hover:underline">Gasto {d.gasto_numero.split(' / ')[0]}</Link></div>}</td>
                                        <td className="pr-3">
                                            {d.repetido && <div className="mb-1 flex items-start gap-1 text-xs text-mal"><Copy className="mt-0.5 h-3.5 w-3.5 shrink-0" />{d.repetido}</div>}
                                            {d.avisos.map((a) => <div key={a} className="flex items-start gap-1 text-xs text-aviso"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{a}</div>)}
                                            {d.estado === 'listo' ? <Insignia tono="bien">Comprobado ✓</Insignia> : !d.avisos.length && !d.repetido ? <Insignia>Por revisar</Insignia> : null}
                                        </td>
                                        <td className="whitespace-nowrap">
                                            <div className="flex gap-1">
                                                <Boton pequeno tipo="fantasma" title="Corregir datos" onClick={() => setEditando(d)}><Pencil className="h-3.5 w-3.5" /></Boton>
                                                {d.estado === 'revisar' && <Boton pequeno tipo="fantasma" title="Dar por bueno" onClick={() => darPorBueno(d)}><CheckCircle2 className="h-3.5 w-3.5" /></Boton>}
                                                <Boton pequeno tipo="fantasma" title="Quitar del archivo" onClick={() => borrar(d)}><Trash2 className="h-3.5 w-3.5" /></Boton>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Tarjeta>

            {editando && <Editar d={editando} ajustes={ajustes} cerrar={() => setEditando(null)} guardar={(c) => guardarCorreccion(editando, c)} />}
        </div>
    )
}

function Editar({ d, ajustes, cerrar, guardar }: { d: DocVista; ajustes: Ajustes; cerrar: () => void; guardar: (c: Partial<Datos>) => void }) {
    const [f, setF] = useState<Datos>(d.datos)
    const [guardando, setGuardando] = useState(false)
    const n = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))
    const dest = destino(f, ajustes, d.nombre.split('.').pop() || '')
    return (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
            <div role="dialog" aria-label="Corregir documento" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-card p-5 shadow-2xl sm:rounded-2xl">
                <div className="mb-3 flex items-center justify-between"><h3 className="text-lg font-bold">Corregir documento</h3><a href={d.url} target="_blank" className="text-sm text-acento underline">Ver el original</a></div>
                <div className="grid grid-cols-2 gap-3">
                    <Campo etiqueta="Tipo"><select className={inputCls} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as Tipo })}>{Object.entries(TIPOS).map(([k, t]) => <option key={k} value={k}>{t.nombre}</option>)}</select></Campo>
                    <Campo etiqueta="Fecha"><input type="date" className={inputCls} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></Campo>
                    <Campo etiqueta="Proveedor" className="col-span-2"><input className={inputCls} value={f.proveedor} onChange={(e) => setF({ ...f, proveedor: e.target.value })} /></Campo>
                    <Campo etiqueta="CIF/NIF"><input className={inputCls} value={f.cif} onChange={(e) => setF({ ...f, cif: e.target.value })} /></Campo>
                    <Campo etiqueta="Nº de documento"><input className={inputCls} value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} /></Campo>
                    <Campo etiqueta="Base"><input inputMode="decimal" className={inputCls} defaultValue={f.base ?? ''} onChange={(e) => setF({ ...f, base: n(e.target.value) })} /></Campo>
                    <Campo etiqueta="IVA (cuota)"><input inputMode="decimal" className={inputCls} defaultValue={f.iva ?? ''} onChange={(e) => setF({ ...f, iva: n(e.target.value) })} /></Campo>
                    <Campo etiqueta="Retención IRPF"><input inputMode="decimal" className={inputCls} defaultValue={f.retencion ?? ''} onChange={(e) => setF({ ...f, retencion: n(e.target.value) })} /></Campo>
                    <Campo etiqueta="Total"><input inputMode="decimal" className={inputCls} defaultValue={f.total ?? ''} onChange={(e) => setF({ ...f, total: n(e.target.value) })} /></Campo>
                    <Campo etiqueta="Referencia (pedido u obra)" className="col-span-2"><input className={inputCls} value={f.referencia} onChange={(e) => setF({ ...f, referencia: e.target.value })} /></Campo>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">Se guardará en: <b>{[...dest.carpeta, dest.nombre].join(' / ')}</b></p>
                <div className="mt-4 flex justify-end gap-2">
                    <Boton tipo="fantasma" onClick={cerrar}>Cancelar</Boton>
                    <Boton tipo="primario" disabled={guardando} onClick={async () => { setGuardando(true); await guardar(f); setGuardando(false) }}>{guardando && <Loader2 className="h-4 w-4 animate-spin" />}Guardar</Boton>
                </div>
            </div>
        </div>
    )
}

function AjustesArchivo({ ajustes, alGuardar }: { ajustes: Ajustes; alGuardar: (a: Ajustes) => void }) {
    const [a, setA] = useState<Ajustes>(ajustes)
    const ej: Datos = { tipo: 'factura', proveedor: 'Hierros del Sur, S.L.', cif: 'B30000000', numero: 'F-2026/118', fecha: '2026-11-14', vencimiento: '', referencia: '', base: 100, iva: 21, retencion: null, total: 121 }
    const dest = destino(ej, a, 'pdf')
    return (
        <Tarjeta titulo="Cómo se archiva cada documento" sub={`Marcas que puedes usar: ${MARCAS.join(' ')}`}>
            <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta="Carpetas"><input className={inputCls} value={a.carpeta || ''} onChange={(e) => setA({ ...a, carpeta: e.target.value })} /></Campo>
                <Campo etiqueta="Nombre del archivo"><input className={inputCls} value={a.nombre || ''} onChange={(e) => setA({ ...a, nombre: e.target.value })} /></Campo>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Ejemplo: <b>{[...dest.carpeta, dest.nombre].join(' / ')}</b></p>
            <div className="mt-3 flex justify-end"><Boton tipo="primario" onClick={async () => { const r = await guardarAjustesDocumentos(a); if (!r.success) return toast.error(r.error); toast.success('Guardado. Se aplica a los documentos nuevos y a los que corrijas.'); alGuardar(a) }}>Guardar</Boton></div>
        </Tarjeta>
    )
}
