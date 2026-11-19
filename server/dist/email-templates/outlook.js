import { TABLE, escapeHtml as esc } from './tokens.js';
/**
 * Classic Outlook for Windows (the desktop app) renders email with Word. Word draws VML shapes
 * unreliably — in practice they came out empty: headers lost their colour, tiles lost their
 * icon, and buttons lost their label. So classic Outlook gets plain tables with background
 * colours and cell padding instead: square corners, but every colour, label and link shows.
 *
 * Every other client (Outlook on the web, new Outlook, Gmail, Apple Mail, phones) keeps the
 * rounded CSS version. Content is always rendered once; only the wrapper differs.
 */
export const ifMso = (html) => `<!--[if mso]>${html}<![endif]-->`;
export const notMso = (html) => `<!--[if !mso]><!-->${html}<!--<![endif]-->`;
/** Outlook ignores margins on most elements; spacer rows stand in for them. */
const msoGap = (h) => h > 0 ? ifMso(`<table ${TABLE} width="100%"><tr><td height="${h}" style="height:${h}px;font-size:1px;line-height:${h}px;">&nbsp;</td></tr></table>`) : '';
/** A left accent bar in `css` (callouts) is carried over to Outlook's cell. */
function accentBorder(css) {
    return /border-left:\s*[^;]+;/.exec(css ?? '')?.[0] ?? '';
}
/** Rounded panel: a CSS div everywhere, a plain coloured table cell in classic Outlook. */
export function roundedBox(o) {
    const [t, r, b, l] = o.padding;
    const [mt, mb] = o.margin ?? [0, 0];
    const filled = o.fill !== 'none';
    const border = o.stroke ? `border:1px ${o.dashed ? 'dashed' : 'solid'} ${o.stroke};` : '';
    const msoOpen = `<table ${TABLE} width="100%" style="width:100%;"><tr><td ${filled ? `bgcolor="${o.fill}" ` : ''}style="${filled ? `background-color:${o.fill};` : ''}${border}${accentBorder(o.css)}padding:${t}px ${r}px ${b}px ${l}px;">`;
    const css = `${filled ? `background-color:${o.fill};` : ''}${border}border-radius:${o.radius}px;padding:${t}px ${r}px ${b}px ${l}px;margin:${mt}px 0 ${mb}px;${o.css ?? ''}`;
    return `${msoGap(mt)}${ifMso(msoOpen)}${notMso(`<div style="${css}">`)}${o.html}${notMso('</div>')}${ifMso('</td></tr></table>')}${msoGap(mb)}`;
}
const MSO_FONT = `'Segoe UI',Arial,sans-serif`;
/**
 * Button / badge / chip. Buttons (with `href`) get a classic-Outlook table whose cell carries the
 * colour and padding — Word ignores padding on links — so the label is always readable and the
 * whole button is the right size. Badges are text with a shaded background there.
 */
export function pill(o, cssHtml) {
    const text = o.uppercase ? o.label.toUpperCase() : o.label;
    const spacing = o.letterSpacingEm ? `letter-spacing:${o.letterSpacingEm}em;` : '';
    const font = `font-family:${MSO_FONT};font-size:${o.fontSize}px;font-weight:${o.fontWeight ?? 700};${spacing}`;
    if (o.href) {
        const padY = Math.max(4, Math.round((o.height - o.fontSize * 1.3) / 2));
        const border = o.stroke ? `border:1px ${o.dashed ? 'dashed' : 'solid'} ${o.stroke};` : '';
        const msoButton = `<table ${TABLE}><tr><td align="center" bgcolor="${o.fill}" style="background-color:${o.fill};${border}padding:${padY}px ${o.padX}px;"><a href="${esc(o.href)}" target="_blank" style="${font}color:${o.color};text-decoration:none;"><font color="${o.color}">${esc(text)}</font></a></td></tr></table>`;
        return `${ifMso(msoButton)}${notMso(cssHtml)}`;
    }
    const msoBadge = `<span style="${font}background-color:${o.fill};color:${o.color};mso-highlight:${o.fill};"><font color="${o.color}">&nbsp;${esc(text)}&nbsp;</font></span>`;
    return `${ifMso(msoBadge)}${notMso(cssHtml)}`;
}
/**
 * Fixed-size shape (avatar, tile, number dot, logo mark). Callers pass a table-cell version with
 * a background colour and centred content, which every client including Word draws correctly,
 * so it is used everywhere. `o` is kept for the callers' sizing.
 */
export function fixedShape(_o, cssHtml) {
    return cssHtml;
}
/** Card header with only its top corners rounded; a plain coloured cell in classic Outlook. */
export function topRoundedPanel(o) {
    const [t, r, b, l] = o.padding;
    const msoOpen = `<table ${TABLE} width="100%" style="width:100%;"><tr><td bgcolor="${o.fill}" style="background-color:${o.fill};padding:${t}px ${r}px ${b}px ${l}px;">`;
    return `${ifMso(msoOpen)}${notMso(`<div${o.className ? ` class="${o.className}"` : ''} style="${o.css}">`)}${o.html}${notMso('</div>')}${ifMso('</td></tr></table>')}`;
}
/** Classic Outlook draws square cards now, so there are no corner pieces to add. */
export function msoBottomCornersRow(_o) {
    return '';
}
