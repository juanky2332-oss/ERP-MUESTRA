import { test } from 'node:test'
import assert from 'node:assert/strict'
import { soloCliente, totalesCobro } from './por-cliente.ts'

const f = (c: string, p: number) => ({ cliente_razon_social: c, info: { pendiente: p } })
// Caso real del 11-12-2026: DEMO 1 tiene 3 vencidas, DEMO 3 una más.
const vencidas = [f('CLIENTE DEMO 3, S.L.', 254.1), f('CLIENTE DEMO 1, S.L.', 430.84), f('CLIENTE DEMO 1, S.L.', 940.17), f('CLIENTE DEMO 1, S.L.', 1835.19)]
const pendientes = [...vencidas, f('CLIENTE DEMO 1, S.L.', 105.88), f('CLIENTE DEMO 3, S.L.', 359.85)]

test('el resumen de un cliente solo cuenta sus facturas', () => {
    const t = totalesCobro(soloCliente(pendientes, 'cliente demo 1'), soloCliente(vencidas, 'cliente demo 1'))
    assert.equal(t.numVencidas, 3)
    assert.equal(t.vencido, 3206.2)
    assert.equal(t.pendiente, 3312.08)
})

test('sin cliente: todos', () => {
    const t = totalesCobro(soloCliente(pendientes, ''), soloCliente(vencidas, null))
    assert.equal(t.numVencidas, 4)
    assert.equal(t.vencido, 3460.3)
})
