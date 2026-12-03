// Drag to reorder, for every ordered list in the admin. Pointer events, so it works with a
// mouse, a pen and a finger. The item is picked up by its handle, a line shows where it will
// land, the list scrolls when the pointer nears an edge, and Esc puts it back. Nothing changes
// until the item is dropped; then onMove(from, to) is called once.
// The arrow buttons next to each item do the same from the keyboard.

// A copy of the list with the item at `from` moved to `to` (both indexes in the list).
export function reorder(list, from, to) {
  const out = [...list]
  if (from < 0 || from >= out.length) return out
  const [item] = out.splice(from, 1)
  out.splice(Math.max(0, Math.min(to, out.length)), 0, item)
  return out
}

// Moves the item in place, for lists that are edited directly. Returns true when it moved.
export function moveInPlace(list, from, to) {
  if (from === to || from < 0 || from >= list.length || to < 0 || to >= list.length) return false
  list.splice(to, 0, list.splice(from, 1)[0])
  return true
}

// Where the dragged item lands: the index it gets in the list. rects are the boxes of all
// items in order (the dragged one included, at `from`), point is the pointer.
// axis 'y': a single column. axis 'grid': rows of tiles, read left to right.
export function dropIndex(rects, from, point, axis = 'y') {
  const others = rects.map((r, i) => ({r, i})).filter(x => x.i !== from)
  let slot = 0
  if (axis === 'y') {
    for (const {r} of others) if (point.y > r.top + r.height / 2) slot++
  } else {
    // A tile comes before the pointer when it is on an earlier row, or on the same row and left of it.
    for (const {r} of others) if (point.y > r.bottom || (point.y >= r.top && point.x > r.left + r.width / 2)) slot++
  }
  return slot
}

const EDGE = 48

function scroller(el) {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) return node
  }
  return document.scrollingElement
}

// container: the list element. Options:
//   items: selector for the items (direct children), handle: selector for the handle inside an item,
//   axis: 'y' or 'grid', onMove(from, to), enabled: () => boolean.
export function sortable(container, {items = ':scope > li', handle = '.drag', axis = 'y', onMove, enabled = () => true} = {}) {
  let drag = null

  const list = () => [...container.querySelectorAll(items)]

  function start(e) {
    const grip = e.target.closest(handle)
    if (!grip || !container.contains(grip) || e.button > 0 || !enabled()) return
    const item = grip.closest(items.replace(':scope > ', ''))
    const all = list()
    const from = all.indexOf(item)
    if (from < 0) return
    e.preventDefault()
    grip.setPointerCapture?.(e.pointerId)
    drag = {item, grip, from, to: from, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, active: false, pointer: e.pointerId,
      scroll: scroller(container), line: null, frame: 0}
    grip.addEventListener('pointermove', moveDrag)
    grip.addEventListener('pointerup', end)
    grip.addEventListener('pointercancel', cancel)
    addEventListener('keydown', key, true)
  }

  function begin() {
    drag.active = true
    drag.item.classList.add('is-dragging')
    container.classList.add('is-sorting')
    drag.line = document.createElement('div')
    drag.line.className = 'drop-line' + (axis === 'grid' ? ' drop-line-v' : '')
    drag.line.setAttribute('aria-hidden', 'true')
    container.append(drag.line)
    drag.frame = requestAnimationFrame(tick)
  }

  function moveDrag(e) {
    if (!drag || e.pointerId !== drag.pointer) return
    drag.x = e.clientX; drag.y = e.clientY
    if (!drag.active && Math.hypot(drag.x - drag.x0, drag.y - drag.y0) > 4) begin()
    if (drag.active) place()
  }

  function place() {
    const all = list()
    const rects = all.map(el => el.getBoundingClientRect())
    drag.to = dropIndex(rects, drag.from, {x: drag.x, y: drag.y}, axis)
    drag.item.style.transform = `translate(${axis === 'grid' ? drag.x - drag.x0 : 0}px, ${drag.y - drag.y0}px)`
    // The line sits between the items the dragged one will land between.
    const others = all.filter((_, i) => i !== drag.from)
    const box = container.getBoundingClientRect()
    const before = others[drag.to], after = others[drag.to - 1]
    const line = drag.line.style
    if (axis === 'grid') {
      const ref = before || after
      if (!ref) return
      const r = ref.getBoundingClientRect()
      const x = before ? r.left - 6 : r.right + 4
      Object.assign(line, {left: x - box.left + 'px', top: r.top - box.top + 'px', height: r.height + 'px', width: ''})
    } else {
      const r = (before || after)?.getBoundingClientRect()
      if (!r) return
      const y = before ? r.top - 5 : r.bottom + 3
      Object.assign(line, {top: y - box.top + 'px', left: '0', width: '100%', height: ''})
    }
  }

  // Scrolls while the pointer is near the top or bottom of the scrolling area.
  function tick() {
    if (!drag?.active) return
    const s = drag.scroll
    const r = s === document.scrollingElement ? {top: 0, bottom: innerHeight} : s.getBoundingClientRect()
    const speed = drag.y < r.top + EDGE ? -Math.ceil((r.top + EDGE - drag.y) / 4) : drag.y > r.bottom - EDGE ? Math.ceil((drag.y - r.bottom + EDGE) / 4) : 0
    if (speed) {
      s.scrollTop += speed
      drag.y0 -= speed
      place()
    }
    drag.frame = requestAnimationFrame(tick)
  }

  function finish() {
    const d = drag
    drag = null
    cancelAnimationFrame(d.frame)
    d.grip.removeEventListener('pointermove', moveDrag)
    d.grip.removeEventListener('pointerup', end)
    d.grip.removeEventListener('pointercancel', cancel)
    removeEventListener('keydown', key, true)
    d.item.classList.remove('is-dragging')
    d.item.style.transform = ''
    container.classList.remove('is-sorting')
    d.line?.remove()
    return d
  }

  function end(e) {
    if (!drag || e.pointerId !== drag.pointer) return
    const d = finish()
    if (d.active && d.to !== d.from) onMove?.(d.from, d.to)
  }

  function cancel() { if (drag) finish() }

  function key(e) {
    if (e.key !== 'Escape' || !drag) return
    e.preventDefault()
    e.stopPropagation()
    finish()
  }

  container.addEventListener('pointerdown', start)
  // A click right after a drag must not open or toggle the item under the handle.
  container.addEventListener('click', e => { if (e.target.closest(handle)) e.preventDefault() }, true)
  return {destroy: () => container.removeEventListener('pointerdown', start)}
}
