'use client';

import { useLayoutEffect } from 'react';

/**
 * Takes `no-js` off <html> again whenever the locale layout mounts on the
 * client. The inline script in app/[locale]/layout.tsx handles the first page
 * load, but switching language with scripts on remounts the layout, React puts
 * class="no-js" back, and that script does not run again. A layout effect runs
 * before the browser paints, so the no-js styles never flash.
 */
export default function RemoveNoJsClass() {
  useLayoutEffect(() => {
    document.documentElement.classList.remove('no-js');
  }, []);
  return null;
}
