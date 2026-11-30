import { test } from 'node:test'
import assert from 'node:assert/strict'
import { opcionesModelo } from './modelo.ts'

test('gpt-5.x para leer documentos: razonamiento bajo y margen de salida', () => {
    assert.deepEqual(opcionesModelo('gpt-5.4-mini', { maxTokens: 1000 }), { reasoning_effort: 'low', max_completion_tokens: 4000 })
    assert.deepEqual(opcionesModelo('gpt-5.4-mini'), { reasoning_effort: 'low' })
})

test('gpt-5.x con herramientas (asistente): sin razonamiento y con temperatura', () => {
    assert.deepEqual(opcionesModelo('gpt-5.4-mini', { temperatura: 0.2, esfuerzo: 'none' }), { reasoning_effort: 'none', temperature: 0.2 })
})

test('gpt-5.x con razonamiento nunca manda temperature ni max_tokens', () => {
    const o = opcionesModelo('gpt-5.4', { temperatura: 0.2, maxTokens: 500 })
    assert.equal('temperature' in o, false)
    assert.equal('max_tokens' in o, false)
})

test('gpt-4o y anteriores: parámetros de siempre', () => {
    assert.deepEqual(opcionesModelo('gpt-4o', { temperatura: 0.2, maxTokens: 1000 }), { temperature: 0.2, max_tokens: 1000 })
    assert.deepEqual(opcionesModelo('gpt-4o-mini'), {})
})
