import type { BrowserContext } from 'playwright'

/**
 * Headless screencasts have no mouse pointer. This draws one into the page, following the real
 * mouse events Playwright sends, so the viewer can see what is being dragged and clicked.
 * (Playwright's own `showActions` pauses after every mouse move, which turns a 2 s drag into 50 s.)
 */
function drawCursor(): void {
  const arrow =
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">' +
    '<path d="M4 2 L4 22 L9.5 17 L13 25 L16.5 23.5 L13 15.8 L20.5 15.8 Z" fill="#1d211f" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>' +
    '</svg>'
  const install = () => {
    const cursor = document.createElement('div')
    cursor.innerHTML = arrow
    Object.assign(cursor.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      zIndex: '2147483647',
      pointerEvents: 'none',
      display: 'none',
      transformOrigin: '4px 2px',
      filter: 'drop-shadow(0 1px 2px rgb(0 0 0 / 0.35))',
    })
    document.documentElement.append(cursor)
    let pressed = false
    let x = 0
    let y = 0
    const place = () => {
      cursor.style.transform = `translate(${x - 4}px, ${y - 2}px) scale(${pressed ? 0.85 : 1})`
    }
    window.addEventListener(
      'mousemove',
      (event) => {
        cursor.style.display = 'block'
        x = event.clientX
        y = event.clientY
        place()
      },
      true,
    )
    window.addEventListener('mousedown', () => ((pressed = true), place()), true)
    window.addEventListener('mouseup', () => ((pressed = false), place()), true)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install)
  else install()
}

export async function installCursor(context: BrowserContext): Promise<void> {
  await context.addInitScript(drawCursor)
}
