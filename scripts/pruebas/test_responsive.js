// Móvil, tablet y ordenador (30-11-2026): abre TODAS las pantallas del ERP en los tres tamaños con Chrome real y
// comprueba que nada se sale de la pantalla (sin scroll lateral), que no hay errores en consola y cuánto tarda.
// Solo lee: no crea ni borra nada. Deja capturas en scripts/pruebas/capturas/resp/.
// Arrancar la app en BASE (por defecto http://localhost:3100). Opcional: SOLO=movil|tablet|pc  PAGINAS=/,/facturas
require('dotenv').config({ path: require('path').join(__dirname, '../../.env.local'), quiet: true })
const fs = require('fs')
const path = require('path')
const puppeteer = require('puppeteer-core')
const cookieDe = require('./cookie')
const APP = process.env.BASE || 'http://localhost:3100'
const CAPTURAS = path.join(__dirname, 'capturas', 'resp')
fs.mkdirSync(CAPTURAS, { recursive: true })

const TAMANOS = [
    { id: 'movil', width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    { id: 'tablet', width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
    { id: 'pc', width: 1440, height: 900, deviceScaleFactor: 1 },
].filter((t) => !process.env.SOLO || process.env.SOLO.split(',').includes(t.id))

const PAGINAS = (process.env.PAGINAS || [
    '/', '/agenda', '/presupuestos', '/presupuestos/new', '/albaranes', '/albaranes/new', '/albaranes-firmados',
    '/facturas', '/facturas/new', '/cobros', '/gastos', '/gastos/new', '/contactos', '/proveedores', '/catalogo',
    '/emails', '/informes', '/fiscal', '/calculadora', '/planos', '/documentos', '/ajustes',
].join(',')).split(',')

let ok = 0, fail = 0
const check = (n, c, x = '') => { c ? ok++ : fail++; console.log(`${c ? '✅' : '❌'} ${n}${x ? ' — ' + String(x).slice(0, 260).replace(/\n/g, ' ⏎ ') : ''}`) }

;(async () => {
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] })
    const tiempos = []
    try {
        const cookie = await cookieDe(process.env.TEST_USER_EMAIL)
        const cookies = cookie.split('; ').map((c) => { const i = c.indexOf('='); return { name: c.slice(0, i), value: c.slice(i + 1), url: APP } })
        for (const t of TAMANOS) {
            const page = await browser.newPage()
            await page.setViewport(t)
            await page.setCookie(...cookies)
            const errores = []
            page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource.*(404|401)/i.test(m.text())) errores.push(m.text()) })
            page.on('pageerror', (e) => errores.push('pageerror: ' + e.message))
            for (const ruta of PAGINAS) {
                errores.length = 0
                const t0 = Date.now()
                await page.goto(APP + ruta, { waitUntil: 'networkidle2', timeout: 60000 }).catch((e) => errores.push('goto: ' + e.message))
                const ms = Date.now() - t0
                await new Promise((r) => setTimeout(r, 600))
                const info = await page.evaluate(() => {
                    const W = document.documentElement.clientWidth
                    const anchoTotal = document.documentElement.scrollWidth
                    // Elementos visibles que se salen por la derecha (sin estar dentro de algo con scroll propio)
                    const fuera = []
                    for (const el of document.querySelectorAll('body *')) {
                        const r = el.getBoundingClientRect()
                        if (!r.width || r.right <= W + 1) continue
                        let p = el.parentElement, dentroScroll = false
                        while (p && p !== document.body) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) { dentroScroll = true; break } p = p.parentElement }
                        if (dentroScroll) continue
                        if (getComputedStyle(el).position === 'fixed') continue
                        fuera.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} (${Math.round(r.right)}px)`)
                        if (fuera.length > 4) break
                    }
                    // Botones/enlaces demasiado pequeños para el dedo (solo cuenta los visibles)
                    const pequenos = [...document.querySelectorAll('main button, main a')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 28 && r.width < 28 }).length
                    return { W, anchoTotal, fuera, pequenos, titulo: document.querySelector('main h1')?.innerText || '' }
                })
                tiempos.push({ t: t.id, ruta, ms })
                const nombre = `${t.id}${ruta.replace(/\//g, '_') || '_inicio'}`
                await page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`), fullPage: t.id !== 'pc' })
                check(`[${t.id}] ${ruta} sin scroll lateral`, info.anchoTotal <= info.W + 1 && !info.fuera.length, info.fuera.length ? info.fuera.join(' · ') : `${info.anchoTotal}/${info.W}`)
                if (errores.length) check(`[${t.id}] ${ruta} sin errores en consola`, false, errores.slice(0, 3).join(' | '))
                if (t.hasTouch && info.pequenos > 3) console.log(`   ↳ ${info.pequenos} botones pequeños para el dedo`)
            }
            await page.close()
        }
    } catch (e) {
        console.error('ERROR EN TEST', e); fail++
    } finally {
        await browser.close()
        const lentas = tiempos.filter((x) => x.ms > 3000).map((x) => `${x.t}${x.ruta} ${(x.ms / 1000).toFixed(1)}s`)
        const media = tiempos.length ? Math.round(tiempos.reduce((a, b) => a + b.ms, 0) / tiempos.length) : 0
        console.log(`\nCarga media ${media} ms${lentas.length ? ' · lentas: ' + lentas.join(', ') : ''}`)
        console.log(`${ok} OK · ${fail} fallos`)
    }
})()
