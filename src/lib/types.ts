export type Role =
  | "super_admin"
  | "institution_admin"
  | "hr"
  | "regional_director"
  | "branch_manager"
  | "supervisor"
  | "employee"
  | "auditor";

export type Density = "compact" | "comfortable" | "spacious";
export type MotionLevel = "subtle" | "expressive";
export type ColorMode = "light" | "dark";

export type Palette = {
  bg: string;
  bg2: string;
  ink: string;
  muted: string;
  surface: string;
  line: string;
  primary: string;
  secondary: string;
  accent: string;
  success: string;
  warning: string;
  danger: string;
};

export type PackTheme = {
  light: Palette;
  dark: Palette;
  radius: string;
  fontDisplay: string;
  fontBody: string;
  density: Density;
  glass: string;
  shadow: string;
  motion: MotionLevel;
  defaultMode: ColorMode;
  background: "mesh" | "solid" | "texture";
};

export type ApproverRole =
  | "supervisor"
  | "branch_manager"
  | "regional_hr"
  | "hr"
  | "executive";

export type WorkflowRule = {
  id: string;
  label: string;
  typeKeys?: string[];
  minDays?: number;
  maxDays?: number;
  steps: ApproverRole[];
  /** Optional branch/unit scope. When omitted, the rule applies institution-wide. */
  unitId?: string;
  unitName?: string;
};

export type BranchApprovalConfig = {
  unitId: string;
  unitName?: string;
  leaveRules?: WorkflowRule[];
  successionChain?: SuccessionApprovalStep[];
  updatedAt?: string;
  updatedBy?: string;
};

export type IndustryPack = {
  slug: string;
  name: string;
  codename: string;
  family: string;
  version: string;
  status: "published";
  parentSlug?: string;
  theme: PackTheme;
  terminology: Record<string, string>;
  hierarchy: { key: string; label: string }[];
  roleTitles: Partial<Record<Role, string>>;
  handoff: Record<string, string>;
  protectedLeaveKeys: string[];
  workflow: WorkflowRule[];
  credentials: { key: string; label: string }[];
  widgets: string[];
  careerLadder: string[];
  aiContext: string;
  onboarding: string[];
  pillars: { value: string; label: string }[];
};

export type Sector = {
  slug: string;
  name: string;
  group: string;
  packSlug: string;
  keywords: string[];
  blurb: string;
  pains: string[];
};

export type BrandOverride = {
  brandName?: string;
  primary?: string;
  secondary?: string;
  accent?: string;
  sidebarColor?: string;
  radius?: string;
  fontDisplay?: string;
  fontBody?: string;
  density?: Density;
  glass?: string;
  motion?: MotionLevel;
  defaultMode?: ColorMode;
  logoDataUrl?: string;
  coverDataUrl?: string;
  welcome?: string;
};

export type TermOverrides = Record<string, string>;

export type UserPrefs = {
  mode?: ColorMode;
  density?: Density;
  motion?: MotionLevel;
  locale?: "en" | "fr" | "es" | "pt" | "de" | "ar" | "sw" | "ha" | "yo" | "zh";
  reducedMotion?: boolean;
};

export type OrgUnit = {
  id: string;
  parentId: string | null;
  name: string;
  kind: string;
  headId?: string;
  headcountTarget?: number;
  archived?: boolean;
};

export type Credential = {
  key: string;
  label: string;
  expiresOn?: string;
  status: "valid" | "expiring" | "missing" | "expired";
};

export type EmploymentStint = {
  title: string;
  unit: string;
  from: string;
  to?: string;
};

export type PersonSex = "male" | "female";

export type Person = {
  id: string;
  staffId: string;
  ghanaCardNumber?: string;
  dateOfBirth?: string;
  firstName: string;
  lastName: string;
  sex?: PersonSex;
  email: string;
  title: string;
  unitId: string;
  role: Role;
  supervisorId?: string;
  reviewerId?: string;
  hiredOn: string;
  probationEnds?: string;
  status: "active" | "probation" | "leave" | "separated";
  separatedAt?: string;
  potential: 1 | 2 | 3;
  skills: string[];
  credentials: Credential[];
  history?: EmploymentStint[];
  phone?: string;
  aspirations?: string;
  mobility?: string;
  avatarDataUrl?: string;
  cvFileName?: string;
  cvDataUrl?: string;
  cvMimeType?: string;
  cvUploadedAt?: string;
  education?: { qualification: string; institution: string; year: string }[];
  priorEmployment?: { employer: string; title: string; from: string; to: string }[];
  documents?: { name: string; kind: string }[];
  customFields?: Record<string, string>;
  leadershipPotential?: "high" | "medium" | "low";
  gradeId?: string;
};

export type PlatformRole = "super_admin" | "support" | "subscription_admin" | "platform_auditor";

export type PlatformPermission =
  | "platform.dashboard"
  | "platform.orgs.view"
  | "platform.orgs.manage"
  | "platform.subscriptions"
  | "platform.support.chat"
  | "platform.support.assist"
  | "platform.usage"
  | "platform.announcements"
  | "platform.audit"
  | "platform.staff.manage"
  | "platform.config";

export type PersonalAccountCategory = "employee" | "consultant" | "job_seeker" | "individual";

export type User = {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  role: Role;
  personId?: string;
  displayName: string;
  sex?: PersonSex;
  failedAttempts: number;
  lockedUntil?: string;
  /** Stable public path. Visiting it opens the sign-in page for this account. */
  portalCode?: string;
  avatarDataUrl?: string;
  /** Set when the institution removes the person. Sign-in and the workspace both refuse the account. */
  blocked?: boolean;
  blockedReason?: string;
  /** Set only on platform accounts. These accounts do not receive employee records. */
  platformRole?: PlatformRole;
  /** Optional granular permission overrides for platform staff / system monitors. */
  platformPermissions?: PlatformPermission[];
  mfaEnabled?: boolean;
  mfaSecret?: string;
  mfaBackupCodes?: string[];
  /** Client-safe MFA status fields populated when secrets are stripped before transmission. */
  hasMfaSecret?: boolean;
  mfaBackupCodeCount?: number;
  /** Personal account classification when registered individually. */
  personalCategory?: PersonalAccountCategory;
  /** Company name typed manually by a personal user whose institution has not joined Aegis yet. */
  pendingOrgName?: string;
  /** Optional job title typed by a personal user awaiting employer match. */
  pendingJobTitle?: string;
  /** Linked organisation ID once matched or joined. */
  linkedOrgId?: string;
  /** Approval gate for direct self-registration into an existing organisation (without an invite link). */
  joinApprovalStatus?: "pending" | "approved" | "rejected";
  joinRequestedAt?: string;
  joinReviewedBy?: string;
  joinReviewedAt?: string;
  joinRejectionReason?: string;
  /** True when created by Platform Admin as a time-limited institution testing account. */
  isTestAccount?: boolean;
  /** Target institution/organisation name this testing account was issued for. */
  testInstitutionName?: string;
  /** ISO-8601 timestamp when the account is automatically disabled (logins & dashboard blocked). */
  expiresAt?: string;
  /** Optional Platform Admin note for a testing account. */
  testNotes?: string;
  /** Monotonic server-side session revocation counter; incremented on password/role/MFA change or logout-all. */
  sessionVersion?: number;
};

export type LeaveType = {
  key: string;
  name: string;
  paid: boolean;
  requiresAttachment: boolean;
  entitlement: number;
  accrual: "monthly" | "annual" | "none";
  carryMax: number;
  carryAllowed: boolean;
  probationRestricted: boolean;
  excludeWeekends: boolean;
  minNoticeDays: number;
  maxDaysPerRequest: number | null;
  minServiceMonths: number;
  requiresReliever: boolean;
  protected: boolean;
};

export type Holiday = { date: string; name: string };
export type Blackout = {
  id: string;
  unitId?: string;
  start: string;
  end: string;
  reason: string;
  minStaff: number;
};

export type LeaveBalance = {
  personId: string;
  typeKey: string;
  year: number;
  opening: number;
  carried: number;
  used: number;
  encashed: number;
};

export type LeaveStep = {
  order: number;
  role: ApproverRole;
  assigneeId?: string;
  decision?: "approved" | "declined";
  decidedAt?: string;
  comment?: string;
  nudgedAt?: string;
};

export type LeaveStatus =
  | "draft"
  | "submitted"
  | "in_review"
  | "returned"
  | "approved"
  | "declined"
  | "cancelled"
  | "in_progress"
  | "completed";

export type LeaveRequest = {
  id: string;
  personId: string;
  typeKey: string;
  start: string;
  end: string;
  days: number;
  halfDay: boolean;
  reason: string;
  handoff: Record<string, string>;
  relieverId?: string;
  attachmentName?: string;
  status: LeaveStatus;
  steps: LeaveStep[];
  submittedAt?: string;
  returnConfirmedAt?: string;
  pauseKpi: boolean;
  balancePosted?: boolean;
};

export type Objective = {
  id: string;
  title: string;
  pillar: string;
  year: number;
  progress: number;
  owner: string;
};

export type Goal = {
  id: string;
  personId: string;
  objectiveId?: string;
  title: string;
  pillar: string;
  category: string;
  year: number;
  status: "draft" | "active" | "completed";
  readiness?: boolean;
};

export type Kpi = {
  id: string;
  goalId: string;
  personId: string;
  name: string;
  category: string;
  weight: number;
  target: number;
  actual: number;
  unit: string;
  direction: "HIGHER_IS_BETTER" | "LOWER_IS_BETTER" | "EXACT_TARGET";
  period: string;
};

export type Appraisal = {
  id: string;
  personId: string;
  cycle: string;
  stage: "self" | "supervisor" | "reviewer" | "hr" | "executive" | "finalized";
  selfScore?: number;
  selfComments?: string;
  managerScore?: number;
  managerComments?: string;
  reviewerScore?: number;
  reviewerComments?: string;
  hrComments?: string;
  executiveComments?: string;
  finalScore?: number;
  grade?: string;
  employeeAcceptance?: "pending" | "accepted" | "review_requested";
  employeeAcceptedAt?: string;
  employeeAcceptanceNote?: string;
};

export type Checkin = {
  id: string;
  personId: string;
  managerId: string;
  date: string;
  kind: "weekly" | "monthly" | "return";
  notes: string;
};

export type CompetencyLevel = "none" | "basic" | "intermediate" | "advanced" | "expert";

export type PositionRequirement = {
  key: string;
  label: string;
  kind: "competency" | "qualification";
  required: CompetencyLevel | "required";
  weight: number;
};

export type CriticalRole = {
  id: string;
  title: string;
  holderId?: string;
  unitId: string;
  impact: 1 | 2 | 3 | 4 | 5;
  vacancy: 1 | 2 | 3 | 4 | 5;
  requirements?: PositionRequirement[];
  successors: {
    personId: string;
    readiness: "ready_now" | "ready_1_2" | "ready_3_5" | "not_ready";
    note: string;
    developmentPlan?: string;
    /** A nomination is not a readiness decision until an assessment is approved. */
    provisional?: boolean;
    rank?: number;
  }[];
  emergencyNote?: string;
  description?: string;
  responsibilities?: string[];
  gradeId?: string;
  familyId?: string;
  criticality?: "strategic" | "operational" | "specialist";
  retirementRisk?: 1 | 2 | 3 | 4 | 5;
  replacement?: string;
  successionHistory?: { at: string; event: string }[];
};

export type CompetencyRating = {
  id: string;
  personId: string;
  roleId: string;
  key: string;
  level: CompetencyLevel;
  assessedOn: string;
  assessor: string;
  status: "draft" | "approved";
  notes?: string;
};

export type DevelopmentPlan = {
  id: string;
  personId: string;
  roleId: string;
  kind: "training" | "mentorship" | "certification" | "assignment";
  title: string;
  status: "planned" | "in_progress" | "completed";
  progress: number;
  due?: string;
  milestone?: string;
  feedback?: string;
};

export type Appointment = {
  id: string;
  roleId: string;
  status: "open" | "in_review" | "appointed" | "closed";
  candidateIds: string[];
  appointedId?: string;
  note: string;
};

export type TransferTask = { id: string; roleId: string; personId: string; task: string; done: boolean };
export type TaskPriority = "low" | "normal" | "high" | "critical";
export type TaskStatus = "pending" | "in_progress" | "completed";
export type TaskCategory = "operations" | "leadership" | "project" | "compliance" | "client" | "development";
export type AssignedTask = {
  id: string;
  title: string;
  description: string;
  assigneePersonId: string;
  assignedByUserId: string;
  assignedByName: string;
  unitId?: string;
  category: TaskCategory;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  completionNote?: string;
  onTime?: boolean;
};
export type Delegation = { id: string; fromId: string; toId: string; start: string; end: string; scope: string };
export type Pip = { id: string; personId: string; managerId: string; start: string; end: string; reason: string; targets: string; outcome: string };
export type Assessment = {
  id: string;
  personId: string;
  kind: string;
  score: number;
  date: string;
  notes: string;
  category?: "performance" | "competency" | "leadership" | "potential" | "experience" | "qualifications" | "development";
  assessor?: string;
  status?: "draft" | "submitted" | "approved";
  evidence?: string;
  roleId?: string;
};
export type Feedback360 = { id: string; subjectId: string; raterId: string; relationship: string; score: number; comments: string };
export type Survey = { id: string; title: string; question: string; responses: { personId: string; score: number; comment: string }[] };
export type Promotion = {
  id: string;
  personId: string;
  fromTitle: string;
  toTitle: string;
  status: "pending" | "approved" | "declined";
  eligibility: number;
  notes: string;
  letterName?: string;
  letterDataUrl?: string;
  letterBody?: string;
  submittedAt?: string;
  submittedByUserId?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  sentToEmployeeAt?: string;
  employeeAcknowledgedAt?: string;
};
export type TalentMember = { personId: string; pool: string; reason: string };
export type WellbeingNote = { id: string; personId?: string; kind: "pulse" | "indicator" | "anonymous"; body: string; at: string };

export type NineBox = {
  personId: string;
  performance: "low" | "medium" | "high";
  potential: "low" | "medium" | "high";
  note: string;
};

export type Kudo = {
  id: string;
  toId: string;
  fromId: string;
  badge: string;
  message: string;
  points: number;
  at: string;
};

export type AiItem = {
  id: string;
  kind: "coverage" | "successor" | "review_draft";
  title: string;
  summary: string;
  reasoning: string[];
  confidence: number;
  sources: string[];
  status: "pending" | "approved" | "edited" | "rejected";
  relatedId?: string;
  suggestion?: Record<string, string>;
  createdAt: string;
};

export type Notice = {
  id: string;
  userId: string;
  title: string;
  body: string;
  at: string;
  read: boolean;
  href?: string;
};

export type AuditEntry = {
  id: string;
  at: string;
  actor: string;
  action: string;
  entity: string;
  before?: string;
  after?: string;
  hash: string;
  prevHash: string;
};

export type MessageAttachment = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: "image" | "document";
  dataUrl: string;
};

export type DirectMessage = {
  id: string;
  fromUserId: string;
  toUserId: string;
  body: string;
  at: string;
  read: boolean;
  attachments?: MessageAttachment[];
};

export type Invite = {
  id: string;
  token: string;
  email: string;
  role: Role;
  unitId?: string;
  supervisorId?: string;
  title?: string;
  status: "pending" | "registered";
  createdAt: string;
  sentAt?: string;
  registeredUserId?: string;
};

export type Lead = {
  id: string;
  name: string;
  email: string;
  organisation: string;
  sector: string;
  size: string;
  note: string;
  at: string;
};

export type Tenant = {
  id: string;
  name: string;
  sectorLabel: string;
  sectorTags: string[];
  packSlug: string;
  packVersion: string;
  country: string;
  timezone: string;
  size: string;
  plan: string;
  brand: BrandOverride;
  terms: TermOverrides;
  welcome: string;
  workflow?: WorkflowRule[];
  settings?: OrgSettings;
};

export type OrgPolicyCategory =
  | "hr_conduct"
  | "leave_attendance"
  | "succession_promotion"
  | "performance_tasks"
  | "security_confidentiality"
  | "operations_governance";

export type OrgPolicy = {
  id: string;
  title: string;
  category: OrgPolicyCategory;
  summary: string;
  body: string;
  version: string;
  effectiveDate: string;
  status: "draft" | "published" | "archived";
  audience: "all" | "managers" | "hr_exec";
  requiresAcknowledgement: boolean;
  acknowledgedBy: { userId: string; name: string; at: string }[];
  updatedAt: string;
  updatedBy: string;
};

export type DecisionScopeLevel =
  | "organization"
  | "country"
  | "region"
  | "branch"
  | "department"
  | "team";

export type DecisionDomain =
  | "all"
  | "succession"
  | "promotions"
  | "leave"
  | "assessments"
  | "development";

export type DecisionMaker = {
  id: string;
  level: DecisionScopeLevel;
  unitId?: string;
  unitName?: string;
  personId?: string;
  userId?: string;
  personName: string;
  title: string;
  domains: DecisionDomain[];
  canFinalApprove: boolean;
};

export type SuccessionApprovalStep = {
  id: string;
  order: number;
  label: string;
  role: ApproverRole;
  decisionMakerId?: string;
  approverName?: string;
};

export type DnsRecordItem = {
  id: string;
  type: "CNAME" | "A" | "TXT";
  host: string;
  value: string;
  ttl: string;
  purpose: string;
  verified: boolean;
  observedValue?: string;
};

export type WhiteLabelConfig = {
  serviceModel: "managed_service" | "self_owned";
  domainMode?: "techhub_subdomain" | "custom_domain";
  subdomainSlug?: string;
  customDomain?: string;
  verificationToken?: string;
  dnsStatus: "not_configured" | "pending_dns" | "verified" | "error";
  sslStatus: "pending" | "active";
  dnsCheckedAt?: string;
  dnsLastMessage?: string;
  dnsRecords?: DnsRecordItem[];
  hidePlatformBranding?: boolean;
  customPortalTitle?: string;
  customLoginHeadline?: string;
  customSupportEmail?: string;
  customFooterText?: string;
};

export type EmployeeExitRecord = {
  id: string;
  personId: string;
  staffId: string;
  name: string;
  email: string;
  title: string;
  unitName: string;
  role: Role;
  hiredOn?: string;
  removedAt: string;
  year: number;
  removedBy: string;
  reason?: string;
};

export type OrgSettings = {
  type: string;
  industry: string;
  contactEmail: string;
  contactPhone: string;
  locations: string[];
  financialYearStart: string;
  planningPeriod: string;
  approvalOwner: "committee" | "executive";
  retentionYears: number;
  assessmentMethod: string;
  assessmentMethods?: string[];
  legalName?: string;
  registrationNumber?: string;
  taxId?: string;
  website?: string;
  headquartersAddress?: string;
  foundedYear?: string;
  missionStatement?: string;
  currency?: string;
  timezone?: string;
  workingDays?: string[];
  workingHours?: string;
  dateFormat?: "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
  probationDays?: number;
  noticePeriodDays?: number;
  retirementAge?: number;
  auditAccessUserIds?: string[];
  reviewCadence?: "quarterly" | "biannual" | "annual";
  defaultCycleIndicators?: CycleIndicator[];
  policies?: OrgPolicy[];
  decisionMakers?: DecisionMaker[];
  successionChain?: SuccessionApprovalStep[];
  /** Branch/unit-specific approval chain overrides (separate from the institution-wide chains). */
  branchWorkflows?: BranchApprovalConfig[];
  whiteLabel?: WhiteLabelConfig;
  exitRecords?: EmployeeExitRecord[];
};

export type OrgHat =
  | "org_admin"
  | "hr_director"
  | "hr_manager"
  | "hr_officer"
  | "department_head"
  | "line_manager"
  | "assessment_officer"
  | "training_coordinator"
  | "succession_committee"
  | "executive"
  | "employee"
  | "auditor";

export type HatGrant = { userId: string; hats: OrgHat[] };

export type JobFamily = { id: string; name: string; description: string };
export type JobGrade = { id: string; name: string; level: number; familyId: string };
export type CompetencyItem = { id: string; key: string; name: string; category: string; description: string; source: "template" | "organisation" };
export type CycleIndicatorCategory =
  | "skill"
  | "competency"
  | "experience"
  | "qualification"
  | "performance"
  | "leadership";

export type CycleIndicator = {
  id: string;
  label: string;
  category: CycleIndicatorCategory;
  required: boolean;
};

export type SuccessionCycle = {
  id: string;
  name: string;
  period: string;
  objective: string;
  status: "draft" | "open" | "in_review" | "approved" | "archived";
  positionIds: string[];
  indicators?: CycleIndicator[];
  openedOn: string;
  approvedOn?: string;
  createdByRole?: Role;
  approvalRequired?: boolean;
};
export type TrainingCourse = {
  id: string;
  title: string;
  category: string;
  provider: string;
  description?: string;
  imageDataUrl?: string;
  startsOn: string;
  endsOn: string;
  budget: number;
  seats: number;
  enrolments: { personId: string; attendance: "enrolled" | "attended" | "completed" | "absent"; score?: number }[];
};
export type CareerPath = { id: string; name: string; familyId: string; rungs: { level: number; title: string; gradeId: string }[] };
export type ReadinessDecision = {
  id: string;
  roleId: string;
  personId: string;
  band: "ready_now" | "ready_1_2" | "ready_3_5" | "not_ready";
  status: "proposed" | "approved";
  note: string;
  at: string;
  actor: string;
};
export type PlatformUnit = {
  id: string;
  parentId: string | null;
  name: string;
  kind: string;
  headcount: number;
  lead: string;
};
/** A name, post, and photo on the organisation tree. Leave files and appraisals stay in the workspace. */
export type PlatformMember = {
  id: string;
  name: string;
  title: string;
  unitId: string;
  photo?: string;
};
export type PlatformAccount = {
  id: string;
  name: string;
  industry: string;
  type: string;
  country: string;
  plan: string;
  status: "pending" | "active" | "suspended";
  seats: number;
  usedSeats: number;
  renewsOn: string;
  contact: string;
  locations: string[];
  logoUrl?: string;
  coverUrl?: string;
  units: PlatformUnit[];
  members?: PlatformMember[];
};
export type SupportMessage = {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: "user" | "platform_admin";
  body: string;
  at: string;
  read?: boolean;
  kind?: "text" | "system" | "access_request" | "access_approved" | "access_declined" | "access_started" | "access_ended" | "access_revoked";
};

export type SupportAccessRequest = {
  id: string;
  ticketId: string;
  requestedByAdminId: string;
  requestedByAdminName: string;
  targetUserId: string;
  targetUserName: string;
  reason: string;
  durationMinutes: number;
  status: "pending" | "approved" | "declined" | "active" | "ended" | "expired" | "revoked";
  requestedAt: string;
  decidedAt?: string;
  startedAt?: string;
  endedAt?: string;
  expiresAt?: string;
  summaryNote?: string;
};

export type SupportInternalNote = {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  at: string;
};

export type SupportTicket = {
  id: string;
  orgId: string;
  createdByUserId?: string;
  createdByName?: string;
  category?: string;
  priority?: "low" | "normal" | "high" | "urgent";
  subject: string;
  status: "open" | "waiting" | "closed";
  body: string;
  at: string;
  updatedAt?: string;
  messages?: SupportMessage[];
  accessRequest?: SupportAccessRequest;
  internalNotes?: SupportInternalNote[];
};

export type AnnouncementSeverity = "info" | "success" | "warning" | "critical";
export type AnnouncementAudience = "all" | "workspace_users" | "admins_only";

export type SystemAnnouncement = {
  id: string;
  title: string;
  body: string;
  severity: AnnouncementSeverity;
  audience: AnnouncementAudience;
  status: "draft" | "published" | "archived";
  pinned?: boolean;
  dismissible?: boolean;
  ctaLabel?: string;
  ctaHref?: string;
  expiresAt?: string;
  publishedAt?: string;
  createdAt: string;
  createdBy: string;
  acknowledgedBy: string[];
};

export type PlatformFeatureFlags = {
  aiAssistant: boolean;
  selfRegistration: boolean;
  supportAssistedAccess: boolean;
  dataExports: boolean;
  publicPortalLinks: boolean;
  multiLanguage: boolean;
};

export type NoticePref = {
  userId: string;
  inApp: boolean;
  email: boolean;
  assessments: boolean;
  approvals: boolean;
  training: boolean;
  development: boolean;
  succession: boolean;
  subscription: boolean;
};
export type SessionLog = { id: string; userId: string; at: string; result: "success" | "failed" | "locked"; note: string };
import type { PublicContactInfo, PublicSiteContent, SocialLink } from "./social";

export type PlatformConfig = {
  sessionMinutes: number;
  idleTimeoutMinutes?: number;
  retentionYears: number;
  exportRole: string;
  maintenanceNote: string;
  maintenanceMode?: boolean;
  requireMfaForPlatformStaff?: boolean;
  maxFailedLoginAttempts?: number;
  lockoutMinutes?: number;
  passwordMinLength?: number;
  allowSelfRegistration?: boolean;
  allowSupportImpersonation?: boolean;
  maxImpersonationMinutes?: number;
  defaultTrialDays?: number;
  defaultTrialSeats?: number;
  supportEmail?: string;
  features?: PlatformFeatureFlags;
  publicContact?: PublicContactInfo;
  socialLinks?: SocialLink[];
  publicContent?: PublicSiteContent;
};

export type ImportedReportColumnMeta = {
  name: string;
  kind: "number" | "currency" | "percent" | "date" | "year" | "category" | "text";
  nonEmptyCount: number;
  uniqueCount: number;
  sum?: number;
  average?: number;
  min?: number;
  max?: number;
  topValues?: { value: string; count: number }[];
};

export type ImportedReport = {
  id: string;
  title: string;
  fileName: string;
  fileFormat: string;
  sheetName?: string;
  reportYear?: number;
  detectedYears: number[];
  rowCount: number;
  headers: string[];
  columnsMeta: ImportedReportColumnMeta[];
  rows: Record<string, string>[];
  insights: string[];
  uploadedBy: string;
  uploadedAt: string;
  notes?: string;
};

export type PlatformTrashItem = {
  id: string;
  itemType: "organization" | "person" | "record";
  itemId: string;
  orgId?: string;
  orgName?: string;
  title: string;
  summary?: string;
  deletedBy: string;
  deletedAt: string;
  expiresAt: string;
};

export type Snapshot = {
  version: number;
  tenant: Tenant;
  units: OrgUnit[];
  people: Person[];
  users: User[];
  leaveTypes: LeaveType[];
  holidays: Holiday[];
  blackouts: Blackout[];
  balances: LeaveBalance[];
  requests: LeaveRequest[];
  objectives: Objective[];
  goals: Goal[];
  kpis: Kpi[];
  appraisals: Appraisal[];
  checkins: Checkin[];
  roles: CriticalRole[];
  competencyRatings: CompetencyRating[];
  developmentPlans: DevelopmentPlan[];
  appointments: Appointment[];
  nineBox: NineBox[];
  kudos: Kudo[];
  transfers: TransferTask[];
  tasks?: AssignedTask[];
  delegations: Delegation[];
  pips: Pip[];
  assessments: Assessment[];
  feedback360: Feedback360[];
  surveys: Survey[];
  promotions: Promotion[];
  talentPool: TalentMember[];
  wellbeing: WellbeingNote[];
  ai: AiItem[];
  notices: Notice[];
  audit: AuditEntry[];
  leads: Lead[];
  invites: Invite[];
  messages: DirectMessage[];
  prefs: Record<string, UserPrefs>;
  families: JobFamily[];
  grades: JobGrade[];
  competencies: CompetencyItem[];
  cycles: SuccessionCycle[];
  courses: TrainingCourse[];
  paths: CareerPath[];
  readinessLog: ReadinessDecision[];
  platformOrgs: PlatformAccount[];
  tickets: SupportTicket[];
  hats: HatGrant[];
  noticePrefs: NoticePref[];
  sessions: SessionLog[];
  platformConfig: PlatformConfig;
  announcements?: SystemAnnouncement[];
  importedReports?: ImportedReport[];
};

export type SupportImpersonation = {
  adminId: string;
  adminUsername: string;
  adminDisplayName: string;
  adminLoginOrigin?: string;
  ticketId: string;
  accessRequestId: string;
  expiresAt: string;
  startedAt: string;
};

export type SessionUser = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  personId?: string;
  /** Linked organisation ID for multi-tenant workspace isolation. */
  orgId?: string;
  loginOrigin?: string;
  lastActive?: number;
  /** Session revocation version matching User.sessionVersion. */
  sv?: number;
  impersonation?: SupportImpersonation;
};
