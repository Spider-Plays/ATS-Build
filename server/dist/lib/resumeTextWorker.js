// Child process entry for resume text extraction (see extractInChildProcess in resumeParse.ts).
// A separate process, not a worker thread: pdf-parse loads native modules that crash inside
// worker threads, and a process can be killed outright when a file takes too long.
import { extractTextFromDocument } from './resumeText.js';
process.once('message', (msg) => {
    extractTextFromDocument(Buffer.from(msg.buffer), msg.kind).then((text) => process.send?.({ ok: true, text }, () => process.exit(0)), (err) => process.send?.({ ok: false, error: err instanceof Error ? err.message : String(err) }, () => process.exit(0)));
});
