// Client-safe JSON RPC proxies routed through POST /api/rpc (application/json).
// Avoids text/plain Next.js Server Action requests blocked by reverse-proxy WAFs.
import type * as ServerMod from "./suite-actions.server";
import { callRpc } from "./rpc-client";

export function saveOrgMediaAction(...args: Parameters<typeof ServerMod.saveOrgMediaAction>): ReturnType<typeof ServerMod.saveOrgMediaAction> {
  return callRpc("suite", "saveOrgMediaAction", args) as ReturnType<typeof ServerMod.saveOrgMediaAction>;
}

export function saveOrgSettingsAction(...args: Parameters<typeof ServerMod.saveOrgSettingsAction>): ReturnType<typeof ServerMod.saveOrgSettingsAction> {
  return callRpc("suite", "saveOrgSettingsAction", args) as ReturnType<typeof ServerMod.saveOrgSettingsAction>;
}

export function saveOrgPolicyAction(...args: Parameters<typeof ServerMod.saveOrgPolicyAction>): ReturnType<typeof ServerMod.saveOrgPolicyAction> {
  return callRpc("suite", "saveOrgPolicyAction", args) as ReturnType<typeof ServerMod.saveOrgPolicyAction>;
}

export function deleteOrgPolicyAction(...args: Parameters<typeof ServerMod.deleteOrgPolicyAction>): ReturnType<typeof ServerMod.deleteOrgPolicyAction> {
  return callRpc("suite", "deleteOrgPolicyAction", args) as ReturnType<typeof ServerMod.deleteOrgPolicyAction>;
}

export function acknowledgeOrgPolicyAction(...args: Parameters<typeof ServerMod.acknowledgeOrgPolicyAction>): ReturnType<typeof ServerMod.acknowledgeOrgPolicyAction> {
  return callRpc("suite", "acknowledgeOrgPolicyAction", args) as ReturnType<typeof ServerMod.acknowledgeOrgPolicyAction>;
}

export function addFamilyAction(...args: Parameters<typeof ServerMod.addFamilyAction>): ReturnType<typeof ServerMod.addFamilyAction> {
  return callRpc("suite", "addFamilyAction", args) as ReturnType<typeof ServerMod.addFamilyAction>;
}

export function addGradeAction(...args: Parameters<typeof ServerMod.addGradeAction>): ReturnType<typeof ServerMod.addGradeAction> {
  return callRpc("suite", "addGradeAction", args) as ReturnType<typeof ServerMod.addGradeAction>;
}

export function savePositionAction(...args: Parameters<typeof ServerMod.savePositionAction>): ReturnType<typeof ServerMod.savePositionAction> {
  return callRpc("suite", "savePositionAction", args) as ReturnType<typeof ServerMod.savePositionAction>;
}

export function addCompetencyAction(...args: Parameters<typeof ServerMod.addCompetencyAction>): ReturnType<typeof ServerMod.addCompetencyAction> {
  return callRpc("suite", "addCompetencyAction", args) as ReturnType<typeof ServerMod.addCompetencyAction>;
}

export function saveCycleAction(...args: Parameters<typeof ServerMod.saveCycleAction>): ReturnType<typeof ServerMod.saveCycleAction> {
  return callRpc("suite", "saveCycleAction", args) as ReturnType<typeof ServerMod.saveCycleAction>;
}

export function saveDecisionMakersAction(...args: Parameters<typeof ServerMod.saveDecisionMakersAction>): ReturnType<typeof ServerMod.saveDecisionMakersAction> {
  return callRpc("suite", "saveDecisionMakersAction", args) as ReturnType<typeof ServerMod.saveDecisionMakersAction>;
}

export function saveSuccessionChainAction(...args: Parameters<typeof ServerMod.saveSuccessionChainAction>): ReturnType<typeof ServerMod.saveSuccessionChainAction> {
  return callRpc("suite", "saveSuccessionChainAction", args) as ReturnType<typeof ServerMod.saveSuccessionChainAction>;
}

export function saveBranchApprovalConfigAction(...args: Parameters<typeof ServerMod.saveBranchApprovalConfigAction>): ReturnType<typeof ServerMod.saveBranchApprovalConfigAction> {
  return callRpc("suite", "saveBranchApprovalConfigAction", args) as ReturnType<typeof ServerMod.saveBranchApprovalConfigAction>;
}

export function saveWhiteLabelAction(...args: Parameters<typeof ServerMod.saveWhiteLabelAction>): ReturnType<typeof ServerMod.saveWhiteLabelAction> {
  return callRpc("suite", "saveWhiteLabelAction", args) as ReturnType<typeof ServerMod.saveWhiteLabelAction>;
}

export function setReadinessAction(...args: Parameters<typeof ServerMod.setReadinessAction>): ReturnType<typeof ServerMod.setReadinessAction> {
  return callRpc("suite", "setReadinessAction", args) as ReturnType<typeof ServerMod.setReadinessAction>;
}

export function rankSuccessorAction(...args: Parameters<typeof ServerMod.rankSuccessorAction>): ReturnType<typeof ServerMod.rankSuccessorAction> {
  return callRpc("suite", "rankSuccessorAction", args) as ReturnType<typeof ServerMod.rankSuccessorAction>;
}

export function saveCourseAction(...args: Parameters<typeof ServerMod.saveCourseAction>): ReturnType<typeof ServerMod.saveCourseAction> {
  return callRpc("suite", "saveCourseAction", args) as ReturnType<typeof ServerMod.saveCourseAction>;
}

export function enrolTrainingAction(...args: Parameters<typeof ServerMod.enrolTrainingAction>): ReturnType<typeof ServerMod.enrolTrainingAction> {
  return callRpc("suite", "enrolTrainingAction", args) as ReturnType<typeof ServerMod.enrolTrainingAction>;
}

export function unenrolTrainingAction(...args: Parameters<typeof ServerMod.unenrolTrainingAction>): ReturnType<typeof ServerMod.unenrolTrainingAction> {
  return callRpc("suite", "unenrolTrainingAction", args) as ReturnType<typeof ServerMod.unenrolTrainingAction>;
}

export function markAttendanceAction(...args: Parameters<typeof ServerMod.markAttendanceAction>): ReturnType<typeof ServerMod.markAttendanceAction> {
  return callRpc("suite", "markAttendanceAction", args) as ReturnType<typeof ServerMod.markAttendanceAction>;
}

export function savePathAction(...args: Parameters<typeof ServerMod.savePathAction>): ReturnType<typeof ServerMod.savePathAction> {
  return callRpc("suite", "savePathAction", args) as ReturnType<typeof ServerMod.savePathAction>;
}

export function saveAssessmentAction(...args: Parameters<typeof ServerMod.saveAssessmentAction>): ReturnType<typeof ServerMod.saveAssessmentAction> {
  return callRpc("suite", "saveAssessmentAction", args) as ReturnType<typeof ServerMod.saveAssessmentAction>;
}

export function decideAssessmentAction(...args: Parameters<typeof ServerMod.decideAssessmentAction>): ReturnType<typeof ServerMod.decideAssessmentAction> {
  return callRpc("suite", "decideAssessmentAction", args) as ReturnType<typeof ServerMod.decideAssessmentAction>;
}

export function saveNoticePrefAction(...args: Parameters<typeof ServerMod.saveNoticePrefAction>): ReturnType<typeof ServerMod.saveNoticePrefAction> {
  return callRpc("suite", "saveNoticePrefAction", args) as ReturnType<typeof ServerMod.saveNoticePrefAction>;
}

export function setHatsAction(...args: Parameters<typeof ServerMod.setHatsAction>): ReturnType<typeof ServerMod.setHatsAction> {
  return callRpc("suite", "setHatsAction", args) as ReturnType<typeof ServerMod.setHatsAction>;
}

export function transferPersonAction(...args: Parameters<typeof ServerMod.transferPersonAction>): ReturnType<typeof ServerMod.transferPersonAction> {
  return callRpc("suite", "transferPersonAction", args) as ReturnType<typeof ServerMod.transferPersonAction>;
}

export function addDevelopmentFeedbackAction(...args: Parameters<typeof ServerMod.addDevelopmentFeedbackAction>): ReturnType<typeof ServerMod.addDevelopmentFeedbackAction> {
  return callRpc("suite", "addDevelopmentFeedbackAction", args) as ReturnType<typeof ServerMod.addDevelopmentFeedbackAction>;
}

export function platformOrgAction(...args: Parameters<typeof ServerMod.platformOrgAction>): ReturnType<typeof ServerMod.platformOrgAction> {
  return callRpc("suite", "platformOrgAction", args) as ReturnType<typeof ServerMod.platformOrgAction>;
}

export function platformProvisionOrgAdminAction(...args: Parameters<typeof ServerMod.platformProvisionOrgAdminAction>): ReturnType<typeof ServerMod.platformProvisionOrgAdminAction> {
  return callRpc("suite", "platformProvisionOrgAdminAction", args) as ReturnType<typeof ServerMod.platformProvisionOrgAdminAction>;
}

export function platformTicketAction(...args: Parameters<typeof ServerMod.platformTicketAction>): ReturnType<typeof ServerMod.platformTicketAction> {
  return callRpc("suite", "platformTicketAction", args) as ReturnType<typeof ServerMod.platformTicketAction>;
}

export function platformNoticeAction(...args: Parameters<typeof ServerMod.platformNoticeAction>): ReturnType<typeof ServerMod.platformNoticeAction> {
  return callRpc("suite", "platformNoticeAction", args) as ReturnType<typeof ServerMod.platformNoticeAction>;
}

export function platformConfigAction(...args: Parameters<typeof ServerMod.platformConfigAction>): ReturnType<typeof ServerMod.platformConfigAction> {
  return callRpc("suite", "platformConfigAction", args) as ReturnType<typeof ServerMod.platformConfigAction>;
}

export function platformUnitAction(...args: Parameters<typeof ServerMod.platformUnitAction>): ReturnType<typeof ServerMod.platformUnitAction> {
  return callRpc("suite", "platformUnitAction", args) as ReturnType<typeof ServerMod.platformUnitAction>;
}

export function platformDeleteTicketsAction(...args: Parameters<typeof ServerMod.platformDeleteTicketsAction>): ReturnType<typeof ServerMod.platformDeleteTicketsAction> {
  return callRpc("suite", "platformDeleteTicketsAction", args) as ReturnType<typeof ServerMod.platformDeleteTicketsAction>;
}

export function platformDeleteNoticesAction(...args: Parameters<typeof ServerMod.platformDeleteNoticesAction>): ReturnType<typeof ServerMod.platformDeleteNoticesAction> {
  return callRpc("suite", "platformDeleteNoticesAction", args) as ReturnType<typeof ServerMod.platformDeleteNoticesAction>;
}

export function platformDeleteUnitsAction(...args: Parameters<typeof ServerMod.platformDeleteUnitsAction>): ReturnType<typeof ServerMod.platformDeleteUnitsAction> {
  return callRpc("suite", "platformDeleteUnitsAction", args) as ReturnType<typeof ServerMod.platformDeleteUnitsAction>;
}

export function platformDeleteOrgsAction(...args: Parameters<typeof ServerMod.platformDeleteOrgsAction>): ReturnType<typeof ServerMod.platformDeleteOrgsAction> {
  return callRpc("suite", "platformDeleteOrgsAction", args) as ReturnType<typeof ServerMod.platformDeleteOrgsAction>;
}

export function getDbHealthAction(...args: Parameters<typeof ServerMod.getDbHealthAction>): ReturnType<typeof ServerMod.getDbHealthAction> {
  return callRpc("suite", "getDbHealthAction", args) as ReturnType<typeof ServerMod.getDbHealthAction>;
}

export function createSupportTicketAction(...args: Parameters<typeof ServerMod.createSupportTicketAction>): ReturnType<typeof ServerMod.createSupportTicketAction> {
  return callRpc("suite", "createSupportTicketAction", args) as ReturnType<typeof ServerMod.createSupportTicketAction>;
}

export function replySupportTicketAction(...args: Parameters<typeof ServerMod.replySupportTicketAction>): ReturnType<typeof ServerMod.replySupportTicketAction> {
  return callRpc("suite", "replySupportTicketAction", args) as ReturnType<typeof ServerMod.replySupportTicketAction>;
}

export function markSupportTicketReadAction(...args: Parameters<typeof ServerMod.markSupportTicketReadAction>): ReturnType<typeof ServerMod.markSupportTicketReadAction> {
  return callRpc("suite", "markSupportTicketReadAction", args) as ReturnType<typeof ServerMod.markSupportTicketReadAction>;
}

export function syncWorkspaceSnapshotAction(...args: Parameters<typeof ServerMod.syncWorkspaceSnapshotAction>): ReturnType<typeof ServerMod.syncWorkspaceSnapshotAction> {
  return callRpc("suite", "syncWorkspaceSnapshotAction", args) as ReturnType<typeof ServerMod.syncWorkspaceSnapshotAction>;
}

export function platformCreateStaffAction(...args: Parameters<typeof ServerMod.platformCreateStaffAction>): ReturnType<typeof ServerMod.platformCreateStaffAction> {
  return callRpc("suite", "platformCreateStaffAction", args) as ReturnType<typeof ServerMod.platformCreateStaffAction>;
}

export function platformUpdateStaffAction(...args: Parameters<typeof ServerMod.platformUpdateStaffAction>): ReturnType<typeof ServerMod.platformUpdateStaffAction> {
  return callRpc("suite", "platformUpdateStaffAction", args) as ReturnType<typeof ServerMod.platformUpdateStaffAction>;
}

export function platformRemoveStaffAction(...args: Parameters<typeof ServerMod.platformRemoveStaffAction>): ReturnType<typeof ServerMod.platformRemoveStaffAction> {
  return callRpc("suite", "platformRemoveStaffAction", args) as ReturnType<typeof ServerMod.platformRemoveStaffAction>;
}

export function platformSaveAnnouncementAction(...args: Parameters<typeof ServerMod.platformSaveAnnouncementAction>): ReturnType<typeof ServerMod.platformSaveAnnouncementAction> {
  return callRpc("suite", "platformSaveAnnouncementAction", args) as ReturnType<typeof ServerMod.platformSaveAnnouncementAction>;
}

export function platformAnnouncementStatusAction(...args: Parameters<typeof ServerMod.platformAnnouncementStatusAction>): ReturnType<typeof ServerMod.platformAnnouncementStatusAction> {
  return callRpc("suite", "platformAnnouncementStatusAction", args) as ReturnType<typeof ServerMod.platformAnnouncementStatusAction>;
}

export function platformDeleteAnnouncementAction(...args: Parameters<typeof ServerMod.platformDeleteAnnouncementAction>): ReturnType<typeof ServerMod.platformDeleteAnnouncementAction> {
  return callRpc("suite", "platformDeleteAnnouncementAction", args) as ReturnType<typeof ServerMod.platformDeleteAnnouncementAction>;
}

export function acknowledgeAnnouncementAction(...args: Parameters<typeof ServerMod.acknowledgeAnnouncementAction>): ReturnType<typeof ServerMod.acknowledgeAnnouncementAction> {
  return callRpc("suite", "acknowledgeAnnouncementAction", args) as ReturnType<typeof ServerMod.acknowledgeAnnouncementAction>;
}

export function requestSupportAccessAction(...args: Parameters<typeof ServerMod.requestSupportAccessAction>): ReturnType<typeof ServerMod.requestSupportAccessAction> {
  return callRpc("suite", "requestSupportAccessAction", args) as ReturnType<typeof ServerMod.requestSupportAccessAction>;
}

export function respondSupportAccessAction(...args: Parameters<typeof ServerMod.respondSupportAccessAction>): ReturnType<typeof ServerMod.respondSupportAccessAction> {
  return callRpc("suite", "respondSupportAccessAction", args) as ReturnType<typeof ServerMod.respondSupportAccessAction>;
}

export function revokeSupportAccessAction(...args: Parameters<typeof ServerMod.revokeSupportAccessAction>): ReturnType<typeof ServerMod.revokeSupportAccessAction> {
  return callRpc("suite", "revokeSupportAccessAction", args) as ReturnType<typeof ServerMod.revokeSupportAccessAction>;
}

export function enterSupportAccessAction(...args: Parameters<typeof ServerMod.enterSupportAccessAction>): ReturnType<typeof ServerMod.enterSupportAccessAction> {
  return callRpc("suite", "enterSupportAccessAction", args) as ReturnType<typeof ServerMod.enterSupportAccessAction>;
}

export function exitSupportAccessAction(...args: Parameters<typeof ServerMod.exitSupportAccessAction>): ReturnType<typeof ServerMod.exitSupportAccessAction> {
  return callRpc("suite", "exitSupportAccessAction", args) as ReturnType<typeof ServerMod.exitSupportAccessAction>;
}

export function platformSupportAddNoteAction(...args: Parameters<typeof ServerMod.platformSupportAddNoteAction>): ReturnType<typeof ServerMod.platformSupportAddNoteAction> {
  return callRpc("suite", "platformSupportAddNoteAction", args) as ReturnType<typeof ServerMod.platformSupportAddNoteAction>;
}

export function platformSupportUpdateMetaAction(...args: Parameters<typeof ServerMod.platformSupportUpdateMetaAction>): ReturnType<typeof ServerMod.platformSupportUpdateMetaAction> {
  return callRpc("suite", "platformSupportUpdateMetaAction", args) as ReturnType<typeof ServerMod.platformSupportUpdateMetaAction>;
}

export function platformSupportAccountToolAction(...args: Parameters<typeof ServerMod.platformSupportAccountToolAction>): ReturnType<typeof ServerMod.platformSupportAccountToolAction> {
  return callRpc("suite", "platformSupportAccountToolAction", args) as ReturnType<typeof ServerMod.platformSupportAccountToolAction>;
}

export function verifyAuditChainAction(...args: Parameters<typeof ServerMod.verifyAuditChainAction>): ReturnType<typeof ServerMod.verifyAuditChainAction> {
  return callRpc("suite", "verifyAuditChainAction", args) as ReturnType<typeof ServerMod.verifyAuditChainAction>;
}

export function deleteAuditLogsAction(...args: Parameters<typeof ServerMod.deleteAuditLogsAction>): ReturnType<typeof ServerMod.deleteAuditLogsAction> {
  return callRpc("suite", "deleteAuditLogsAction", args) as ReturnType<typeof ServerMod.deleteAuditLogsAction>;
}

export function platformUnlockUserAction(...args: Parameters<typeof ServerMod.platformUnlockUserAction>): ReturnType<typeof ServerMod.platformUnlockUserAction> {
  return callRpc("suite", "platformUnlockUserAction", args) as ReturnType<typeof ServerMod.platformUnlockUserAction>;
}

export function platformCleanupAction(...args: Parameters<typeof ServerMod.platformCleanupAction>): ReturnType<typeof ServerMod.platformCleanupAction> {
  return callRpc("suite", "platformCleanupAction", args) as ReturnType<typeof ServerMod.platformCleanupAction>;
}

export function platformListTrashAction(...args: Parameters<typeof ServerMod.platformListTrashAction>): ReturnType<typeof ServerMod.platformListTrashAction> {
  return callRpc("suite", "platformListTrashAction", args) as ReturnType<typeof ServerMod.platformListTrashAction>;
}

export function platformRestoreTrashItemAction(...args: Parameters<typeof ServerMod.platformRestoreTrashItemAction>): ReturnType<typeof ServerMod.platformRestoreTrashItemAction> {
  return callRpc("suite", "platformRestoreTrashItemAction", args) as ReturnType<typeof ServerMod.platformRestoreTrashItemAction>;
}

export function platformPurgeTrashItemAction(...args: Parameters<typeof ServerMod.platformPurgeTrashItemAction>): ReturnType<typeof ServerMod.platformPurgeTrashItemAction> {
  return callRpc("suite", "platformPurgeTrashItemAction", args) as ReturnType<typeof ServerMod.platformPurgeTrashItemAction>;
}
