import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nuevaPrueba, diasRestantes, pruebaCaducada, topeIAAlcanzado, correoQueToca, leerPrueba, validarAlta, pareceBot, MENSAJE_IA_PRUEBA, MENSAJE_PRUEBA_TERMINADA } from './reglas.ts'

test('14 días contando el del alta', () => {
    const p = nuevaPrueba('gestion', '2027-01-07')
    assert.equal(p.hasta, '2027-01-20')
    assert.equal(diasRestantes(p, '2027-01-07'), 14)
    assert.equal(diasRestantes(p, '2027-01-20'), 1)
    assert.equal(pruebaCaducada(p, '2027-01-20'), false)
    assert.equal(pruebaCaducada(p, '2027-01-21'), true)
    assert.equal(diasRestantes(p, '2027-01-25'), 0)
})

test('cruza fin de mes y de año', () => {
    assert.equal(nuevaPrueba('gestion', '2026-12-25').hasta, '2027-01-07')
})

test('tope interno de IA: se para al llegar, no antes', () => {
    const p = nuevaPrueba('documentos', '2027-01-07')
    assert.equal(topeIAAlcanzado({ ...p, gasto: 0.4999 }, 0.5), false)
    assert.equal(topeIAAlcanzado({ ...p, gasto: 0.5 }, 0.5), true)
    assert.equal(topeIAAlcanzado({ ...p, gasto: undefined }, 0.5), false)
})

test('los mensajes al usuario nunca hablan de dinero ni del tope', () => {
    for (const m of [MENSAJE_IA_PRUEBA, MENSAJE_PRUEBA_TERMINADA]) {
        assert.doesNotMatch(m, /€|euro|c[eé]ntimo|0[,.]5|50|coste|gasto|dinero/i)
    }
})

test('correos de ayuda: días 1, 3, 7 y 12, sin repetir', () => {
    const p = nuevaPrueba('gestion', '2027-01-07')
    assert.equal(correoQueToca(p, '2027-01-07'), null)
    assert.equal(correoQueToca(p, '2027-01-08'), 1)
    assert.equal(correoQueToca({ ...p, correos: [1] }, '2027-01-08'), null)
    assert.equal(correoQueToca(p, '2027-01-09'), null)
    assert.equal(correoQueToca(p, '2027-01-10'), 3)
    assert.equal(correoQueToca(p, '2027-01-19'), 12)
    assert.equal(correoQueToca(p, '2027-01-22'), null)
})

test('leerPrueba ignora lo que no es una prueba válida', () => {
    assert.equal(leerPrueba(null), null)
    assert.equal(leerPrueba({}), null)
    assert.equal(leerPrueba({ prueba: { hasta: 'mañana' } }), null)
    assert.deepEqual(leerPrueba({ prueba: { desde: '2027-01-07', hasta: '2027-01-20' } }), { desde: '2027-01-07', hasta: '2027-01-20' })
})

test('validarAlta: limpia y exige lo mínimo', () => {
    const base = { nombre: ' Ana ', empresa: 'Talleres <b>Sur</b>', sector: 'Otro', email: 'ANA@Ejemplo.es', movil: '600 11 22 33', privacidad: true, app: 'documentos' }
    const r = validarAlta(base)
    assert.equal(r.ok, true)
    if (r.ok) {
        assert.equal(r.datos.nombre, 'Ana')
        assert.equal(r.datos.empresa.includes('<'), false)
        assert.equal(r.datos.email, 'ana@ejemplo.es')
        assert.equal(r.datos.app, 'documentos')
    }
    assert.equal(validarAlta({ ...base, privacidad: false }).ok, false)
    assert.equal(validarAlta({ ...base, email: 'ana@' }).ok, false)
    assert.equal(validarAlta({ ...base, movil: '123' }).ok, false)
    const otra = validarAlta({ ...base, app: 'lo-que-sea' })
    assert.equal(otra.ok && otra.datos.app, 'gestion')
})

test('antispam: trampa y rapidez', () => {
    const ahora = 1_000_000_000
    assert.equal(pareceBot({ web: 'x', t: ahora - 10000 }, ahora), true)
    assert.equal(pareceBot({ t: ahora - 1000 }, ahora), true)
    assert.equal(pareceBot({}, ahora), true)
    assert.equal(pareceBot({ t: ahora - 10000 }, ahora), false)
})

test('uso: días, visitas por sección, instalación y nada de ids en la ruta', async () => {
    const { registrarUso, seccionDe, seccionesTop } = await import('./reglas.ts')
    let p = nuevaPrueba('gestion', '2027-01-07')
    const d1 = new Date('2027-01-07T10:00:00Z'), d2 = new Date('2027-01-09T18:00:00Z')
    p = registrarUso(p, { tipo: 'visita', ruta: '/facturas/9f1c?x=1', dispositivo: 'movil' }, d1)
    p = registrarUso(p, { tipo: 'visita', ruta: '/facturas' }, d1)
    p = registrarUso(p, { tipo: 'visita', ruta: '/' }, d2)
    p = registrarUso(p, { tipo: 'instalada', dispositivo: 'app' }, d2)
    p = registrarUso(p, { tipo: 'instalada' }, new Date('2027-01-10T10:00:00Z'))
    assert.deepEqual(p.uso?.dias, ['2027-01-07', '2027-01-09', '2027-01-10'])
    assert.equal(p.uso?.visitas, 3)
    assert.deepEqual(p.uso?.secciones, { facturas: 2, inicio: 1 })
    assert.equal(p.uso?.instalada, '2027-01-09')
    assert.equal(p.uso?.dispositivo, 'app')
    assert.equal(seccionDe('/12345'), 'otra')
    assert.deepEqual(seccionesTop(p.uso), ['facturas', 'inicio'])
})
