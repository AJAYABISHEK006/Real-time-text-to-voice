/* ui.js - small UI helpers (nav toggle, smooth scroll, toasts, panel switching) */
(() => {
  'use strict';

  function qs(sel, el = document) { return el.querySelector(sel); }
  function qsa(sel, el = document) { return Array.from(el.querySelectorAll(sel)); }

  // Mobile nav dropdown on landing/login
  const toggle = qs('[data-nav-toggle]');
  const navLinks = qs('[data-nav-links]');
  if (toggle && navLinks) {
    toggle.addEventListener('click', () => {
      navLinks.classList.toggle('is-open');
    });

    // close on link click
    qsa('a[href^="#"]', navLinks).forEach(a => {
      a.addEventListener('click', () => navLinks.classList.remove('is-open'));
    });

    // close when clicking outside
    document.addEventListener('click', (e) => {
      if (!navLinks.classList.contains('is-open')) return;
      if (navLinks.contains(e.target) || toggle.contains(e.target)) return;
      navLinks.classList.remove('is-open');
    });
  }

  // Smooth scroll for anchor links
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href');
    if (!id || id === '#') return;
    const target = qs(id);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Toasts
  const toastRoot = () => qs('#toasts');

  function toast({ title = 'Notice', message = '', kind = 'success', timeout = 3200 } = {}) {
    const root = toastRoot();
    if (!root) return;

    const t = document.createElement('div');
    t.className = `toast toast--${kind}`;
    t.innerHTML = `
      <div class="toast__title"></div>
      <div class="toast__msg"></div>
    `;
    qs('.toast__title', t).textContent = title;
    qs('.toast__msg', t).textContent = message;

    root.appendChild(t);
    const kill = () => {
      t.style.opacity = '0';
      t.style.transform = 'translateY(4px)';
      setTimeout(() => t.remove(), 180);
    };

    t.addEventListener('click', kill);
    setTimeout(kill, timeout);
  }

  // Panel switcher (dashboard)
  function initPanels() {
    const buttons = qsa('.navitem[data-panel]');
    if (!buttons.length) return;

    const byPanel = (name) => qs(`#panel-${name}`);

    const activate = (name) => {
      buttons.forEach(b => b.classList.toggle('is-active', b.dataset.panel === name));
      ['workspace', 'vocab', 'summarize', 'voice', 'history'].forEach(p => {
        const el = byPanel(p);
        if (el) el.hidden = p !== name;
      });
    };

    buttons.forEach(b => b.addEventListener('click', () => activate(b.dataset.panel)));
  }

  window.TextVoiceUI = {
    qs, qsa,
    toast,
    initPanels,
  };

  document.addEventListener('DOMContentLoaded', () => {
    initPanels();
  });
})();
