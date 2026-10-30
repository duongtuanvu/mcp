/* Mobile floating navigation: reuses existing V4 navigation click handlers. */
(() => {
  'use strict';
  function init() {
    const root = document.getElementById('mobile-quick-nav');
    if (!root) return;
    const toggle = document.getElementById('mobile-quick-toggle');
    const panel = document.getElementById('mobile-quick-panel');
    if (!toggle || !panel) return;
    const items = [...panel.querySelectorAll('[data-mobile-target]')];
    const originalTabs = [...document.querySelectorAll('#linsumi-app > .bottom-bar .bottom-tab')];

    function setOpen(open, restoreFocus = false) {
      root.classList.toggle('is-open', open);
      panel.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Đóng menu' : 'Mở menu');
      if (open) panel.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
      else if (restoreFocus) toggle.focus({preventScroll:true});
    }

    function syncActive() {
      const active = originalTabs.find(tab => tab.classList.contains('active'))?.dataset.tab;
      for (const item of items) {
        const selected = item.dataset.mobileTarget === active;
        item.classList.toggle('is-selected', selected);
        if (selected) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
      }
    }

    toggle.addEventListener('click', () => setOpen(!root.classList.contains('is-open')));
    for (const item of items) item.addEventListener('click', () => {
      if (item.disabled) return;
      const original = originalTabs.find(tab => tab.dataset.tab === item.dataset.mobileTarget);
      setOpen(false);
      original?.click();
      queueMicrotask(syncActive);
    });
    document.addEventListener('pointerdown', event => {
      if (root.classList.contains('is-open') && !root.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && root.classList.contains('is-open')) setOpen(false, true);
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth >= 560) setOpen(false);
    });
    const composer = document.getElementById('chat-text');
    composer?.addEventListener('focus', () => {
      setOpen(false);
      root.classList.add('is-typing');
    });
    composer?.addEventListener('blur', () => root.classList.remove('is-typing'));
    if (typeof MutationObserver !== 'undefined' && originalTabs.length) {
      const observer = new MutationObserver(syncActive);
      for (const tab of originalTabs) observer.observe(tab, {
        attributes:true,attributeFilter:['class']
      });
    }
    syncActive();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
