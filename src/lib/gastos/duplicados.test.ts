import { test } from 'node:test'
import assert from 'node:assert/strict'
import { motivoDuplicado, numeroFacturaDe } from './duplicados-reglas.ts'

const base = { proveedor: 'Ferretería López, S.L.', proveedor_cif: 'B12345678', fecha: '2026-10-07', total: 62.4, numero: 'G-04-2026 / F-2026/118' }

test('mismo proveedor y nº de factura (aunque cambie el formato del número)', () => {
    assert.equal(motivoDuplicado({ ...base, numero_factura: 'F 2026-118', total: 99 }, base), 'mismo proveedor y nº de factura')
})
test('mismo proveedor (por nombre, sin CIF), fecha e importe', () => {
    assert.equal(motivoDuplicado({ proveedor: 'FERRETERIA LOPEZ SL', fecha: '2026-10-07T10:00:00', total: '62.40' }, { ...base, proveedor_cif: null }), 'mismo proveedor, fecha e importe')
})
test('mismo archivo, aunque la IA leyera distinto', () => {
    assert.equal(motivoDuplicado({ huella: 'abc', proveedor: 'Otro' }, { ...base, huella: 'abc' }), 'mismo archivo')
})
test('no es repetido: otro proveedor, otro importe u otra fecha', () => {
    assert.equal(motivoDuplicado({ ...base, proveedor_cif: 'B87654321', numero: null }, base), null)
    assert.equal(motivoDuplicado({ ...base, numero: null, total: 62.5 }, base), null)
    assert.equal(motivoDuplicado({ ...base, numero: null, fecha: '2026-10-08' }, base), null)
})
test('«S/N» no cuenta como número de factura', () => {
    assert.equal(numeroFacturaDe({ numero: 'G-01-2026 / S/N' }), '')
    assert.equal(motivoDuplicado({ ...base, numero: 'G-09 / S/N', fecha: '2026-11-01' }, { ...base, numero: 'G-01 / S/N' }), null)
})
test('con CIF distinto no se compara el nombre', () => {
    assert.equal(motivoDuplicado({ ...base, proveedor_cif: 'B99999999' }, base), null)
})
