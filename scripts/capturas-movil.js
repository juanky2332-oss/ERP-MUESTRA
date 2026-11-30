// Capturas de móvil (390×844 a 3x = 1170 px de ancho) de erp-muestra para los vídeos de la Fábrica.
// Uso: node scripts/capturas-movil.js <carpeta salida> [nombre=ruta ...]
// Entra con el usuario de vídeo (video@empresax-demo.com), quita lo fijo (chat, avisos) y guarda PNG.
require('dotenv').config({ path: require('path').join(__dirname, '../.env.local'), quiet: true })
const fs = require('fs'), path = require('path')
const puppeteer = require('puppeteer-core')
const cookieDe = require('./pruebas/cookie')
const APP = process.env.BASE || 'https://erp-muestra.vercel.app'
const OUT = process.argv[2]
const esperar = ms => new Promise(r => setTimeout(r, ms))

;(async () => {
    fs.mkdirSync(OUT, { recursive: true })
    const pares = process.argv.slice(3).map(x => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)] })
    const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' })
    const cookie = await cookieDe(process.env.VIDEO_EMAIL || 'video@empresax-demo.com')
    await b.setCookie(...cookie.split('; ').map(c => { const i = c.indexOf('='); return { name: c.slice(0, i), value: c.slice(i + 1), domain: new URL(APP).hostname, path: '/' } }))
    const p = await b.newPage()
    await p.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' })
    for (const [nombre, ruta] of pares) {
        const [url, accion] = ruta.split('#')
        await p.goto(APP + url, { waitUntil: 'networkidle2' }); await esperar(3500)
        await p.evaluate(() => [...document.querySelectorAll('[role=dialog] button, [role=alertdialog] button')].find(b => /Cerrar|Entendido|Ahora no/.test(b.innerText))?.click())
        if (accion) await p.evaluate(a => { const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes(a)); b?.click() }, accion)
        if (accion) await esperar(2500)
        await p.evaluate(() => {
            // Fuera lo fijo: botón del chat, avisos, «powered by»
            for (const el of document.querySelectorAll('body *')) {
                const s = getComputedStyle(el)
                if (s.position === 'fixed' && !el.closest('header') && el.getBoundingClientRect().top > 300) el.style.display = 'none'
            }
            document.querySelectorAll('[data-sonner-toaster]').forEach(e => e.remove())
        })
        await esperar(400)
        await p.screenshot({ path: path.join(OUT, nombre + '.png'), fullPage: true })
        console.log('✓', nombre)
    }
    await b.close()
})()
