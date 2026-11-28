"""
Validação automática dos protótipos (docs/prototipos/*.html) com Playwright Chromium headless.

Para cada página x largura (360, 375, 768, 1024, 1280) x tema (claro, escuro) verifica:
  1. 0 erros de console, 0 exceções de página e 0 requisições com falha;
  2. sem rolagem horizontal (documentElement.scrollWidth <= innerWidth);
  3. em mobile (360/375), alvos interativos visíveis >= 48x48 px (RNF-INT-03);
  4. contraste WCAG 2.2 AA de todo texto visível (4,5:1; 3:1 para texto grande).

Uso:
  python validar_prototipos.py                 # todas as páginas
  python validar_prototipos.py home.html pdp.html
Sai com código 1 se houver qualquer falha. Grava relatorio-validacao.json ao lado.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

AQUI = Path(__file__).resolve().parent
CHROME = r"C:\Users\Windows 11\AppData\Local\ms-playwright\chromium-1254\chrome-win64\chrome.exe"
LARGURAS = [(360, 780), (375, 812), (768, 1024), (1024, 768), (1280, 800)]
TEMAS = ["light", "dark"]

JS_AUDITORIA = r"""
(mobile) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = (c) => { const [r, g, b] = c.slice(0, 3).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const visivel = (el) => {
    const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) return false;
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
      if (n.hasAttribute('hidden') || n.getAttribute('aria-hidden') === 'true' && n !== el) return false;
      if (n.classList && n.classList.contains('sr-only')) return false;
    }
    return true;
  };
  const fundo = (el) => {
    const camadas = [];
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.backgroundImage && s.backgroundImage !== 'none' && !s.backgroundImage.startsWith('linear-gradient')) return null;
      const c = rgba(s.backgroundColor); if (c[3] > 0) { camadas.push(c); if (c[3] >= 1) break; }
    }
    let base = [255, 255, 255, 1];
    const bodyBg = rgba(getComputedStyle(document.body).backgroundColor); if (bodyBg[3] >= 1) base = bodyBg;
    for (let i = camadas.length - 1; i >= 0; i--) base = over(camadas[i], base);
    return base;
  };
  const falhas = { contraste: [], alvos: [] };
  const desc = (el) => {
    const t = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 50);
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : ''} "${t}"`;
  };
  // Contraste
  const vistos = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const tn = walker.currentNode; if (!tn.nodeValue.trim()) continue;
    const el = tn.parentElement; if (!el || vistos.has(el)) continue; vistos.add(el);
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName)) continue;
    if (el.closest('[disabled],[aria-disabled="true"],[data-decorativo]')) continue;
    if (!visivel(el)) continue;
    const s = getComputedStyle(el);
    const bg = fundo(el); if (!bg) continue;
    const fg = over(rgba(s.color), bg);
    const px = parseFloat(s.fontSize), peso = parseInt(s.fontWeight, 10);
    const grande = px >= 24 || (px >= 18.66 && peso >= 700);
    const min = grande ? 3 : 4.5;
    const r = ratio(fg, bg);
    if (r < min) falhas.contraste.push(`${desc(el)} ${r.toFixed(2)}:1 < ${min}:1 (cor ${s.color})`);
  }
  // Alvos >= 48x48 em mobile
  if (mobile) {
    const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=checkbox],[role=radio],[role=switch],[role=menuitem],[tabindex]:not([tabindex="-1"])';
    for (const el of document.querySelectorAll(sel)) {
      if (!visivel(el)) continue;
      if (el.closest('[data-alvo-inline]')) continue;
      if (el.tagName === 'A' && el.parentElement && ['P', 'SMALL'].includes(el.parentElement.tagName)) continue; // exceção inline (WCAG 2.5.8)
      let r = el.getBoundingClientRect();
      if (el.tagName === 'INPUT' && ['checkbox', 'radio'].includes(el.type)) {
        const lb = el.closest('label') || (el.id && document.querySelector(`label[for="${el.id}"]`));
        if (lb) r = lb.getBoundingClientRect();
      }
      if (r.width < 47.5 || r.height < 47.5) falhas.alvos.push(`${desc(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }
  return {
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    ...falhas,
  };
}
"""


def main() -> int:
    nomes = sys.argv[1:] or sorted(p.name for p in AQUI.glob("*.html") if not p.name.startswith("_"))
    relatorio, total_falhas = {}, 0
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=CHROME, headless=True)
        for nome in nomes:
            arq = AQUI / nome
            relatorio[nome] = {}
            for (w, h) in LARGURAS:
                for tema in TEMAS:
                    ctx = nav.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
                    ctx.add_init_script(f"try{{localStorage.setItem('tema-prototipo','{tema}')}}catch(e){{}}")
                    pg = ctx.new_page()
                    erros = []
                    pg.on("console", lambda m: erros.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
                    pg.on("pageerror", lambda e: erros.append(f"pageerror: {e}"))
                    pg.on("requestfailed", lambda r: erros.append(f"requestfailed: {r.url}"))
                    pg.goto(arq.as_uri(), wait_until="load")
                    pg.wait_for_timeout(350)
                    res = pg.evaluate(JS_AUDITORIA, w < 768)
                    chave = f"{w}-{tema}"
                    falhas = []
                    falhas += erros
                    if res["scrollWidth"] > res["innerWidth"]:
                        falhas.append(f"rolagem horizontal: scrollWidth {res['scrollWidth']} > {res['innerWidth']}")
                    falhas += [f"contraste: {c}" for c in res["contraste"]]
                    falhas += [f"alvo < 48px: {a}" for a in res["alvos"]]
                    relatorio[nome][chave] = falhas
                    total_falhas += len(falhas)
                    status = "OK " if not falhas else f"FALHOU ({len(falhas)})"
                    print(f"{status} {nome} @ {chave}")
                    for f in falhas[:15]:
                        print(f"     - {f}")
                    if w == 1280 and tema == "light" or w == 375:
                        shots = AQUI / "screenshots"; shots.mkdir(exist_ok=True)
                        pg.screenshot(path=str(shots / f"{arq.stem}-{w}-{tema}.png"), full_page=True)
                    ctx.close()
        nav.close()
    (AQUI / "relatorio-validacao.json").write_text(json.dumps(relatorio, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nTotal de falhas: {total_falhas}")
    return 1 if total_falhas else 0


if __name__ == "__main__":
    sys.exit(main())
