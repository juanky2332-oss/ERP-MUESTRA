// Capturas para revisar a ojo (30-11-2026): presupuestos, albaranes y facturas en claro y oscuro, y «Marcar pagada».
// Solo lee. Deja las imágenes en scripts/pruebas/capturas/ver/.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env.local'), quiet: true })
const fs = require('fs'), path = require('path')
const puppeteer = require('puppeteer-core')
const cookieDe = require('./cookie')
const APP = process.env.BASE || 'http://localhost:3100'
const DIR = path.join(__dirname, 'capturas', 'ver'); fs.mkdirSync(DIR, { recursive: true })
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
;(async () => {
    const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] })
    const cookie = await cookieDe(process.env.TEST_USER_EMAIL)
    const cookies = cookie.split('; ').map((c) => { const i = c.indexOf('='); return { name: c.slice(0, i), value: c.slice(i + 1), url: APP } })
    for (const tema of (process.env.TEMAS || 'dark,light').split(',')) {
        for (const vp of [{ id: 'pc', width: 1440, height: 900 }, { id: 'movil', width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }]) {
            const p = await browser.newPage(); await p.setViewport(vp); await p.setCookie(...cookies)
            await p.goto(APP + '/login', { waitUntil: 'domcontentloaded' }); await p.evaluate((t) => localStorage.setItem('theme', t), tema)
            for (const ruta of (process.env.RUTAS || '/presupuestos/new,/facturas/new,/albaranes,/cobros').split(',')) {
                await p.goto(APP + ruta, { waitUntil: 'networkidle2' }); await esperar(700)
                await p.screenshot({ path: path.join(DIR, `${tema}-${vp.id}${ruta.replace(/\//g, '_')}.png`), fullPage: vp.id === 'movil' })
            }
            // Vista previa de un documento y «Marcar pagada»
            if (vp.id === 'pc') {
                await p.goto(APP + '/facturas', { waitUntil: 'networkidle2' }); await esperar(600)
                const ver = await p.$('table tbody tr button')
                if (ver) { await ver.click(); await esperar(2500); await p.screenshot({ path: path.join(DIR, `${tema}-pc-vista-factura.png`) }); await p.keyboard.press('Escape'); await esperar(400) }
            }
            await p.goto(APP + '/cobros', { waitUntil: 'networkidle2' }); await esperar(600)
            const marcar = await p.evaluateHandle(() => [...document.querySelectorAll('main button')].find((b) => /Marcar pagada/.test(b.innerText)))
            if (marcar.asElement()) { await marcar.asElement().click(); await esperar(1500); await p.screenshot({ path: path.join(DIR, `${tema}-${vp.id}-marcar-pagada.png`) }) }
            await p.close()
        }
    }
    await browser.close(); console.log('hecho')
})()
