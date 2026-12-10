const SUPER_ADMIN_PHONE = '000';

// Views only the super admin may open (none at the moment).
const ADMIN_ONLY_VIEW_IDS = new Set([]);

const isSuperAdminUser = (user) => String(user?.phone || '').trim() === SUPER_ADMIN_PHONE;

const canAccessView = (viewId, user) => {
    if (!viewId) return true;
    if (!ADMIN_ONLY_VIEW_IDS.has(viewId)) return true;
    return isSuperAdminUser(user);
};

const canAccessGroup = () => true;

const filterTabsByAccess = (tabs = [], user) =>
    (Array.isArray(tabs) ? tabs : []).filter((tab) => canAccessView(tab?.id, user));

const getFirstAccessibleTabId = (tabs = [], user) =>
    filterTabsByAccess(tabs, user)[0]?.id || null;

export {
    SUPER_ADMIN_PHONE,
    ADMIN_ONLY_VIEW_IDS,
    isSuperAdminUser,
    canAccessView,
    canAccessGroup,
    filterTabsByAccess,
    getFirstAccessibleTabId
};
