import {escape} from '../util.mjs'

// The short text under the logo in the footer (settings.footerText). Without the field the
// template's own text stays; an empty field removes the line.
export function applyFooter(html, settings = {}) {
  const text = settings?.footerText
  if (typeof text !== 'string') return html
  return html.replace(/\n?\s*<p class="site-footer__text">[\s\S]*?<\/p>/, m => text.trim()
    ? m.replace(/(<p class="site-footer__text">)[\s\S]*?(<\/p>)/, (_, open, close) => open + escape(text.trim()) + close)
    : '')
}
