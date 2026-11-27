/*
 * tema.js — carregar SÍNCRONO no <head>, ANTES de tailwind-browser.js.
 * 1) Aplica o tema salvo (System / Light / Dark) antes da primeira pintura (sem FOUC).
 * 2) Injeta o bloco <style type="text/tailwindcss"> com @theme inline + @custom-variant dark,
 *    idêntico ao que vai para apps/web/app/globals.css.
 * 3) Liga os controles [data-theme-set="system|light|dark"] e mantém aria-pressed.
 */
(function () {
  var KEY = "tema-prototipo";
  var root = document.documentElement;
  var media = window.matchMedia("(prefers-color-scheme: dark)");

  function preferido() {
    try { return localStorage.getItem(KEY) || "light"; } catch (e) { return "light"; }
  }
  function aplicar(modo) {
    var escuro = modo === "dark" || (modo === "system" && media.matches);
    root.classList.toggle("dark", escuro);
    root.dataset.tema = modo;
    var botoes = document.querySelectorAll("[data-theme-set]");
    for (var i = 0; i < botoes.length; i++) {
      botoes[i].setAttribute("aria-pressed", String(botoes[i].getAttribute("data-theme-set") === modo));
    }
    // Botão único de ciclo (mobile): Claro -> Escuro -> Sistema
    var rotulos = { light: "Claro", dark: "Escuro", system: "Sistema" };
    var ciclos = document.querySelectorAll("[data-theme-cycle]");
    for (var j = 0; j < ciclos.length; j++) {
      ciclos[j].setAttribute("aria-label", "Tema: " + rotulos[modo] + ". Alternar tema");
      var txt = ciclos[j].querySelector("[data-theme-label]");
      if (txt) txt.textContent = rotulos[modo];
    }
  }
  var ORDEM = { light: "dark", dark: "system", system: "light" };
  aplicar(preferido());
  media.addEventListener("change", function () { if (preferido() === "system") aplicar("system"); });

  var css = [
    '@custom-variant dark (&:where(.dark, .dark *));',
    '@theme inline {',
    '  --color-background: var(--background);',
    '  --color-foreground: var(--foreground);',
    '  --color-card: var(--card);',
    '  --color-card-foreground: var(--card-foreground);',
    '  --color-popover: var(--popover);',
    '  --color-popover-foreground: var(--popover-foreground);',
    '  --color-muted: var(--muted);',
    '  --color-muted-foreground: var(--muted-foreground);',
    '  --color-secondary: var(--secondary);',
    '  --color-secondary-foreground: var(--secondary-foreground);',
    '  --color-accent: var(--accent);',
    '  --color-accent-foreground: var(--accent-foreground);',
    '  --color-primary: var(--primary);',
    '  --color-primary-hover: var(--primary-hover);',
    '  --color-primary-foreground: var(--primary-foreground);',
    '  --color-primary-text: var(--primary-text);',
    '  --color-primary-soft: var(--primary-soft);',
    '  --color-success: var(--success);',
    '  --color-success-soft: var(--success-soft);',
    '  --color-warning: var(--warning);',
    '  --color-warning-strong: var(--warning-strong);',
    '  --color-warning-soft: var(--warning-soft);',
    '  --color-destructive: var(--destructive);',
    '  --color-destructive-foreground: var(--destructive-foreground);',
    '  --color-destructive-soft: var(--destructive-soft);',
    '  --color-border: var(--border);',
    '  --color-border-strong: var(--border-strong);',
    '  --color-input: var(--input);',
    '  --color-ring: var(--ring);',
    '  --color-chart-1: var(--chart-1);',
    '  --color-chart-2: var(--chart-2);',
    '  --color-chart-3: var(--chart-3);',
    '  --color-chart-4: var(--chart-4);',
    '  --color-chart-5: var(--chart-5);',
    '  --font-sans: "DM Sans", ui-sans-serif, system-ui, sans-serif;',
    '  --font-mono: "JetBrains Mono", ui-monospace, monospace;',
    '  --radius-sm: calc(var(--radius) - 4px);',
    '  --radius-md: calc(var(--radius) - 2px);',
    '  --radius-lg: var(--radius);',
    '  --radius-xl: var(--radius-card);',
    '  --shadow-hairline: var(--shadow-hairline);',
    '  --shadow-popover: var(--shadow-popover);',
    '  --ease-snappy: var(--ease-snappy);',
    '}',
    '@utility tap { min-height: 48px; min-width: 48px; }'
  ].join("\n");
  var style = document.createElement("style");
  style.setAttribute("type", "text/tailwindcss");
  style.textContent = css;
  document.head.appendChild(style);

  document.addEventListener("click", function (ev) {
    var alvo = ev.target.closest && ev.target.closest("[data-theme-set],[data-theme-cycle]");
    if (!alvo) return;
    var modo = alvo.hasAttribute("data-theme-cycle") ? ORDEM[preferido()] : alvo.getAttribute("data-theme-set");
    try { localStorage.setItem(KEY, modo); } catch (e) {}
    aplicar(modo);
  });
  document.addEventListener("DOMContentLoaded", function () { aplicar(preferido()); });
})();
