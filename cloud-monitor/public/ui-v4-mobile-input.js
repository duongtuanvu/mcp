/* V4 mobile visual-viewport stabilizer.
   Does not alter validation, requests or submit handlers. */
(() => {
  'use strict';
  const mobile = window.matchMedia('(max-width: 559px)');
  const visual = window.visualViewport;
  const root = document.documentElement;
  const editable = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]),textarea,select';
  let frame = 0;

  function syncViewport() {
    frame = 0;
    const focused = document.activeElement;
    const isEditing = focused instanceof HTMLElement && focused.matches(editable);
    const viewportHeight = visual?.height || window.innerHeight;
    const layoutHeight = Math.max(window.innerHeight, root.clientHeight);
    const keyboardShrankViewport = !!visual && visual.scale <= 1.05 &&
      layoutHeight - viewportHeight > 110;

    /* Preserve the compact height while keyboard dismissal is animating,
       but only after a focused input caused an actual keyboard shrink. */
    const shouldConstrain = mobile.matches && keyboardShrankViewport &&
      (isEditing || root.classList.contains('linsumi-keyboard-visible'));

    if (!shouldConstrain) {
      root.classList.remove('linsumi-keyboard-visible');
      root.style.removeProperty('--linsumi-view-height');
      root.style.removeProperty('--linsumi-view-top');
      return;
    }

    root.style.setProperty('--linsumi-view-height', Math.round(viewportHeight) + 'px');
    root.style.setProperty('--linsumi-view-top', Math.round(visual.offsetTop) + 'px');
    root.classList.add('linsumi-keyboard-visible');
  }

  function scheduleSync() {
    if (frame) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(syncViewport);
  }

  document.addEventListener('focusin', scheduleSync, true);
  document.addEventListener('focusout', scheduleSync, true);
  visual?.addEventListener('resize', scheduleSync);
  visual?.addEventListener('scroll', scheduleSync);
  window.addEventListener('resize', scheduleSync);
  mobile.addEventListener?.('change', scheduleSync);

  /* Pressing Enter / submitting a non-chat form should close the software
     keyboard without interfering with the existing async submit listener. */
  document.addEventListener('submit', event => {
    if (!mobile.matches || event.target.id === 'composer') return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement &&
        focused.matches(editable) &&
        event.target.contains(focused)) {
      focused.blur();
    }
  }, true);
  scheduleSync();
})();
