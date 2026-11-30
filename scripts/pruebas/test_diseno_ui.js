// Vuelta de diseño (30-11-2026), en Chrome real: búsqueda rápida (Ctrl+K y lupa del móvil), campana con número,
// listados en tarjetas en el móvil y tabla en el ordenador, modo oscuro sin blancos sueltos y entrada suave de pantallas.
// Solo lee: no crea ni borra nada. Arrancar la app en BASE (por defecto http://localhost:3100).
require('dotenv').config({ path: require('path').join(__dirname, '../../.env.local'), quiet: true })
const path = require('path')
const puppeteer = require('puppeteer-core')
const cookieDe = require('./cookie')
const APP = process.env.BASE || 'http://localhost:3100'
const CAPTURAS = path.join(__dirname, 'capturas')

let ok = 0, fail = 0
const check = (n, c, x = '') => { c ? ok++ : fail++; console.log(`${c ? '✅' : '❌'} ${n}${x ? ' — ' + String(x).slice(0, 200).replace(/\n/g, ' ⏎ ') : ''}`) }
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] })
    try {
        const cookie = await cookieDe(process.env.TEST_USER_EMAIL)
        const cookies = cookie.split('; ').map((c) => { const i = c.indexOf('='); return { name: c.slice(0, i), value: c.slice(i + 1), url: APP } })

        // ── Ordenador ──
        const pc = await browser.newPage()
        await pc.setViewport({ width: 1440, height: 900 })
        await pc.setCookie(...cookies)
        await pc.goto(APP + '/', { waitUntil: 'networkidle2' })
        check('Cada pantalla entra con su transición', await pc.$('main .pagina-entra').then(Boolean))

        // Búsqueda rápida con Ctrl+K
        await pc.keyboard.down('Control'); await pc.keyboard.press('KeyK'); await pc.keyboard.up('Control')
        await pc.waitForSelector('[cmdk-input]', { timeout: 5000 }).catch(() => null)
        check('Ctrl+K abre la búsqueda rápida', await pc.$('[cmdk-input]').then(Boolean))
        await pc.type('[cmdk-input]', 'demo')
        await pc.waitForFunction(() => /Encontrado/i.test(document.querySelector('[cmdk-list]')?.innerText || ''), { timeout: 15000 }).catch(() => null)
        const lista = await pc.evaluate(() => document.querySelector('[cmdk-list]')?.innerText || '')
        check('Encuentra clientes y documentos', /Cliente/.test(lista) && /Factura|Presupuesto|Albarán/.test(lista), lista.slice(0, 160))
        await pc.screenshot({ path: `${CAPTURAS}/paleta.png` })
        await pc.keyboard.press('Enter')
        await pc.waitForFunction(() => !document.querySelector('[cmdk-input]'), { timeout: 8000 }).catch(() => null)
        await esperar(1500)
        check('Intro abre lo encontrado', !(await pc.$('[cmdk-input]')) && pc.url() !== APP + '/', pc.url())

        // Ir a una pantalla escribiendo su nombre
        await pc.keyboard.down('Control'); await pc.keyboard.press('KeyK'); await pc.keyboard.up('Control')
        await pc.waitForSelector('[cmdk-input]', { timeout: 5000 })
        await pc.type('[cmdk-input]', 'impuestos')
        await esperar(400)
        await pc.keyboard.press('Enter')
        await pc.waitForFunction(() => location.pathname === '/fiscal', { timeout: 15000 }).catch(() => null)
        check('«impuestos» lleva a Fiscal y asesor', new URL(pc.url()).pathname === '/fiscal', pc.url())

        // Campana con el número de facturas vencidas
        await pc.goto(APP + '/', { waitUntil: 'networkidle2' })
        await pc.waitForFunction(() => /\d/.test(document.querySelector('header a[href="/cobros"] span')?.textContent || ''), { timeout: 8000 }).catch(() => null)
        const badge = await pc.$eval('header a[href="/cobros"]', (a) => a.innerText.trim()).catch(() => '')
        check('La campana enseña cuántas facturas hay vencidas', /^\d+\+?$/.test(badge), badge || '(sin número)')

        // Facturas: tabla en el ordenador
        await pc.goto(APP + '/facturas', { waitUntil: 'networkidle2' })
        const tablaPc = await pc.evaluate(() => { const t = document.querySelector('table'); return !!t && t.getBoundingClientRect().width > 0 })
        check('Ordenador: facturas en tabla', tablaPc)

        // Modo oscuro: fondo oscuro y sin tarjetas blancas
        await pc.evaluate(() => { localStorage.setItem('theme', 'dark') })
        await pc.goto(APP + '/facturas', { waitUntil: 'networkidle2' })
        await esperar(600)
        const oscuro = await pc.evaluate(() => {
            const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g); if (!m) return 1; const [r, g, b] = m.map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 }
            const fondo = getComputedStyle(document.body).backgroundColor
            const blancos = [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); if (r.width < 120 || r.height < 40) return false; const bg = getComputedStyle(e).backgroundColor; return /rgba?\(/.test(bg) && !/, 0\)$/.test(bg) && lum(bg) > 0.85 }).map((e) => e.tagName + '.' + String(e.className).slice(0, 40))
            return { fondo: lum(fondo), blancos }
        })
        check('Modo oscuro: fondo oscuro', oscuro.fondo < 0.15, oscuro.fondo.toFixed(2))
        check('Modo oscuro: ninguna tarjeta blanca suelta', oscuro.blancos.length === 0, oscuro.blancos.slice(0, 3).join(' · '))
        await pc.screenshot({ path: `${CAPTURAS}/oscuro-facturas.png` })
        await pc.goto(APP + '/', { waitUntil: 'networkidle2' })
        await esperar(500)
        await pc.screenshot({ path: `${CAPTURAS}/oscuro-inicio.png` })
        await pc.evaluate(() => { localStorage.setItem('theme', 'light') })
        await pc.close()

        // ── Móvil ──
        const m = await browser.newPage()
        await m.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
        await m.setCookie(...cookies)
        await m.goto(APP + '/facturas', { waitUntil: 'networkidle2' })
        await esperar(500)
        const movil = await m.evaluate(() => {
            const t = document.querySelector('table')
            const tablaVisible = !!t && t.getBoundingClientRect().width > 0
            const tarjetas = [...document.querySelectorAll('main .escalonado > div')].filter((d) => /FAC-/.test(d.innerText)).length
            return { tablaVisible, tarjetas }
        })
        check('Móvil: facturas en tarjetas, sin tabla cortada', !movil.tablaVisible && movil.tarjetas > 0, JSON.stringify(movil))
        await m.click('header button[aria-label="Buscar"]')
        await m.waitForSelector('[cmdk-input]', { timeout: 5000 }).catch(() => null)
        check('Móvil: la lupa abre la búsqueda', await m.$('[cmdk-input]').then(Boolean))
        await m.screenshot({ path: `${CAPTURAS}/paleta-movil.png` })
        await m.close()
    } catch (e) {
        console.error('ERROR EN TEST', e); fail++
    } finally {
        await browser.close()
        console.log(`\n${ok} OK · ${fail} fallos`)
    }
})()
