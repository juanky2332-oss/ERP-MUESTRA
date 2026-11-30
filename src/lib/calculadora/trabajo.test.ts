import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calcularTrabajo, descripcionTrabajo } from './trabajo.ts'

test('trabajo: material + horas + otros + margen (cuenta a mano)', () => {
    const r = calcularTrabajo({
        unidades: 1, margen: 25,
        materiales: [{ id: 'a', concepto: 'Retén', cantidad: 4, precio: 3.5 }, { id: 'b', concepto: 'Aceite', cantidad: 2, precio: 12.4 }],
        horas: [{ id: 'h', concepto: 'Oficial', horas: 3.5, tarifa: 38 }, { id: 'h2', concepto: 'Ayudante', horas: 2, tarifa: 24 }],
        otros: [{ id: 'o', concepto: 'Desplazamiento', importe: 30 }],
    })
    assert.equal(r.costeMaterial, 38.8)       // 14 + 24,8
    assert.equal(r.costeHoras, 181)           // 133 + 48
    assert.equal(r.horasTotales, 5.5)
    assert.equal(r.costeOtros, 30)
    assert.equal(r.coste, 249.8)
    assert.equal(r.precio, 312.25)            // 249,8 × 1,25
    assert.equal(r.beneficio, 62.45)
    assert.equal(r.margenSobreVenta, 20)
})

test('trabajo: precio por unidad, negativos y vacíos no suman', () => {
    const r = calcularTrabajo({ unidades: 4, margen: 0, materiales: [{ id: 'a', concepto: 'x', cantidad: -2, precio: 10 }], horas: [{ id: 'h', concepto: 'h', horas: 2, tarifa: 50 }], otros: [] })
    assert.equal(r.coste, 100)
    assert.equal(r.precioUnidad, 25)
    const v = calcularTrabajo({ unidades: 0, margen: 30, materiales: [], horas: [], otros: [] })
    assert.equal(v.precio, 0); assert.equal(v.margenSobreVenta, 0)
})

test('trabajo: la descripción no enseña costes ni margen', () => {
    const d = descripcionTrabajo({ nombre: 'Reparación bomba hidráulica', materiales: [{ id: 'a', concepto: 'Kit juntas', cantidad: 1, precio: 80 }], horas: [{ id: 'h', concepto: 'Oficial', horas: 3, tarifa: 40 }] })
    assert.match(d, /Reparación bomba hidráulica/)
    assert.match(d, /Kit juntas/)
    assert.match(d, /Oficial 3 h/)
    assert.doesNotMatch(d, /80|40|€/)
})

test('presupuesto unificado: una línea, horas del mismo puesto juntas y sin costes', async () => {
    const { lineasPresupuesto } = await import('./trabajo.ts')
    const e = { modo: 'trabajo' as const, nombre: 'Reparación puerta entrada sede', unidades: 1, margen: 30,
        materiales: [{ id: 'a', concepto: 'Kit de juntas', cantidad: 1, precio: 20 }, { id: 'b', concepto: 'Pomos puerta', cantidad: 20, precio: 2 }],
        horas: [{ id: 'h1', concepto: 'Oficial', horas: 1, tarifa: 38 }, { id: 'h2', concepto: 'Oficial', horas: 1, tarifa: 38 }, { id: 'h3', concepto: 'Ayudante', horas: 1, tarifa: 26 }],
        otros: [] }
    const u = lineasPresupuesto(e, 'unificado')
    assert.equal(u.lineas.length, 1)
    assert.match(u.lineas[0].descripcion, /Oficial 2 h · Ayudante 1 h/)
    assert.equal(u.base, calcularTrabajo(e).precio)

    const d = lineasPresupuesto(e, 'desglosado')
    assert.deepEqual(d.lineas.map(l => [l.descripcion, l.cantidad, l.precio_unitario]), [
        ['Kit de juntas', 1, 26], ['Pomos puerta', 20, 2.6], ['Mano de obra · Oficial (horas)', 2, 49.4], ['Mano de obra · Ayudante (horas)', 1, 33.8],
    ])
    // el margen va dentro de cada precio: el total cuadra con el de la calculadora
    assert.equal(d.base, calcularTrabajo(e).precio)
})
