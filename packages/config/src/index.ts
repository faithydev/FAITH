/** Platform constants shared by the API, the worker, the web app and the seed. */

export const LOCALES = ['uz', 'ru', 'en', 'tr', 'kk', 'ar', 'zh', 'es'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'uz';
export const RTL_LOCALES: readonly Locale[] = ['ar'];
export const LOCALE_LABELS: Record<Locale, string> = {
  uz: 'Oʻzbekcha',
  ru: 'Русский',
  en: 'English',
  tr: 'Türkçe',
  kk: 'Қазақша',
  ar: 'العربية',
  zh: '简体中文',
  es: 'Español',
};
/** BCP-47 tags used for Intl number, date and currency formatting. */
export const LOCALE_TAGS: Record<Locale, string> = {
  uz: 'uz-Latn-UZ',
  ru: 'ru-RU',
  en: 'en-US',
  tr: 'tr-TR',
  kk: 'kk-KZ',
  ar: 'ar',
  zh: 'zh-CN',
  es: 'es-ES',
};

/** Fixed business rule: 3.5% commission on eligible completed sales, in basis points. */
export const DEFAULT_COMMISSION_BPS = 350;

export const SETTING_KEYS = {
  commissionBps: 'finance.commissionBps',
  appCommissionBps: 'finance.appCommissionBps',
  rewardHoldDays: 'rewards.holdDays',
  defaultCurrency: 'finance.defaultCurrency',
  /** One device per account: a new sign-in ends the others. Staff accounts are exempt. */
  singleDevice: 'security.singleDevice',
  /** Where payers send money that goes to FAITH itself (Pro, courses): { enabled, cardNumber, cardHolder, bankName, note }. */
  transferAccount: 'payments.transferAccount',
  /** FAITH's own crypto wallet for the same payments: { enabled, network: 'TON', address, usdt, ton, note }. */
  cryptoWallet: 'payments.cryptoWallet',
} as const;

/**
 * Settings that say where FAITH's own money goes. Only a founder changes them, and only through
 * their own checked forms (fresh sign-in, validated details), never the general settings editor.
 */
export const PAYOUT_TARGET_SETTINGS: readonly string[] = [SETTING_KEYS.transferAccount, SETTING_KEYS.cryptoWallet];

// ---------------------------------------------------------------------------
// Personas, roles and workspaces
// ---------------------------------------------------------------------------

export const PERSONAS = [
  'discover', 'job', 'services', 'sell', 'create', 'brand', 'build', 'business',
] as const;
export type Persona = (typeof PERSONAS)[number];

export const WORKSPACES = [
  'buyer', 'seller', 'creator', 'work', 'freelance', 'brand', 'developer', 'campus', 'admin',
] as const;
export type Workspace = (typeof WORKSPACES)[number];

export const ROLE_KEYS = [
  'customer', 'job_seeker', 'freelancer', 'seller', 'creator', 'developer', 'brand',
  'business_owner', 'university', 'educator', 'student',
  'moderator', 'finance', 'support', 'dispatcher', 'super_support', 'admin', 'super_admin', 'founder',
] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const PERSONA_ROLE: Record<Persona, RoleKey> = {
  discover: 'customer',
  job: 'job_seeker',
  services: 'freelancer',
  sell: 'seller',
  create: 'creator',
  brand: 'brand',
  build: 'developer',
  business: 'business_owner',
};

export const ROLE_WORKSPACES: Partial<Record<RoleKey, Workspace[]>> = {
  customer: ['buyer'],
  job_seeker: ['work'],
  freelancer: ['freelance'],
  seller: ['seller'],
  creator: ['creator'],
  developer: ['developer'],
  brand: ['brand'],
  business_owner: ['seller', 'brand'],
  university: ['campus', 'creator', 'seller'],
  educator: ['campus', 'creator'],
  student: ['campus'],
  moderator: ['admin'],
  finance: ['admin'],
  support: ['admin'],
  dispatcher: ['admin'],
  super_support: ['admin'],
  admin: ['admin'],
  super_admin: ['admin'],
  founder: ['admin'],
};

/** Roles a person may grant to themselves. Everything else requires an administrator. */
export const SELF_ASSIGNABLE_ROLES: readonly RoleKey[] = [
  'customer', 'job_seeker', 'freelancer', 'seller', 'creator', 'developer', 'brand', 'business_owner',
];
export const STAFF_ROLES: readonly RoleKey[] = ['moderator', 'finance', 'support', 'dispatcher', 'super_support', 'admin', 'super_admin', 'founder'];
/**
 * Staff roles that may be promised to an email address before its owner signs up. Only the
 * founder promises super_admin; nobody promises founder (FOUNDER_EMAILS and the launch reset's
 * team list name the founder).
 */
export const INVITABLE_ROLES: readonly RoleKey[] = ['super_admin', 'super_support', 'dispatcher', 'support', 'moderator', 'finance', 'admin'];
/**
 * The founder and CEO: everything a super admin does, plus what only the owner of FAITH may do:
 * capture the screen, change where FAITH's money goes (its card and its crypto wallet), remove
 * every other account, run the launch reset, and name or remove super admins.
 */
export const FOUNDER_ROLE = 'founder' satisfies RoleKey;
/** Permissions only the founder holds. Everything else under `admin.` a super admin has too. */
export const FOUNDER_ONLY_PERMISSIONS = ['admin.launch.reset'] as const;

/**
 * Roles that come with a verified organization rather than with Pro: the university's own
 * account, its teachers and its students. Nobody can give them to themselves; they are granted
 * when FAITH verifies the organization, or by that organization for its own people.
 */
export const CAMPUS_ROLES: readonly RoleKey[] = ['university', 'educator', 'student'];

/** Kinds of organization that run a campus (students, teachers, courses, news and events). */
export const CAMPUS_ORG_TYPES = ['UNIVERSITY', 'LEARNING_CENTER'] as const;

/**
 * "FAITH Verified" badges. A Pro subscriber picks exactly one role at checkout; that role is
 * unlocked and its badge appears on the profile within BADGE_GRANT_HOURS. "founder" is kept for
 * the platform owners and can never be asked for.
 */
export const BADGE_KINDS = ['customer', 'job_seeker', 'freelancer', 'seller', 'creator', 'brand', 'developer'] as const;
export type BadgeKind = (typeof BADGE_KINDS)[number] | 'founder';
export const BADGE_GRANT_HOURS = 24;

/** Free accounts browse and buy. Every other role works only while Pro is active (staff excepted). */
export const FREE_ROLES: readonly RoleKey[] = ['customer'];

export const PERMISSIONS = [
  'marketplace.buy',
  'store.manage',
  'product.manage',
  'order.sell.read',
  'refund.manage',
  'payout.request',
  'campaign.manage',
  'campaign.participate',
  'job.post',
  'job.apply',
  'service.manage',
  'course.manage',
  'community.manage',
  'app.manage',
  'apikey.manage',
  'webhook.manage',
  'admin.access',
  'admin.users.read',
  'admin.users.write',
  'admin.roles.write',
  'admin.marketplace.moderate',
  'admin.rewards.moderate',
  'admin.jobs.moderate',
  'admin.apps.review',
  'admin.ads.moderate',
  'admin.verification.review',
  'admin.finance.read',
  'admin.finance.write',
  'admin.settings.write',
  'admin.flags.write',
  'admin.audit.read',
  'admin.support',
  'admin.support.chat',
  'admin.support.dispatch',
  'admin.payments.confirm',
  'admin.staff.invite',
  'admin.launch.reset',
  'org.manage',
  'org.teach',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const STAFF_BASE: Permission[] = ['admin.access'];
export const ROLE_PERMISSIONS: Record<RoleKey, readonly Permission[]> = {
  customer: ['marketplace.buy'],
  job_seeker: ['job.apply'],
  freelancer: ['service.manage', 'payout.request'],
  seller: ['store.manage', 'product.manage', 'order.sell.read', 'refund.manage', 'payout.request', 'course.manage', 'community.manage'],
  creator: ['campaign.participate', 'course.manage', 'community.manage', 'store.manage', 'product.manage', 'order.sell.read', 'refund.manage', 'payout.request'],
  developer: ['app.manage', 'apikey.manage', 'webhook.manage', 'payout.request'],
  brand: ['campaign.manage', 'job.post'],
  business_owner: ['store.manage', 'product.manage', 'order.sell.read', 'refund.manage', 'payout.request', 'campaign.manage', 'job.post'],
  university: ['org.manage', 'org.teach', 'course.manage', 'community.manage', 'store.manage', 'product.manage', 'order.sell.read', 'refund.manage', 'payout.request', 'job.post'],
  educator: ['org.teach', 'course.manage', 'community.manage'],
  student: ['marketplace.buy'],
  moderator: [...STAFF_BASE, 'admin.users.read', 'admin.marketplace.moderate', 'admin.rewards.moderate', 'admin.jobs.moderate', 'admin.apps.review', 'admin.ads.moderate', 'admin.verification.review'],
  finance: [...STAFF_BASE, 'admin.finance.read', 'admin.finance.write', 'admin.audit.read', 'admin.payments.confirm'],
  support: [...STAFF_BASE, 'admin.users.read', 'admin.support', 'admin.support.chat'],
  /** Online dispatcher: watches the live support queue and hands each chat to the right person. */
  dispatcher: [...STAFF_BASE, 'admin.users.read', 'admin.support', 'admin.support.chat', 'admin.support.dispatch'],
  /** Support lead: every support tool, plus document checks and confirming transfers to FAITH. */
  super_support: [...STAFF_BASE, 'admin.users.read', 'admin.support', 'admin.support.chat', 'admin.support.dispatch', 'admin.verification.review', 'admin.payments.confirm', 'admin.finance.read', 'admin.marketplace.moderate', 'admin.audit.read'],
  admin: [...STAFF_BASE, 'admin.users.read', 'admin.users.write', 'admin.marketplace.moderate', 'admin.rewards.moderate', 'admin.jobs.moderate', 'admin.apps.review', 'admin.ads.moderate', 'admin.verification.review', 'admin.finance.read', 'admin.settings.write', 'admin.flags.write', 'admin.audit.read', 'admin.support', 'admin.support.chat', 'admin.support.dispatch', 'admin.payments.confirm'],
  super_admin: PERMISSIONS.filter((p) => p.startsWith('admin.') && !(FOUNDER_ONLY_PERMISSIONS as readonly string[]).includes(p)),
  founder: PERMISSIONS.filter((p) => p.startsWith('admin.')),
};

// ---------------------------------------------------------------------------
// Subscription entitlements
// ---------------------------------------------------------------------------

export const FEATURES = [
  'analytics.advanced',
  'automation.advanced',
  'integrations.extended',
  'storefront.customDomain',
  'storefront.premium',
  'ai.businessTools',
  'crm.advanced',
  'team.features',
  'reports.advanced',
  'support.priority',
] as const;
export type Feature = (typeof FEATURES)[number];

export const FREE_LIMITS = { products: 25, automations: 2, aiRequestsPerDay: 10 } as const;
export const PRO_LIMITS = { products: 1000, automations: 50, aiRequestsPerDay: 500 } as const;

// ---------------------------------------------------------------------------
// Live: chat, voice rooms, meetings, broadcasts
// ---------------------------------------------------------------------------

/** Reactions offered on chat messages and during broadcasts; the API refuses anything else. */
export const LIVE_REACTIONS = ['👍', '❤️', '😂', '🔥', '🎉', '😮', '😢', '👏', '🙏', '💯', '🚀', '👀'] as const;
export type LiveReaction = (typeof LIVE_REACTIONS)[number];

/**
 * People per room at once. LiveKit Cloud's free plan caps a whole project at 100 concurrent
 * participants; a self-hosted server is limited only by its machine.
 */
export const LIVE_LIMITS = { meeting: 100, voice: 50, channelsPerCommunity: 50, openMeetingsPerHost: 20 } as const;

/** Modules that exist as data and API but are switched by flag until infrastructure exists. */
export const FLAGS = {
  liveStreaming: 'creator.liveStreaming',
  videoTranscoding: 'creator.videoTranscoding',
  physicalProducts: 'marketplace.physicalProducts',
  aiAutopilot: 'ai.autopilot',
  futureLab: 'lab.enabled',
} as const;

// ---------------------------------------------------------------------------
// Onboarding
// ---------------------------------------------------------------------------

export type OnboardingQuestion = {
  key: string;
  kind: 'single' | 'multi' | 'text';
  options?: readonly string[];
};

export const ONBOARDING_QUESTIONS: Partial<Record<Persona, readonly OnboardingQuestion[]>> = {
  sell: [
    { key: 'productTypes', kind: 'multi', options: ['digital', 'physical', 'subscriptions', 'services'] },
    { key: 'entity', kind: 'single', options: ['individual', 'organization'] },
    { key: 'country', kind: 'text' },
    { key: 'hasBrand', kind: 'single', options: ['yes', 'no'] },
  ],
  build: [
    { key: 'stack', kind: 'text' },
    { key: 'publishApps', kind: 'single', options: ['yes', 'no', 'unsure'] },
    { key: 'sellTemplates', kind: 'single', options: ['yes', 'no'] },
    { key: 'teamMode', kind: 'single', options: ['individual', 'team'] },
  ],
  job: [
    { key: 'field', kind: 'text' },
    { key: 'experience', kind: 'single', options: ['entry', 'mid', 'senior', 'lead'] },
    { key: 'workplace', kind: 'single', options: ['remote', 'local', 'either'] },
    { key: 'languages', kind: 'text' },
  ],
  create: [
    { key: 'platforms', kind: 'multi', options: ['youtube', 'tiktok', 'instagram', 'other'] },
    { key: 'contentType', kind: 'multi', options: ['clips', 'ugc', 'education', 'entertainment'] },
  ],
  services: [
    { key: 'field', kind: 'text' },
    { key: 'experience', kind: 'single', options: ['entry', 'mid', 'senior', 'lead'] },
  ],
  brand: [
    { key: 'entity', kind: 'single', options: ['brand', 'agency'] },
    { key: 'goal', kind: 'multi', options: ['views', 'leads', 'sales', 'testing'] },
  ],
  business: [
    { key: 'stage', kind: 'single', options: ['idea', 'launched', 'growing'] },
    { key: 'teamSize', kind: 'single', options: ['solo', 'small', 'medium', 'large'] },
  ],
};

export const API_SCOPES = [
  'products:read', 'orders:read', 'campaigns:read', 'profile:read', 'webhooks:manage',
] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export const WEBHOOK_EVENTS = [
  'order.paid', 'order.refunded', 'product.published', 'submission.approved', 'app.installed', 'app.uninstalled',
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/** Permissions an app can request from an installing user. */
export const APP_PERMISSIONS = [
  'read:store', 'read:products', 'read:orders', 'write:products', 'read:analytics', 'read:customers',
] as const;
export type AppPermission = (typeof APP_PERMISSIONS)[number];
