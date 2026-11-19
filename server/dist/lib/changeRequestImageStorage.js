import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
function resolveChangeRequestUploadDir() {
    const configured = process.env.CHANGE_REQUEST_UPLOAD_DIR?.trim();
    if (configured)
        return configured;
    if (process.env.NODE_ENV === 'production') {
        throw new Error('CHANGE_REQUEST_UPLOAD_DIR must be set in production (a private folder outside the web root).');
    }
    return path.join(os.tmpdir(), 'stitch-ats-change-requests');
}
export const CHANGE_REQUEST_UPLOAD_DIR = resolveChangeRequestUploadDir();
export const MAX_CHANGE_REQUEST_IMAGES = 5;
export const MAX_CHANGE_REQUEST_IMAGE_BYTES = 5 * 1024 * 1024;
const EXT_BY_MIME = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/gif': '.gif',
    'image/webp': '.webp',
};
const MIME_BY_EXT = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
};
export function isAllowedChangeRequestImage(mime, filename) {
    const ext = path.extname(filename).toLowerCase();
    return Boolean(MIME_BY_EXT[ext]) && (!mime || mime === 'application/octet-stream' || Boolean(EXT_BY_MIME[mime]));
}
/** Detects the real image type from its leading bytes; null when it is not a supported image. */
export function sniffImageMime(buffer) {
    if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
        return 'image/png';
    if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))
        return 'image/jpeg';
    const head = buffer.subarray(0, 6).toString('latin1');
    if (head === 'GIF87a' || head === 'GIF89a')
        return 'image/gif';
    if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') {
        return 'image/webp';
    }
    return null;
}
export function parseAttachments(raw) {
    try {
        const arr = JSON.parse(raw || '[]');
        return Array.isArray(arr) ? arr : [];
    }
    catch {
        return [];
    }
}
function requestDir(changeRequestId) {
    return path.join(CHANGE_REQUEST_UPLOAD_DIR, path.basename(changeRequestId));
}
function attachmentPath(changeRequestId, attachment) {
    return path.join(requestDir(changeRequestId), `${path.basename(attachment.id)}${EXT_BY_MIME[attachment.mime] ?? '.bin'}`);
}
export async function saveChangeRequestImages(changeRequestId, files) {
    if (files.length === 0)
        return [];
    await fs.mkdir(requestDir(changeRequestId), { recursive: true, mode: 0o700 });
    const saved = [];
    for (const file of files) {
        const attachment = {
            id: crypto.randomUUID(),
            fileName: path.basename(file.originalname).slice(0, 200),
            mime: file.mime,
            size: file.buffer.length,
        };
        await fs.writeFile(attachmentPath(changeRequestId, attachment), file.buffer, { mode: 0o600 });
        saved.push(attachment);
    }
    return saved;
}
export function changeRequestImagePath(changeRequestId, attachment) {
    return attachmentPath(changeRequestId, attachment);
}
export async function deleteChangeRequestImages(changeRequestId) {
    await fs.rm(requestDir(changeRequestId), { recursive: true, force: true }).catch(() => undefined);
}
