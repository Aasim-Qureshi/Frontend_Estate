// Centralized navigation/link registry for the Value Tech experience.
// This keeps all view labels and groupings in one place so the sidebar, layout,
// and the new Apps hub stay in sync.
const valueSystemGroups = {
  evaluationSources: {
    id: "evaluationSources",
    title: "Evaluation Sources",
    tabs: [
      {
        id: "word-copy",
        label: "Word Copy",
        description:
          "Duplicate Word report templates, optionally append images, and generate batch outputs.",
      },
      {
        id: "valuation-system",
        label: "Valuation System",
        description:
          "Create valuation folders, calculations, and report files from the valuation system.",
      },
      {
        id: "haraj",
        label: "Haraj Data",
        description:
          "Access and manage Haraj scraped data with advanced filtering and professional table display.",
      },
      {
        id: "haraj-scrape",
        label: "Haraj Scrape Data",
        description:
          "New Haraj scrape dataset with tags, pricing filters, and detailed modal insights.",
      },
      {
        id: "haraj-data-updated",
        label: "Haraj Data Updated",
        description:
          "Updated Haraj ads feed with backend filters, comments, and phone visibility.",
      },
      {
        id: "mobasher-data",
        label: "Mobasher Data",
        description:
          "Explore Mobasher ads with brand/model/year/fuel filters and detail insights.",
      },
      {
        id: "yalla-motor",
        label: "Yalla Motor Link",
        description:
          "Filter Yalla Motor listings, inspect scraped headers, and link back to the source.",
      },
    ],
  },
  uploadReports: {
    id: "uploadReports",
    title: "Upload Reports",
    tabs: [
      {
        id: "real-estate-upload",
        label: "Real Estate Upload",
        description: "Upload Real Estate Reports",
      },
      {
        id: "machines-equipments-upload",
        label: "Machines & Equipments",
        description: "Upload Machines & Equipments Reports",
      },
    ],
  },
  taqeemInfo: {
    id: "taqeemInfo",
    title: "Taqeem Info",
    tabs: [
      {
        id: "taqeem-login",
        label: "Taqeem Login",
        description: "Authenticate and connect to the Taqeem system.",
      },
      {
        id: "get-companies",
        label: "Get Companies",
        description: "Fetch and sync your companies from Taqeem.",
      },
      {
        id: "check-status",
        label: "Check Browser",
        description: "Check the browser status for Taqeem automation.",
      },
    ],
  },
  companyConsole: {
    id: "companyConsole",
    title: "Company Dashboard",
    tabs: [
      {
        id: "company-members",
        label: "Company Members",
        description: "Manage team accounts and permissions.",
      },
      {
        id: "company-statics",
        label: "Company Statics",
        description: "Track user and report activity for your company.",
      },
    ],
  },
  settings: {
    id: "settings",
    title: "Settings",
    tabs: [
      {
        id: "profile",
        label: "Profile",
        description: "Manage your profile, password, and account details.",
      },
      {
        id: "packages",
        label: "Packages",
        description: "Review and manage packages and subscriptions.",
      },
    ],
  },
  adminConsole: {
    id: "adminConsole",
    title: "Super Admin Console",
    tabs: [
      {
        id: "system-status",
        label: "System Operating Status",
        description: "Monitor and control system availability.",
      },
      {
        id: "system-updates",
        label: "System Updates",
        description: "Publish and manage system update releases.",
      },
      {
        id: "admin-packages",
        label: "Packages",
        description: "Manage packages and subscriptions.",
      },
      {
        id: "statics",
        label: "Statics",
        description: "Review system-wide statistics and activity.",
      },
    ],
  },
};

const valueSystemCards = [
  {
    id: "uploading-reports",
    title: "Uploading Reports",
    description:
      "Upload, validate, and manage valuation reports across domains.",
    groups: [
      "uploadReports",
      "taqeemInfo",
      "settings",
    ],
  },
  {
    id: "evaluation-sources",
    title: "Evaluation Sources",
    description: "Manage valuation sources, reports, and supporting tools.",
    groups: ["evaluationSources"],
  },
  {
    id: "company-console",
    title: "Company Dashboard",
    description: "Team members, access, and company statics in one hub.",
    groups: ["companyConsole"],
    defaultGroup: "companyConsole",
  },
  {
    id: "admin-console",
    title: "Super Admin",
    description:
      "System controls, updates, packages, and live statics in one command center.",
    groups: ["adminConsole"],
    defaultGroup: "adminConsole",
  },
];

const viewTitles = {
  apps: "Apps",
  "taqeem-login": "Taqeem Login",
  "get-companies": "Get Companies",
  "check-status": "Check Browser",
  "company-members": "Company Members",
  "company-statics": "Company Statics",
  profile: "Profile",
  packages: "Packages",
  tickets: "Contact technical support",
  "admin-packages": "Packages",
  "valuation-system": "Valuation System",
  "word-copy": "Word Copy",
  haraj: "Haraj",
  "haraj-data": "Haraj Data",
  "haraj-scrape": "Haraj Scrape Data",
  "haraj-data-updated": "Haraj Data Updated",
  "mobasher-data": "Mobasher Data",
  "yalla-motor": "Yalla Motor",
  "system-status": "System Operating Status",
  "system-updates": "System Updates",
  statics: "Statics",
  "coming-soon": "Coming Soon",
  "machines-equipments-upload": "Machines & Equipments",
};

const allValueSystemViews = [
  ...Object.values(valueSystemGroups).flatMap((group) =>
    group.tabs.map((tab) => tab.id),
  ),
];

const isValueSystemView = (viewId) => allValueSystemViews.includes(viewId);

// Helper maps to lookup group and tab metadata by tab id
const tabToGroup = allValueSystemViews.reduce((acc, tabId) => {
  const groupEntry = Object.values(valueSystemGroups).find((g) =>
    g.tabs.some((t) => t.id === tabId),
  );
  if (groupEntry) acc[tabId] = groupEntry.id;
  return acc;
}, {});

const findTabInfo = (tabId) => {
  for (const group of Object.values(valueSystemGroups)) {
    const tab = group.tabs.find((t) => t.id === tabId);
    if (tab) {
      return { groupId: group.id, groupTitle: group.title, tab };
    }
  }
  return null;
};

module.exports = {
  valueSystemGroups,
  valueSystemCards,
  viewTitles,
  allValueSystemViews,
  isValueSystemView,
  tabToGroup,
  findTabInfo,
};
