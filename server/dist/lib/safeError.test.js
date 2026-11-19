import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isInternalError, messageOrRethrow } from './safeError.js';
import { ResumeReadError, resumeReadErrorMessage } from './resumeParse.js';
class FakePrismaError extends Error {
    constructor(message) {
        super(message);
        this.name = 'PrismaClientKnownRequestError';
    }
}
function fsError() {
    const err = new Error("ENOENT: no such file or directory, open 'C:\\secret\\path.txt'");
    err.errno = -2;
    err.syscall = 'open';
    return err;
}
describe('isInternalError', () => {
    it('treats database, file-system and programming errors as internal', () => {
        assert.equal(isInternalError(new FakePrismaError('Invalid `prisma.user.findMany()` invocation in C:\\app')), true);
        assert.equal(isInternalError(fsError()), true);
        assert.equal(isInternalError(new TypeError("Cannot read properties of undefined (reading 'id')")), true);
        assert.equal(isInternalError('a thrown string'), true);
    });
    it('treats business-rule errors as safe to show', () => {
        assert.equal(isInternalError(new Error('You cannot edit this offer at its current stage')), false);
        assert.equal(isInternalError(new ResumeReadError('This DOCX is too large to read.')), false);
    });
});
describe('messageOrRethrow', () => {
    it('returns the business-rule message', () => {
        assert.equal(messageOrRethrow(new Error('A comment is required'), 'fallback'), 'A comment is required');
    });
    it('falls back when the message is empty', () => {
        assert.equal(messageOrRethrow(new Error(''), 'Not allowed'), 'Not allowed');
    });
    it('rethrows internal errors so they never reach the client', () => {
        const err = new FakePrismaError('Invalid `prisma.offer.update()` invocation');
        assert.throws(() => messageOrRethrow(err, 'Not allowed'), (thrown) => thrown === err);
        assert.throws(() => messageOrRethrow(fsError(), 'Not allowed'));
    });
});
describe('resumeReadErrorMessage', () => {
    it('passes through messages written for uploaders', () => {
        assert.equal(resumeReadErrorMessage(new ResumeReadError('This file is not a valid DOCX document')), 'This file is not a valid DOCX document');
    });
    it('hides parser-library and database errors behind a fixed message', () => {
        const fixed = 'Could not read this file. Try saving it again as a simple PDF or DOCX.';
        assert.equal(resumeReadErrorMessage(new Error('Invalid PDF structure at offset 1234')), fixed);
        assert.equal(resumeReadErrorMessage(new FakePrismaError('Invalid `prisma.skill.findMany()`')), fixed);
    });
});
