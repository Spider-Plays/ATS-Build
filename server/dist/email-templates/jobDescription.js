/**
 * Job descriptions are plain text typed into a textarea. This reads them the same way the app does
 * (src/components/interviews/JobDescriptionReadable.tsx) so emails show real sections, paragraphs
 * and bullet lists instead of one block of text.
 */
const SECTION_TITLES = new Set([
    'about the role',
    'responsibilities',
    'key responsibilities',
    'must have',
    'must-have',
    'good to have',
    'good-to-have',
    'nice to have',
    'requirements',
    'qualifications',
    'skills',
    'what you will do',
    'what we look for',
]);
function isHeadingLine(line) {
    const trimmed = line.trim();
    if (!trimmed)
        return false;
    if (/^#{1,3}\s+\S/.test(trimmed))
        return true;
    if (/^\*\*[^*]+\*\*$/.test(trimmed))
        return true;
    const plain = trimmed.replace(/^#+\s*/, '').replace(/^\*\*|\*\*$/g, '').replace(/:$/, '').trim();
    return SECTION_TITLES.has(plain.toLowerCase());
}
function stripHeadingMarks(line) {
    return line.trim().replace(/^#{1,3}\s+/, '').replace(/^\*\*|\*\*$/g, '').replace(/:$/, '').trim();
}
const BULLET = /^\s*([•\-*–]|\d+[.)])\s+/;
export function parseJobDescription(text) {
    const parts = [];
    let paragraph = [];
    let list = [];
    const flushParagraph = () => {
        const joined = paragraph.join(' ').trim();
        if (joined)
            parts.push({ type: 'paragraph', text: joined });
        paragraph = [];
    };
    const flushList = () => {
        if (list.length)
            parts.push({ type: 'list', items: list });
        list = [];
    };
    for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
        const line = raw.trimEnd();
        if (!line.trim()) {
            flushParagraph();
            flushList();
        }
        else if (isHeadingLine(line)) {
            flushParagraph();
            flushList();
            parts.push({ type: 'heading', text: stripHeadingMarks(line) });
        }
        else if (BULLET.test(line) && line.replace(BULLET, '').trim()) {
            flushParagraph();
            list.push(line.replace(BULLET, '').trim());
        }
        else {
            flushList();
            paragraph.push(line.trim());
        }
    }
    flushParagraph();
    flushList();
    return parts;
}
