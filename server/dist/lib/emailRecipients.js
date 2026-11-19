import { prisma } from './prisma.js';
export async function getUserEmailsByIds(userIds) {
    const unique = [...new Set(userIds.filter(Boolean))];
    if (unique.length === 0)
        return [];
    const users = await prisma.user.findMany({
        where: { id: { in: unique }, status: 'ACTIVE' },
        select: { id: true, email: true, name: true },
    });
    return users;
}
export async function getRequirementRecruiterEmails(requirementId) {
    if (!requirementId)
        return [];
    const requirement = await prisma.requirement.findUnique({
        where: { id: requirementId },
        select: { recruiters: true, createdBy: true, hiringManager: true },
    });
    if (!requirement)
        return [];
    const recruiterIds = JSON.parse(requirement.recruiters || '[]');
    const ids = [...new Set([...recruiterIds, requirement.createdBy, requirement.hiringManager].filter(Boolean))];
    const users = await getUserEmailsByIds(ids);
    return users.map((u) => ({ email: u.email, name: u.name }));
}
/** Resolve hiring manager stored as user id or display name. */
async function resolveHiringManagerRecipients(hiringManager) {
    const ref = (hiringManager ?? '').trim();
    if (!ref)
        return [];
    const byId = await getUserEmailsByIds([ref]);
    if (byId.length > 0)
        return byId.map((u) => ({ email: u.email, name: u.name }));
    const byName = await prisma.user.findMany({
        where: {
            status: 'ACTIVE',
            role: 'HIRING_MANAGER',
            name: { equals: ref, mode: 'insensitive' },
        },
        select: { email: true, name: true },
    });
    return byName;
}
/**
 * TA Managers (role), assigned recruiters, and the named hiring manager
 * for requirement SLA ageing alerts (20 / 40 days).
 */
export async function getRequirementAgingAlertRecipients(requirement) {
    let recruiterIds = [];
    try {
        const parsed = JSON.parse(requirement.recruiters || '[]');
        recruiterIds = Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    }
    catch {
        recruiterIds = [];
    }
    const [hrManagers, recruiters, hiringManagers] = await Promise.all([
        getUserEmailsByRoles(['TA_MANAGER']),
        getUserEmailsByIds(recruiterIds),
        resolveHiringManagerRecipients(requirement.hiringManager),
    ]);
    const seen = new Set();
    const out = [];
    for (const u of [...hrManagers, ...recruiters.map((r) => ({ email: r.email, name: r.name })), ...hiringManagers]) {
        const key = u.email.trim().toLowerCase();
        if (!key || seen.has(key))
            continue;
        seen.add(key);
        out.push({ email: u.email, name: u.name });
    }
    return out;
}
export async function getInterviewerUsers(interviewerIdsJson) {
    let ids = [];
    try {
        ids = JSON.parse(interviewerIdsJson || '[]');
    }
    catch {
        ids = [];
    }
    const users = await getUserEmailsByIds(ids);
    return users.map((u) => ({ email: u.email, name: u.name }));
}
export async function getVendorUserEmails(vendorId) {
    const users = await prisma.user.findMany({
        where: { vendorId, status: 'ACTIVE', role: 'VENDOR' },
        select: { email: true, name: true },
    });
    return users;
}
/** Resolve a user stored as an id or a display name. */
async function emailsForUserRef(ref) {
    const value = (ref ?? '').trim();
    if (!value)
        return [];
    const byId = await getUserEmailsByIds([value]);
    if (byId.length)
        return byId.map((u) => u.email);
    const byName = await prisma.user.findMany({
        where: { status: 'ACTIVE', name: { equals: value, mode: 'insensitive' } },
        select: { email: true },
    });
    return byName.map((u) => u.email);
}
/** Role and tag chips. Vendor is only the portal users of the vendor this email is about. */
export async function emailsForRoleSlots(slots, contextOrVendorId) {
    const ctx = contextOrVendorId && typeof contextOrVendorId === 'object' ? contextOrVendorId : { vendorId: contextOrVendorId ?? null };
    const vendorId = ctx.vendorId;
    const wanted = new Set(slots);
    const emails = [];
    if (wanted.has('admin'))
        emails.push(...(await getUserEmailsByRoles(['ADMIN'])).map((user) => user.email));
    if (wanted.has('recruiter') || wanted.has('hiring_manager') || wanted.has('account_manager')) {
        const requirement = ctx.requirementId
            ? await prisma.requirement.findUnique({
                where: { id: ctx.requirementId },
                select: { recruiters: true, hiringManager: true, accountManager: true },
            })
            : null;
        if (wanted.has('recruiter') && requirement) {
            let ids = [];
            try {
                const parsed = JSON.parse(requirement.recruiters || '[]');
                ids = Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
            }
            catch {
                ids = [];
            }
            emails.push(...(await getUserEmailsByIds(ids)).map((user) => user.email));
        }
        if (wanted.has('hiring_manager'))
            emails.push(...(await emailsForUserRef(ctx.hiringManager ?? requirement?.hiringManager)));
        if (wanted.has('account_manager'))
            emails.push(...(await emailsForUserRef(ctx.accountManager ?? requirement?.accountManager)));
    }
    if (wanted.has('vendor') && vendorId) {
        const portalUsers = await prisma.user.findMany({
            where: { role: 'VENDOR', status: 'ACTIVE', vendorId },
            select: { email: true },
        });
        emails.push(...portalUsers.map((user) => user.email));
    }
    if (wanted.has('hr_head'))
        emails.push(...(await getUserEmailsByRoles(['HR_HEAD'])).map((user) => user.email));
    if (wanted.has('ta_manager'))
        emails.push(...(await getUserEmailsByRoles(['TA_MANAGER'])).map((user) => user.email));
    if (wanted.has('ta_operation') || wanted.has('referral_team')) {
        const users = await prisma.user.findMany({
            where: { status: 'ACTIVE' },
            select: { email: true, permissions: true },
        });
        for (const user of users) {
            let tags = [];
            try {
                tags = JSON.parse(user.permissions || '[]');
            }
            catch {
                tags = [];
            }
            if (!Array.isArray(tags))
                continue;
            if (wanted.has('ta_operation') && tags.includes('ta_operation'))
                emails.push(user.email);
            if (wanted.has('referral_team') && tags.includes('employee_referral'))
                emails.push(user.email);
        }
    }
    return emails;
}
export async function getUserEmailsByRoles(roles) {
    const users = await prisma.user.findMany({
        where: { role: { in: roles }, status: 'ACTIVE' },
        select: { email: true, name: true },
    });
    return users;
}
/** Hiring manager, account manager, and leadership for business requirement stage alerts. */
export async function getBusinessRequirementStageNotificationRecipients(businessReq) {
    return getBusinessRequirementNotificationRecipients(businessReq, [
        'ADMIN',
        'TA_MANAGER',
        'HR_HEAD',
    ]);
}
/** Recipients when a role is added on a client card after SOW. */
export async function getLinkedRequirementCreatedNotificationRecipients(businessReq) {
    return getBusinessRequirementNotificationRecipients(businessReq, [
        'ADMIN',
        'TA_MANAGER',
        'HR_HEAD',
    ]);
}
async function getBusinessRequirementNotificationRecipients(businessReq, roles) {
    const stakeholderIds = [businessReq.accountManager, businessReq.hiringManager].filter(Boolean);
    const [stakeholders, roleUsers] = await Promise.all([
        getUserEmailsByIds(stakeholderIds),
        getUserEmailsByRoles(roles),
    ]);
    const seen = new Set();
    const out = [];
    for (const u of [...stakeholders, ...roleUsers]) {
        if (!u.email || seen.has(u.email))
            continue;
        seen.add(u.email);
        out.push({ email: u.email, name: u.name });
    }
    return out;
}
