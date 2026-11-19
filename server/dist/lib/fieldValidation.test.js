import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { candidateBodyError, zCtc, zEmail, zEmployeeCount, zExperience, zLinkedinOptional, zNoticePeriod, zOrgName, zPersonName, zPhone, zYearOfIncorporation, } from './fieldValidation.js';
const ok = (schema, v) => schema.safeParse(v).success;
describe('field validation rules', () => {
    it('names: letters and spaces only', () => {
        assert.ok(ok(zPersonName('N'), 'Ravi Kumar'));
        for (const bad of ['Ravi2', 'K. Ravi', "D'Souza", '<script>', ''])
            assert.ok(!ok(zPersonName('N'), bad), bad);
        assert.ok(!ok(zPersonName('N', 25), 'A'.repeat(26)));
    });
    it('email: letters, digits and . _ - only', () => {
        assert.ok(ok(zEmail(), 'ravi.k_1-x@acme.co.in'));
        for (const bad of ['a+b@x.com', 'a<b@x.com', "a'--@x.com", 'a..b@x.com', 'a@x', '@x.com']) {
            assert.ok(!ok(zEmail(), bad), bad);
        }
    });
    it('phone: 10-digit Indian mobile', () => {
        assert.ok(ok(zPhone(), '9876543210'));
        for (const bad of ['5876543210', '98765432101', '98765 43210', '+919876543210'])
            assert.ok(!ok(zPhone(), bad), bad);
    });
    it('CTC: numbers only, 1 to 1,00,00,000', () => {
        assert.ok(ok(zCtc('C'), '1,00,00,000'));
        assert.ok(ok(zCtc('C'), '2400000'));
        for (const bad of ['1,00,00,001', '24 LPA', '0', '-5'])
            assert.ok(!ok(zCtc('C'), bad), bad);
    });
    it('experience: up to 30 years and 11 months', () => {
        assert.ok(ok(zExperience(), '30 Years 11 Months'));
        for (const bad of ['31 Years 0 Months', '2 Years 12 Months', '5 years'])
            assert.ok(!ok(zExperience(), bad), bad);
    });
    it('company: letters and numbers, max 25', () => {
        assert.ok(ok(zOrgName('C'), 'Tech Mahindra 2'));
        for (const bad of ['A'.repeat(26), 'A&B', 'Acme Pvt. Ltd'])
            assert.ok(!ok(zOrgName('C'), bad), bad);
    });
    it('notice period: dropdown values only', () => {
        assert.ok(ok(zNoticePeriod(), '30 Days'));
        assert.ok(ok(zNoticePeriod(), 'Serving notice period (LWD: 2026-12-01)'));
        assert.ok(!ok(zNoticePeriod(), 'about a month'));
    });
    it('LinkedIn: must start with https://www.linkedin.com/', () => {
        assert.ok(ok(zLinkedinOptional(), 'https://www.linkedin.com/in/ravi-kumar'));
        assert.ok(ok(zLinkedinOptional(), ''));
        for (const bad of ['https://linkedin.com/in/r', 'http://www.linkedin.com/in/r', 'https://www.linkedin.com.evil.io/x']) {
            assert.ok(!ok(zLinkedinOptional(), bad), bad);
        }
    });
    it('vendor onboarding numbers', () => {
        assert.ok(ok(zEmployeeCount(), '1000000'));
        assert.ok(!ok(zEmployeeCount(), '1000001'));
        assert.ok(!ok(zYearOfIncorporation(), '1899'));
        assert.ok(ok(zYearOfIncorporation(), '2012'));
    });
    it('staff candidate updates skip unchanged legacy values', () => {
        const existing = { currentCTC: '24 LPA', phone: '9876543210' };
        assert.equal(candidateBodyError({ currentCTC: '24 LPA' }, existing), null);
        assert.match(candidateBodyError({ currentCTC: '25 LPA' }, existing) ?? '', /numbers only/);
        assert.match(candidateBodyError({ phone: '12345' }) ?? '', /10-digit/);
    });
});
import { offerLetterError, requirementBodyError, textError, zDesignation, zHttpsUrl, zIndustry, zLegalName, zProjectName, zReferenceContact, zStageLabel, zTeamSize, zTitle, zVendorCode, } from './fieldValidation.js';
import { enforceTextLimits } from '../middleware/textLimits.js';
describe('round 2 rules', () => {
    it('job titles allow . - / + # ( ) but not markup', () => {
        for (const good of ['C++ Developer', 'Sr. .NET Lead (Remote)', 'Full-Stack / DevOps', 'C# Lead'])
            assert.ok(ok(zTitle('T'), good), good);
        for (const bad of ['<b>Dev</b>', "Dev'; DROP", 'A'.repeat(101), '---'])
            assert.ok(!ok(zTitle('T'), bad), bad);
    });
    it('company / legal names allow . & -', () => {
        assert.ok(ok(zLegalName('C'), 'ABC Pvt. Ltd.'));
        assert.ok(ok(zLegalName('C'), 'Tata & Sons'));
        assert.ok(!ok(zLegalName('C'), 'Acme <Corp>'));
    });
    it('designation, industry, project, stage label, vendor code', () => {
        assert.ok(ok(zDesignation(), 'Sr. Manager - HR'));
        assert.ok(!ok(zDesignation(), 'M'));
        assert.ok(!ok(zDesignation(), 'Manager 2'));
        assert.ok(ok(zIndustry(), 'Banking & Finance'));
        assert.ok(ok(zProjectName(), 'Portal v2 - Phase 1/2'));
        assert.ok(ok(zStageLabel('L'), 'L1 - Tech/HR'));
        assert.ok(!ok(zStageLabel('L'), 'L1 (Tech)'));
        assert.ok(ok(zVendorCode(), 'ACME001'));
        assert.ok(!ok(zVendorCode(), 'acme'));
        assert.ok(!ok(zVendorCode(), 'ACME-001'));
        assert.ok(!ok(zVendorCode(), 'ABCDEFGHIJK'));
    });
    it('team size, reference contact, https links', () => {
        assert.ok(ok(zTeamSize(), '10000'));
        assert.ok(!ok(zTeamSize(), '10001'));
        assert.ok(!ok(zTeamSize(), '0'));
        assert.ok(ok(zReferenceContact(), '9876543210'));
        assert.ok(ok(zReferenceContact(), 'ref@client.com'));
        assert.ok(!ok(zReferenceContact(), 'call me'));
        assert.ok(ok(zHttpsUrl(), 'https://teams.microsoft.com/l/meetup-join/abc'));
        assert.ok(!ok(zHttpsUrl(), 'http://zoom.us/j/1'));
    });
    it('requirement body: CTC cap, experience 0–30, openings, unchanged legacy values skipped', () => {
        assert.match(requirementBodyError({ salaryBand: '10000001' }) ?? '', /1,00,00,000/);
        assert.equal(requirementBodyError({ salaryBand: '1,00,00,000' }), null);
        assert.match(requirementBodyError({ experienceMaxYears: 31 }) ?? '', /0 and 30/);
        assert.match(requirementBodyError({ openings: 1000 }) ?? '', /999/);
        assert.equal(requirementBodyError({ salaryBand: '15-20 LPA' }, { salaryBand: '15-20 LPA' }), null);
        assert.match(requirementBodyError({ title: 'Dev <script>' }) ?? '', /Job title/);
    });
    it('offer letter fields', () => {
        assert.equal(offerLetterError({ positionTitle: 'C++ Developer', reportingTime: '9:30 AM' }), null);
        assert.match(offerLetterError({ reportingTime: '930' }) ?? '', /Reporting time/);
        assert.match(offerLetterError({ clientSiteAddress: 'x'.repeat(301) }) ?? '', /300/);
    });
    it('text length helper and request-wide guard', () => {
        assert.equal(textError('Notes', 'x'.repeat(2000), 2000), null);
        assert.match(textError('Notes', 'x'.repeat(2001), 2000) ?? '', /2,000/);
        const run = (body) => {
            let status = 200;
            let payload = null;
            let nextCalled = false;
            const res = { status: (s) => ({ json: (p) => { status = s; payload = p; } }) };
            enforceTextLimits({ method: 'POST', body }, res, () => { nextCalled = true; });
            return { status, payload, nextCalled };
        };
        assert.ok(run({ notes: 'short' }).nextCalled);
        assert.equal(run({ notes: 'x'.repeat(2001) }).status, 400);
        assert.equal(run({ letterMeta: { candidateAddress: 'x'.repeat(301) } }).status, 400);
        assert.equal(run({ references: [{ engagementSummary: 'x'.repeat(2001) }] }).status, 400);
    });
});
