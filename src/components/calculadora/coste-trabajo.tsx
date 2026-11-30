'use client'

import { useEffect, useMemo, useState } from 'react'
import { FileText, Loader2, Package, Plus, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ClientCombobox } from '@/components/contacts/client-combobox'
import { formatCurrency } from '@/lib/utils'
import { calcularTrabajo, descripcionTrabajo, lineasPresupuesto, type EntradaTrabajo, type ModoPresupuesto } from '@/lib/calculadora/trabajo'

// Mientras se escribe, los números van como texto (para poder poner «2,5»)
type Num = string | number
type LMat = { id: string; concepto: string; cantidad: Num; precio: Num }
type LHor = { id: string; concepto: string; horas: Num; tarifa: Num }
type LOtro = { id: string; concepto: string; importe: Num }
import { guardarCalculo, guardarTarifasYParametros } from '@/actions/calculadora'

const num = (v: string | number) => { const x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) ? x : 0 }
const uid = () => Math.random().toString(36).slice(2, 9)

type Tarifa = { concepto: string; tarifa: number }
const TARIFAS_DEFECTO: Tarifa[] = [{ concepto: 'Oficial', tarifa: 38 }, { concepto: 'Ayudante', tarifa: 26 }]

/**
 * Coste de cualquier trabajo o servicio: material + horas + otros costes y tu margen.
 * Lo que la web vende como «Calculadora de costes». Guarda en el mismo historial
 * que la calculadora de piezas y crea el presupuesto con la misma acción.
 */
export function CosteTrabajo({ datos, cargarEntrada, onGuardado }: { datos: any; cargarEntrada?: EntradaTrabajo | null; onGuardado: () => void }) {
    const parametros = datos?.config?.parametros || {}
    const tarifasGuardadas: Tarifa[] = Array.isArray(parametros.trabajo_tarifas) && parametros.trabajo_tarifas.length ? parametros.trabajo_tarifas : TARIFAS_DEFECTO

    const [nombre, setNombre] = useState('Reparación')
    const [unidades, setUnidades] = useState('1')
    const [materiales, setMateriales] = useState<LMat[]>([{ id: uid(), concepto: '', cantidad: 1, precio: 0 }])
    const [horas, setHoras] = useState<LHor[]>(() => [{ id: uid(), concepto: tarifasGuardadas[0].concepto, horas: 1, tarifa: tarifasGuardadas[0].tarifa }])
    const [otros, setOtros] = useState<LOtro[]>([])
    const [margen, setMargen] = useState(String(parametros.trabajo_margen ?? parametros.margen ?? 30))
    const [iva, setIva] = useState('21')
    const [descManual, setDescManual] = useState<string | null>(null)
    const [dialogo, setDialogo] = useState(false)
    const [clienteId, setClienteId] = useState('')
    const [guardando, setGuardando] = useState(false)
    // Cómo sale en el presupuesto: todo en una línea o cada cosa en la suya (se recuerda la elección)
    const [modoDoc, setModoDoc] = useState<ModoPresupuesto>('unificado')
    useEffect(() => { try { const m = localStorage.getItem('erp-calc-modo'); if (m === 'desglosado' || m === 'unificado') setModoDoc(m) } catch { /* nada */ } }, [])
    const elegirModo = (m: ModoPresupuesto) => { setModoDoc(m); try { localStorage.setItem('erp-calc-modo', m) } catch { /* nada */ } }

    useEffect(() => {
        if (!cargarEntrada) return
        setNombre(cargarEntrada.nombre || 'Trabajo'); setUnidades(String(cargarEntrada.unidades || 1))
        setMateriales(cargarEntrada.materiales || []); setHoras(cargarEntrada.horas || []); setOtros(cargarEntrada.otros || [])
        setMargen(String(cargarEntrada.margen ?? 30)); setDescManual(null)
    }, [cargarEntrada])

    const entrada: EntradaTrabajo = useMemo(() => ({
        modo: 'trabajo', nombre, unidades: Math.max(1, Math.round(num(unidades)) || 1), margen: num(margen),
        materiales: materiales.map(m => ({ ...m, cantidad: num(m.cantidad), precio: num(m.precio) })),
        horas: horas.map(h => ({ ...h, horas: num(h.horas), tarifa: num(h.tarifa) })),
        otros: otros.map(o => ({ ...o, importe: num(o.importe) })),
    }), [nombre, unidades, materiales, horas, otros, margen])
    const r = useMemo(() => calcularTrabajo(entrada), [entrada])
    const descripcion = descManual ?? descripcionTrabajo(entrada)
    const doc = useMemo(() => lineasPresupuesto(entrada, modoDoc, descripcion), [entrada, modoDoc, descripcion])
    const totalConIva = doc.base * (1 + num(iva) / 100)

    const guardar = async (modo: 'historial' | 'presupuesto' | 'catalogo') => {
        if (r.coste <= 0) return toast.error('Añade algún material, horas u otro coste.')
        if (modo === 'presupuesto' && !clienteId) return toast.error('Elige un cliente.')
        setGuardando(true)
        const res = await guardarCalculo({
            nombre, entrada, resultado: { ...r, costeUnidad: r.costeUnidad }, precioUnidad: r.precioUnidad, cantidad: entrada.unidades,
            descripcionLinea: descripcion,
            crearPresupuesto: modo === 'presupuesto' ? { clienteId, ivaPct: num(iva), ...(modoDoc === 'desglosado' ? { lineas: doc.lineas, titulo: nombre } : {}) } : null,
            anadirCatalogo: modo === 'catalogo',
        })
        setGuardando(false)
        if (!res.success) return toast.error(res.error)
        if (res.presupuesto) toast.success(`Presupuesto ${res.presupuesto.numero} creado en borrador`, { action: { label: 'Ver', onClick: () => (window.location.href = '/presupuestos') } })
        else toast.success(modo === 'catalogo' ? 'Añadido al catálogo' : 'Cálculo guardado')
        setDialogo(false); onGuardado()
    }

    const guardarTarifas = async () => {
        const lista = entrada.horas.filter(h => h.concepto.trim() && h.tarifa > 0).map(h => ({ concepto: h.concepto.trim(), tarifa: h.tarifa }))
        if (!lista.length) return toast.error('Pon al menos una tarifa por hora')
        const res = await guardarTarifasYParametros(datos?.config?.tarifas || {}, { ...parametros, trabajo_tarifas: lista, trabajo_margen: num(margen) })
        if (!res.success) return toast.error(res.error)
        toast.success('Tarifas y margen guardados como tus valores por defecto'); onGuardado()
    }

    return (
        <div className="grid xl:grid-cols-[1fr_400px] gap-5 items-start">
            <div className="space-y-4">
                <section className="rounded-2xl border bg-card p-4 md:p-5 space-y-3">
                    <h2 className="font-extrabold">1 · Trabajo o servicio</h2>
                    <div className="grid sm:grid-cols-[1fr_120px] gap-3">
                        <div><Label className="text-xs text-muted-foreground">Qué vas a hacer</Label><Input value={nombre} onChange={e => setNombre(e.target.value)} className="mt-1" placeholder="Reparación de bomba, montaje de puerta, mantenimiento…" /></div>
                        <div><Label className="text-xs text-muted-foreground">Unidades</Label><Input inputMode="numeric" value={unidades} onChange={e => setUnidades(e.target.value)} className="mt-1 tabular-nums" /></div>
                    </div>
                </section>

                <section className="rounded-2xl border bg-card p-4 md:p-5 space-y-3">
                    <div className="flex items-center justify-between"><h2 className="font-extrabold">2 · Material y recambios</h2><Button size="sm" variant="outline" onClick={() => setMateriales(m => [...m, { id: uid(), concepto: '', cantidad: 1, precio: 0 }])}><Plus className="h-4 w-4 mr-1" /> Material</Button></div>
                    {materiales.length === 0 && <p className="text-sm text-muted-foreground">Sin material.</p>}
                    {materiales.map((m, i) => (
                        <div key={m.id} className="grid grid-cols-[1fr_70px_90px_32px] gap-2 items-end">
                            <div>{i === 0 && <Label className="text-[11px] text-muted-foreground">Concepto</Label>}<Input value={m.concepto} onChange={e => setMateriales(l => l.map(x => x.id === m.id ? { ...x, concepto: e.target.value } : x))} placeholder="Kit de juntas" /></div>
                            <div>{i === 0 && <Label className="text-[11px] text-muted-foreground">Cant.</Label>}<Input inputMode="decimal" value={m.cantidad} onChange={e => setMateriales(l => l.map(x => x.id === m.id ? { ...x, cantidad: e.target.value } : x))} className="tabular-nums" /></div>
                            <div>{i === 0 && <Label className="text-[11px] text-muted-foreground">Coste €/ud</Label>}<Input inputMode="decimal" value={m.precio} onChange={e => setMateriales(l => l.map(x => x.id === m.id ? { ...x, precio: e.target.value } : x))} className="tabular-nums" /></div>
                            <Button variant="ghost" size="icon" aria-label="Quitar material" onClick={() => setMateriales(l => l.filter(x => x.id !== m.id))}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                    ))}
                </section>

                <section className="rounded-2xl border bg-card p-4 md:p-5 space-y-3">
                    <div className="flex flex-wrap gap-2 items-center justify-between">
                        <h2 className="font-extrabold">3 · Horas de taller o de obra</h2>
                        <div className="flex flex-wrap gap-1">
                            {tarifasGuardadas.map(t => (
                                <Button key={t.concepto} size="sm" variant="outline" onClick={() => setHoras(h => [...h, { id: uid(), concepto: t.concepto, horas: 1, tarifa: t.tarifa }])}><Plus className="h-3.5 w-3.5 mr-1" />{t.concepto} {t.tarifa} €/h</Button>
                            ))}
                        </div>
                    </div>
                    {horas.map((h, i) => (
                        <div key={h.id} className="grid grid-cols-[1fr_70px_90px_32px] gap-2 items-end">
                            <div>{i === 0 && <Label className="text-[11px] text-muted-foreground">Quién / máquina</Label>}<Input value={h.concepto} onChange={e => setHoras(l => l.map(x => x.id === h.id ? { ...x, concepto: e.target.value } : x))} /></div>
                            <div>{i === 0 && <Label className="text-[11px] text-muted-foreground">Horas</Label>}<Input inputMode="decimal" value={h.horas} onChange={e => setHoras(l => l.map(x => x.id === h.id ? { ...x, horas: e.target.value } : x))} className="tabular-nums" /></div>
                            <div>{i === 0 && <Label className="text-[11px] text-muted-foreground">Coste €/h</Label>}<Input inputMode="decimal" value={h.tarifa} onChange={e => setHoras(l => l.map(x => x.id === h.id ? { ...x, tarifa: e.target.value } : x))} className="tabular-nums" /></div>
                            <Button variant="ghost" size="icon" aria-label="Quitar horas" onClick={() => setHoras(l => l.filter(x => x.id !== h.id))}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                    ))}
                    {datos?.puedeEditar && <button className="text-xs font-semibold text-primary" onClick={guardarTarifas}>Guardar estas tarifas y el margen como mis valores por defecto</button>}
                </section>

                <section className="rounded-2xl border bg-card p-4 md:p-5 space-y-3">
                    <div className="flex items-center justify-between"><h2 className="font-extrabold">4 · Otros costes</h2><Button size="sm" variant="outline" onClick={() => setOtros(o => [...o, { id: uid(), concepto: 'Desplazamiento', importe: 0 }])}><Plus className="h-4 w-4 mr-1" /> Coste</Button></div>
                    {otros.length === 0 && <p className="text-sm text-muted-foreground">Desplazamiento, subcontratas, alquiler de máquina, portes…</p>}
                    {otros.map(o => (
                        <div key={o.id} className="grid grid-cols-[1fr_120px_32px] gap-2 items-end">
                            <Input value={o.concepto} onChange={e => setOtros(l => l.map(x => x.id === o.id ? { ...x, concepto: e.target.value } : x))} />
                            <Input inputMode="decimal" value={o.importe} onChange={e => setOtros(l => l.map(x => x.id === o.id ? { ...x, importe: e.target.value } : x))} className="tabular-nums" />
                            <Button variant="ghost" size="icon" aria-label="Quitar coste" onClick={() => setOtros(l => l.filter(x => x.id !== o.id))}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                    ))}
                </section>
            </div>

            <div className="space-y-4 xl:sticky xl:top-4">
                <div className="rounded-2xl border bg-card p-4 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                        <div><Label className="text-xs text-muted-foreground">Tu margen (% sobre coste)</Label><Input inputMode="decimal" value={margen} onChange={e => setMargen(e.target.value)} className="mt-1 font-semibold tabular-nums" data-testid="margen-trabajo" /></div>
                        <div><Label className="text-xs text-muted-foreground">IVA %</Label><Input inputMode="decimal" value={iva} onChange={e => setIva(e.target.value)} className="mt-1 tabular-nums" /></div>
                    </div>
                    <div className="border-t pt-3 space-y-1.5 text-sm">
                        <Fila t="Material" v={r.costeMaterial} />
                        <Fila t={`Horas (${r.horasTotales.toLocaleString('es-ES')} h)`} v={r.costeHoras} />
                        <Fila t="Otros costes" v={r.costeOtros} />
                        <Fila t="Lo que te cuesta" v={r.coste} fuerte />
                        <Fila t={`Margen ${margen}% (${r.margenSobreVenta.toLocaleString('es-ES')}% del precio)`} v={r.beneficio} />
                    </div>
                    <div className="rounded-xl bg-primary/10 p-4 flex justify-between items-end">
                        <div>
                            <p className="text-[11px] font-bold uppercase text-primary">Precio de venta (sin IVA)</p>
                            <p className="text-3xl font-black tabular-nums" data-testid="precio-trabajo">{formatCurrency(r.precio)}</p>
                            {entrada.unidades > 1 && <p className="text-xs text-muted-foreground">{formatCurrency(r.precioUnidad)} por unidad</p>}
                        </div>
                        <p className="text-xs text-muted-foreground text-right">con IVA<br /><b className="text-base text-foreground tabular-nums">{formatCurrency(totalConIva)}</b></p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        {datos?.puedePresupuestar && <Button onClick={() => setDialogo(true)} className="font-bold col-span-2"><FileText className="h-4 w-4 mr-1" /> Crear presupuesto</Button>}
                        <Button variant="outline" onClick={() => guardar('catalogo')} disabled={guardando}><Package className="h-4 w-4 mr-1" /> Al catálogo</Button>
                        <Button variant="outline" onClick={() => guardar('historial')} disabled={guardando}><Save className="h-4 w-4 mr-1" /> Guardar</Button>
                    </div>
                    <ModoYVista modo={modoDoc} onModo={elegirModo} lineas={doc.lineas} descripcion={descripcion} onDescripcion={setDescManual} manual={descManual !== null} onRestablecer={() => setDescManual(null)} />
                </div>
            </div>

            <Dialog open={dialogo} onOpenChange={v => !v && setDialogo(false)}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Crear presupuesto con este trabajo</DialogTitle>
                        <DialogDescription>Se crea en borrador; no se envía a nadie.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3">
                        <div><Label className="text-xs">Cliente</Label><div className="mt-1"><ClientCombobox value={clienteId} onChange={v => setClienteId(v)} /></div></div>
                        <ModoYVista modo={modoDoc} onModo={elegirModo} lineas={doc.lineas} descripcion={descripcion} onDescripcion={setDescManual} manual={descManual !== null} onRestablecer={() => setDescManual(null)} />
                        <div className="rounded-lg bg-muted p-3 text-sm">Base <b className="tabular-nums">{formatCurrency(doc.base)}</b> + IVA {iva}% = <b className="tabular-nums">{formatCurrency(totalConIva)}</b></div>
                        <div className="flex justify-end gap-2">
                            <Button variant="outline" onClick={() => setDialogo(false)}>Cancelar</Button>
                            <Button onClick={() => guardar('presupuesto')} disabled={guardando || !clienteId || (modoDoc === 'unificado' ? !descripcion.trim() : !doc.lineas.length)}>{guardando && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Crear presupuesto</Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    )
}

/** Elegir cómo sale en el presupuesto y ver exactamente las líneas que verá el cliente (sin costes ni margen). */
function ModoYVista({ modo, onModo, lineas, descripcion, onDescripcion, manual, onRestablecer }: {
    modo: ModoPresupuesto; onModo: (m: ModoPresupuesto) => void; lineas: { descripcion: string; cantidad: number; precio_unitario: number; importe: number }[]
    descripcion: string; onDescripcion: (t: string) => void; manual: boolean; onRestablecer: () => void
}) {
    return (
        <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Cómo sale en el presupuesto</Label>
            <div role="radiogroup" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
                {([['unificado', 'Todo en una línea'], ['desglosado', 'Desglosado']] as const).map(([m, t]) => (
                    <button key={m} type="button" role="radio" aria-checked={modo === m} onClick={() => onModo(m)} data-testid={`modo-${m}`}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all duration-200 ${modo === m ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{t}</button>
                ))}
            </div>
            {modo === 'unificado' ? (
                <div>
                    <div className="flex items-center justify-between">
                        <p className="text-[11px] text-muted-foreground">Texto de la línea (lo puedes cambiar)</p>
                        {manual && <button className="text-[11px] font-semibold text-primary" onClick={onRestablecer}>Restablecer</button>}
                    </div>
                    <Textarea value={descripcion} onChange={e => onDescripcion(e.target.value)} rows={4} className="mt-1 text-sm" />
                </div>
            ) : (
                <div className="rounded-xl border overflow-hidden" data-testid="vista-desglose">
                    <table className="w-full text-xs">
                        <thead className="bg-muted/60 text-muted-foreground">
                            <tr><th className="text-left font-semibold px-2.5 py-1.5">Concepto</th><th className="text-right font-semibold px-2 py-1.5">Cant.</th><th className="text-right font-semibold px-2 py-1.5">Precio</th><th className="text-right font-semibold px-2.5 py-1.5">Importe</th></tr>
                        </thead>
                        <tbody className="divide-y">
                            {lineas.length === 0 && <tr><td colSpan={4} className="px-2.5 py-3 text-center text-muted-foreground">Añade material, horas u otros costes.</td></tr>}
                            {lineas.map((l, i) => (
                                <tr key={i}>
                                    <td className="px-2.5 py-1.5">{l.descripcion}</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums">{l.cantidad.toLocaleString('es-ES')}</td>
                                    <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{formatCurrency(l.precio_unitario)}</td>
                                    <td className="px-2.5 py-1.5 text-right tabular-nums font-semibold whitespace-nowrap">{formatCurrency(l.importe)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <p className="px-2.5 py-1.5 text-[11px] text-muted-foreground bg-muted/30">Tu margen va repartido dentro de cada precio. El nombre del trabajo sale en las observaciones.</p>
                </div>
            )}
        </div>
    )
}

function Fila({ t, v, fuerte }: { t: string; v: number; fuerte?: boolean }) {
    return <div className={'flex justify-between gap-2' + (fuerte ? ' font-bold border-t pt-1.5' : '')}><span className="text-muted-foreground truncate">{t}</span><span className="tabular-nums">{formatCurrency(v)}</span></div>
}
