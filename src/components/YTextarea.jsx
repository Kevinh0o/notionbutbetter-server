import React, { useLayoutEffect, useRef } from 'react'
import { bindTextarea } from '../lib/workspace'

// <textarea> bound to a Y.Text (collaborative editing). Grows with its content.
export default function YTextarea ({ ytext, innerRef, ...props }) {
  const ref = useRef()
  useLayoutEffect(() => {
    const ta = ref.current
    const auto = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px' }
    ta.addEventListener('autosize', auto); ta.addEventListener('input', auto)
    const unbind = bindTextarea(ta, ytext)
    auto(); const t = setTimeout(auto, 0)
    return () => { clearTimeout(t); unbind(); ta.removeEventListener('autosize', auto); ta.removeEventListener('input', auto) }
  }, [ytext])
  return <textarea ref={r => { ref.current = r; if (innerRef) innerRef(r) }} rows={1} spellCheck={false} {...props} />
}
