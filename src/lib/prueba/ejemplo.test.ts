import { test } from 'node:test'
import assert from 'node:assert/strict'
import { datosEjemplo, ORDEN_EJEMPLO } from './ejemplo.ts'

test('pocos datos y todos de la empresa de prueba', () => {
    const d = datosEjemplo('EMP', '2027-01-07')
    const total = ORDEN_EJEMPLO.reduce((a, t) => a + d[t].length, 0)
    assert.ok(total <= 20, `demasiados datos: ${total}`)
    for (const t of ORDEN_EJEMPLO) for (const f of d[t]) assert.equal(f.empresa_id, 'EMP')
})

test('nada de empresas reales: nombres ficticios, CIF de muestra y correos @ejemplo.com', () => {
    const d = datosEjemplo('EMP', '2027-01-07')
    const texto = JSON.stringify(d)
    assert.doesNotMatch(texto, /orozco|metal\s*mec/i)
    for (const c of [...d.contactos, ...d.proveedores]) {
        assert.match(String(c.cif), /^[AB]000000\d\d$/)
        assert.match(String(c.razon_social), /Ejemplo|Demo|Muestra|Ficticios/)
        if (c.email) assert.match(String(c.email), /@ejemplo\.com$/)
    }
})

test('enlaces coherentes y totales que cuadran', () => {
    const d = datosEjemplo('EMP', '2027-01-07')
    const ids = new Set(d.contactos.map(c => c.id))
    for (const doc of [...d.presupuestos, ...d.albaranes, ...d.facturas]) {
        assert.ok(ids.has(doc.cliente_id))
        assert.equal(Math.round(((doc.base_imponible as number) + (doc.iva_importe as number)) * 100) / 100, doc.total)
    }
    assert.equal(d.albaranes[0].presupuesto_id, d.presupuestos[1].id)
    assert.ok(String(d.facturas[0].fecha_vencimiento) < '2027-01-07', 'debe haber una factura vencida para ver cobros')
    assert.equal(d.presupuestos[0].numero, 'PREP-1-2027')
})
