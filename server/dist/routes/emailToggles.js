import { Router } from 'express';
import { z } from 'zod';
import { requireActiveUser, requireAuth } from '../middleware/auth.js';
import { DEFAULT_EMAIL_COPY, EMAIL_COPY_PLACEHOLDERS, getEmailCopies, isWorkflowKey, saveEmailCopies, } from '../lib/emailCopy.js';
import { DEFAULT_EMAIL_TOGGLES, EMAIL_TOGGLE_KEYS, EMAIL_TOGGLE_LABELS, getEmailToggles, saveEmailToggles, } from '../lib/emailToggles.js';
import { getReportMailControls, saveReportMailControls } from '../lib/reportMail.js';
import { DEFAULT_WORKFLOW_TEMPLATES, WORKFLOW_MAIL_KEYS, WORKFLOW_SLOT_LABELS, WORKFLOW_SLOTS, getWorkflowTemplates, renderWorkflowPreview, } from '../lib/workflowMail.js';
const router = Router();
router.use(requireAuth, requireActiveUser);
function requireDeveloper(req, res, next) {
    if (req.auth?.role !== 'DEVELOPER') {
        res.status(403).json({ error: 'Only Developer can change email delivery' });
        return;
    }
    next();
}
router.get('/', requireDeveloper, async (_req, res) => {
    res.json({
        toggles: await getEmailToggles(),
        keys: EMAIL_TOGGLE_KEYS,
        labels: EMAIL_TOGGLE_LABELS,
    });
});
router.put('/', requireDeveloper, async (req, res) => {
    const toggles = z.record(z.string(), z.boolean()).parse(req.body.toggles);
    const saved = await saveEmailToggles(toggles, req.auth.userId);
    res.json({ toggles: saved, keys: EMAIL_TOGGLE_KEYS, labels: EMAIL_TOGGLE_LABELS });
});
router.post('/reset', requireDeveloper, async (req, res) => {
    const saved = await saveEmailToggles(DEFAULT_EMAIL_TOGGLES, req.auth.userId);
    res.json({ toggles: saved, keys: EMAIL_TOGGLE_KEYS, labels: EMAIL_TOGGLE_LABELS });
});
/** Everything the editor needs: wording, recipients, recipient chips and which emails have a live preview. */
async function copyPayload() {
    return {
        copies: await getEmailCopies(),
        placeholders: EMAIL_COPY_PLACEHOLDERS,
        slots: WORKFLOW_SLOTS,
        slotLabels: WORKFLOW_SLOT_LABELS,
        previewable: WORKFLOW_MAIL_KEYS,
    };
}
router.get('/copy', requireDeveloper, async (_req, res) => {
    res.json(await copyPayload());
});
/** Renders an email from unsaved wording. Available for emails whose body is admin-editable text. */
router.post('/copy/preview', requireDeveloper, async (req, res) => {
    const key = String(req.body?.key ?? '');
    if (!isWorkflowKey(key))
        return res.status(400).json({ error: 'This email has no preview' });
    const templates = await getWorkflowTemplates();
    const draft = z
        .object({ subject: z.string().max(300).optional(), body: z.string().max(8000).optional() })
        .parse(req.body?.copy ?? {});
    res.json(renderWorkflowPreview(key, { ...templates[key], ...draft }));
});
router.put('/copy', requireDeveloper, async (req, res) => {
    const copies = z
        .record(z.string(), z.object({
        subject: z.string().max(200, 'Subject can be at most 200 characters'),
        body: z.string().max(5000, 'Message can be at most 5,000 characters'),
        to: z.array(z.string()).max(20).default([]),
        cc: z.array(z.string()).max(20).default([]),
        bcc: z.array(z.string()).max(20).default([]),
        extraTo: z.array(z.string().email()).max(20).default([]),
        extraCc: z.array(z.string().email()).max(20).default([]),
        extraBcc: z.array(z.string().email()).max(20).default([]),
    }))
        .parse(req.body.copies);
    await saveEmailCopies(copies, req.auth.userId);
    res.json(await copyPayload());
});
router.post('/copy/reset', requireDeveloper, async (req, res) => {
    const cleared = Object.fromEntries(EMAIL_TOGGLE_KEYS.map((key) => {
        const workflow = isWorkflowKey(key) ? DEFAULT_WORKFLOW_TEMPLATES[key] : null;
        return [
            key,
            {
                ...DEFAULT_EMAIL_COPY[key],
                to: workflow ? [...workflow.to] : [],
                cc: workflow ? [...workflow.cc] : [],
                bcc: [],
                extraTo: [],
                extraCc: [],
                extraBcc: [],
            },
        ];
    }));
    await saveEmailCopies(cleared, req.auth.userId);
    res.json(await copyPayload());
});
router.get('/reports', requireDeveloper, async (_req, res) => {
    res.json(await getReportMailControls());
});
router.put('/reports', requireDeveloper, async (req, res) => {
    const body = req.body;
    const saved = await saveReportMailControls({
        openRequisitionSubject: String(body?.openRequisitionSubject ?? ''),
        aging: {
            extraTo: body?.aging?.extraTo ?? [],
            cc: body?.aging?.cc ?? [],
            bcc: body?.aging?.bcc ?? [],
            subject: String(body?.aging?.subject ?? ''),
        },
    }, req.auth.userId);
    res.json(saved);
});
export default router;
