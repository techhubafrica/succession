// Client-safe JSON RPC proxies routed through POST /api/rpc (application/json).
// Avoids text/plain Next.js Server Action requests blocked by reverse-proxy WAFs.
import type * as ServerMod from "./actions.server";
import { callRpc } from "./rpc-client";

export type { PublicOrgSummary, DeletableKind } from "./actions.server";

export function loginAction(...args: Parameters<typeof ServerMod.loginAction>): ReturnType<typeof ServerMod.loginAction> {
  return callRpc("actions", "loginAction", args) as ReturnType<typeof ServerMod.loginAction>;
}

export function logoutAction(...args: Parameters<typeof ServerMod.logoutAction>): ReturnType<typeof ServerMod.logoutAction> {
  return callRpc("actions", "logoutAction", args) as ReturnType<typeof ServerMod.logoutAction>;
}

export function requestPasswordResetAction(...args: Parameters<typeof ServerMod.requestPasswordResetAction>): ReturnType<typeof ServerMod.requestPasswordResetAction> {
  return callRpc("actions", "requestPasswordResetAction", args) as ReturnType<typeof ServerMod.requestPasswordResetAction>;
}

export function verifyResetTokenAction(...args: Parameters<typeof ServerMod.verifyResetTokenAction>): ReturnType<typeof ServerMod.verifyResetTokenAction> {
  return callRpc("actions", "verifyResetTokenAction", args) as ReturnType<typeof ServerMod.verifyResetTokenAction>;
}

export function completePasswordResetAction(...args: Parameters<typeof ServerMod.completePasswordResetAction>): ReturnType<typeof ServerMod.completePasswordResetAction> {
  return callRpc("actions", "completePasswordResetAction", args) as ReturnType<typeof ServerMod.completePasswordResetAction>;
}

export function resetDemoAction(...args: Parameters<typeof ServerMod.resetDemoAction>): ReturnType<typeof ServerMod.resetDemoAction> {
  return callRpc("actions", "resetDemoAction", args) as ReturnType<typeof ServerMod.resetDemoAction>;
}

export function submitLeaveAction(...args: Parameters<typeof ServerMod.submitLeaveAction>): ReturnType<typeof ServerMod.submitLeaveAction> {
  return callRpc("actions", "submitLeaveAction", args) as ReturnType<typeof ServerMod.submitLeaveAction>;
}

export function decideLeaveAction(...args: Parameters<typeof ServerMod.decideLeaveAction>): ReturnType<typeof ServerMod.decideLeaveAction> {
  return callRpc("actions", "decideLeaveAction", args) as ReturnType<typeof ServerMod.decideLeaveAction>;
}

export function nudgeLeaveAction(...args: Parameters<typeof ServerMod.nudgeLeaveAction>): ReturnType<typeof ServerMod.nudgeLeaveAction> {
  return callRpc("actions", "nudgeLeaveAction", args) as ReturnType<typeof ServerMod.nudgeLeaveAction>;
}

export function confirmReturnAction(...args: Parameters<typeof ServerMod.confirmReturnAction>): ReturnType<typeof ServerMod.confirmReturnAction> {
  return callRpc("actions", "confirmReturnAction", args) as ReturnType<typeof ServerMod.confirmReturnAction>;
}

export function updateKpiAction(...args: Parameters<typeof ServerMod.updateKpiAction>): ReturnType<typeof ServerMod.updateKpiAction> {
  return callRpc("actions", "updateKpiAction", args) as ReturnType<typeof ServerMod.updateKpiAction>;
}

export function advanceAppraisalAction(...args: Parameters<typeof ServerMod.advanceAppraisalAction>): ReturnType<typeof ServerMod.advanceAppraisalAction> {
  return callRpc("actions", "advanceAppraisalAction", args) as ReturnType<typeof ServerMod.advanceAppraisalAction>;
}

export function runAutopilotScanAction(...args: Parameters<typeof ServerMod.runAutopilotScanAction>): ReturnType<typeof ServerMod.runAutopilotScanAction> {
  return callRpc("actions", "runAutopilotScanAction", args) as ReturnType<typeof ServerMod.runAutopilotScanAction>;
}

export function decideAiAction(...args: Parameters<typeof ServerMod.decideAiAction>): ReturnType<typeof ServerMod.decideAiAction> {
  return callRpc("actions", "decideAiAction", args) as ReturnType<typeof ServerMod.decideAiAction>;
}

export function saveBrandAction(...args: Parameters<typeof ServerMod.saveBrandAction>): ReturnType<typeof ServerMod.saveBrandAction> {
  return callRpc("actions", "saveBrandAction", args) as ReturnType<typeof ServerMod.saveBrandAction>;
}

export function saveTermsAction(...args: Parameters<typeof ServerMod.saveTermsAction>): ReturnType<typeof ServerMod.saveTermsAction> {
  return callRpc("actions", "saveTermsAction", args) as ReturnType<typeof ServerMod.saveTermsAction>;
}

export function savePrefsAction(...args: Parameters<typeof ServerMod.savePrefsAction>): ReturnType<typeof ServerMod.savePrefsAction> {
  return callRpc("actions", "savePrefsAction", args) as ReturnType<typeof ServerMod.savePrefsAction>;
}

export function assignHeadAction(...args: Parameters<typeof ServerMod.assignHeadAction>): ReturnType<typeof ServerMod.assignHeadAction> {
  return callRpc("actions", "assignHeadAction", args) as ReturnType<typeof ServerMod.assignHeadAction>;
}

export function createInvitesAction(...args: Parameters<typeof ServerMod.createInvitesAction>): ReturnType<typeof ServerMod.createInvitesAction> {
  return callRpc("actions", "createInvitesAction", args) as ReturnType<typeof ServerMod.createInvitesAction>;
}

export function sendSinglePersonInviteAction(...args: Parameters<typeof ServerMod.sendSinglePersonInviteAction>): ReturnType<typeof ServerMod.sendSinglePersonInviteAction> {
  return callRpc("actions", "sendSinglePersonInviteAction", args) as ReturnType<typeof ServerMod.sendSinglePersonInviteAction>;
}

export function resendPendingInvitesAction(...args: Parameters<typeof ServerMod.resendPendingInvitesAction>): ReturnType<typeof ServerMod.resendPendingInvitesAction> {
  return callRpc("actions", "resendPendingInvitesAction", args) as ReturnType<typeof ServerMod.resendPendingInvitesAction>;
}

export function markInvitesSentAction(...args: Parameters<typeof ServerMod.markInvitesSentAction>): ReturnType<typeof ServerMod.markInvitesSentAction> {
  return callRpc("actions", "markInvitesSentAction", args) as ReturnType<typeof ServerMod.markInvitesSentAction>;
}

export function acceptInviteAction(...args: Parameters<typeof ServerMod.acceptInviteAction>): ReturnType<typeof ServerMod.acceptInviteAction> {
  return callRpc("actions", "acceptInviteAction", args) as ReturnType<typeof ServerMod.acceptInviteAction>;
}

export function createUnitAction(...args: Parameters<typeof ServerMod.createUnitAction>): ReturnType<typeof ServerMod.createUnitAction> {
  return callRpc("actions", "createUnitAction", args) as ReturnType<typeof ServerMod.createUnitAction>;
}

export function renameUnitAction(...args: Parameters<typeof ServerMod.renameUnitAction>): ReturnType<typeof ServerMod.renameUnitAction> {
  return callRpc("actions", "renameUnitAction", args) as ReturnType<typeof ServerMod.renameUnitAction>;
}

export function mergeUnitsAction(...args: Parameters<typeof ServerMod.mergeUnitsAction>): ReturnType<typeof ServerMod.mergeUnitsAction> {
  return callRpc("actions", "mergeUnitsAction", args) as ReturnType<typeof ServerMod.mergeUnitsAction>;
}

export function importPeopleAction(...args: Parameters<typeof ServerMod.importPeopleAction>): ReturnType<typeof ServerMod.importPeopleAction> {
  return callRpc("actions", "importPeopleAction", args) as ReturnType<typeof ServerMod.importPeopleAction>;
}

export function searchRegisteredOrgsAction(...args: Parameters<typeof ServerMod.searchRegisteredOrgsAction>): ReturnType<typeof ServerMod.searchRegisteredOrgsAction> {
  return callRpc("actions", "searchRegisteredOrgsAction", args) as ReturnType<typeof ServerMod.searchRegisteredOrgsAction>;
}

export function registerAction(...args: Parameters<typeof ServerMod.registerAction>): ReturnType<typeof ServerMod.registerAction> {
  return callRpc("actions", "registerAction", args) as ReturnType<typeof ServerMod.registerAction>;
}

export function bookDemoAction(...args: Parameters<typeof ServerMod.bookDemoAction>): ReturnType<typeof ServerMod.bookDemoAction> {
  return callRpc("actions", "bookDemoAction", args) as ReturnType<typeof ServerMod.bookDemoAction>;
}

export function markNoticesReadAction(...args: Parameters<typeof ServerMod.markNoticesReadAction>): ReturnType<typeof ServerMod.markNoticesReadAction> {
  return callRpc("actions", "markNoticesReadAction", args) as ReturnType<typeof ServerMod.markNoticesReadAction>;
}

export function markNoticeReadAction(...args: Parameters<typeof ServerMod.markNoticeReadAction>): ReturnType<typeof ServerMod.markNoticeReadAction> {
  return callRpc("actions", "markNoticeReadAction", args) as ReturnType<typeof ServerMod.markNoticeReadAction>;
}

export function saveWorkflowAction(...args: Parameters<typeof ServerMod.saveWorkflowAction>): ReturnType<typeof ServerMod.saveWorkflowAction> {
  return callRpc("actions", "saveWorkflowAction", args) as ReturnType<typeof ServerMod.saveWorkflowAction>;
}

export function nominateSuccessorAction(...args: Parameters<typeof ServerMod.nominateSuccessorAction>): ReturnType<typeof ServerMod.nominateSuccessorAction> {
  return callRpc("actions", "nominateSuccessorAction", args) as ReturnType<typeof ServerMod.nominateSuccessorAction>;
}

export function addRequirementAction(...args: Parameters<typeof ServerMod.addRequirementAction>): ReturnType<typeof ServerMod.addRequirementAction> {
  return callRpc("actions", "addRequirementAction", args) as ReturnType<typeof ServerMod.addRequirementAction>;
}

export function rateCompetencyAction(...args: Parameters<typeof ServerMod.rateCompetencyAction>): ReturnType<typeof ServerMod.rateCompetencyAction> {
  return callRpc("actions", "rateCompetencyAction", args) as ReturnType<typeof ServerMod.rateCompetencyAction>;
}

export function approveAssessmentAction(...args: Parameters<typeof ServerMod.approveAssessmentAction>): ReturnType<typeof ServerMod.approveAssessmentAction> {
  return callRpc("actions", "approveAssessmentAction", args) as ReturnType<typeof ServerMod.approveAssessmentAction>;
}

export function applyReadinessAction(...args: Parameters<typeof ServerMod.applyReadinessAction>): ReturnType<typeof ServerMod.applyReadinessAction> {
  return callRpc("actions", "applyReadinessAction", args) as ReturnType<typeof ServerMod.applyReadinessAction>;
}

export function addDevelopmentPlanAction(...args: Parameters<typeof ServerMod.addDevelopmentPlanAction>): ReturnType<typeof ServerMod.addDevelopmentPlanAction> {
  return callRpc("actions", "addDevelopmentPlanAction", args) as ReturnType<typeof ServerMod.addDevelopmentPlanAction>;
}

export function advanceDevelopmentAction(...args: Parameters<typeof ServerMod.advanceDevelopmentAction>): ReturnType<typeof ServerMod.advanceDevelopmentAction> {
  return callRpc("actions", "advanceDevelopmentAction", args) as ReturnType<typeof ServerMod.advanceDevelopmentAction>;
}

export function appointPersonAction(...args: Parameters<typeof ServerMod.appointPersonAction>): ReturnType<typeof ServerMod.appointPersonAction> {
  return callRpc("actions", "appointPersonAction", args) as ReturnType<typeof ServerMod.appointPersonAction>;
}

export function addTransferAction(...args: Parameters<typeof ServerMod.addTransferAction>): ReturnType<typeof ServerMod.addTransferAction> {
  return callRpc("actions", "addTransferAction", args) as ReturnType<typeof ServerMod.addTransferAction>;
}

export function toggleTransferAction(...args: Parameters<typeof ServerMod.toggleTransferAction>): ReturnType<typeof ServerMod.toggleTransferAction> {
  return callRpc("actions", "toggleTransferAction", args) as ReturnType<typeof ServerMod.toggleTransferAction>;
}

export function giveKudoAction(...args: Parameters<typeof ServerMod.giveKudoAction>): ReturnType<typeof ServerMod.giveKudoAction> {
  return callRpc("actions", "giveKudoAction", args) as ReturnType<typeof ServerMod.giveKudoAction>;
}

export function addDelegationAction(...args: Parameters<typeof ServerMod.addDelegationAction>): ReturnType<typeof ServerMod.addDelegationAction> {
  return callRpc("actions", "addDelegationAction", args) as ReturnType<typeof ServerMod.addDelegationAction>;
}

export function respondSurveyAction(...args: Parameters<typeof ServerMod.respondSurveyAction>): ReturnType<typeof ServerMod.respondSurveyAction> {
  return callRpc("actions", "respondSurveyAction", args) as ReturnType<typeof ServerMod.respondSurveyAction>;
}

export function addWellbeingAction(...args: Parameters<typeof ServerMod.addWellbeingAction>): ReturnType<typeof ServerMod.addWellbeingAction> {
  return callRpc("actions", "addWellbeingAction", args) as ReturnType<typeof ServerMod.addWellbeingAction>;
}

export function submitPromotionLetterAction(...args: Parameters<typeof ServerMod.submitPromotionLetterAction>): ReturnType<typeof ServerMod.submitPromotionLetterAction> {
  return callRpc("actions", "submitPromotionLetterAction", args) as ReturnType<typeof ServerMod.submitPromotionLetterAction>;
}

export function decidePromotionAction(...args: Parameters<typeof ServerMod.decidePromotionAction>): ReturnType<typeof ServerMod.decidePromotionAction> {
  return callRpc("actions", "decidePromotionAction", args) as ReturnType<typeof ServerMod.decidePromotionAction>;
}

export function moveNineBoxAction(...args: Parameters<typeof ServerMod.moveNineBoxAction>): ReturnType<typeof ServerMod.moveNineBoxAction> {
  return callRpc("actions", "moveNineBoxAction", args) as ReturnType<typeof ServerMod.moveNineBoxAction>;
}

export function addGoalAction(...args: Parameters<typeof ServerMod.addGoalAction>): ReturnType<typeof ServerMod.addGoalAction> {
  return callRpc("actions", "addGoalAction", args) as ReturnType<typeof ServerMod.addGoalAction>;
}

export function inviteDirectoryAction(...args: Parameters<typeof ServerMod.inviteDirectoryAction>): ReturnType<typeof ServerMod.inviteDirectoryAction> {
  return callRpc("actions", "inviteDirectoryAction", args) as ReturnType<typeof ServerMod.inviteDirectoryAction>;
}

export function updatePersonAction(...args: Parameters<typeof ServerMod.updatePersonAction>): ReturnType<typeof ServerMod.updatePersonAction> {
  return callRpc("actions", "updatePersonAction", args) as ReturnType<typeof ServerMod.updatePersonAction>;
}

export function updateProfileAction(...args: Parameters<typeof ServerMod.updateProfileAction>): ReturnType<typeof ServerMod.updateProfileAction> {
  return callRpc("actions", "updateProfileAction", args) as ReturnType<typeof ServerMod.updateProfileAction>;
}

export function beginMfaSetupAction(...args: Parameters<typeof ServerMod.beginMfaSetupAction>): ReturnType<typeof ServerMod.beginMfaSetupAction> {
  return callRpc("actions", "beginMfaSetupAction", args) as ReturnType<typeof ServerMod.beginMfaSetupAction>;
}

export function enableMfaAction(...args: Parameters<typeof ServerMod.enableMfaAction>): ReturnType<typeof ServerMod.enableMfaAction> {
  return callRpc("actions", "enableMfaAction", args) as ReturnType<typeof ServerMod.enableMfaAction>;
}

export function disableMfaAction(...args: Parameters<typeof ServerMod.disableMfaAction>): ReturnType<typeof ServerMod.disableMfaAction> {
  return callRpc("actions", "disableMfaAction", args) as ReturnType<typeof ServerMod.disableMfaAction>;
}

export function regenerateBackupCodesAction(...args: Parameters<typeof ServerMod.regenerateBackupCodesAction>): ReturnType<typeof ServerMod.regenerateBackupCodesAction> {
  return callRpc("actions", "regenerateBackupCodesAction", args) as ReturnType<typeof ServerMod.regenerateBackupCodesAction>;
}

export function separatePersonAction(...args: Parameters<typeof ServerMod.separatePersonAction>): ReturnType<typeof ServerMod.separatePersonAction> {
  return callRpc("actions", "separatePersonAction", args) as ReturnType<typeof ServerMod.separatePersonAction>;
}

export function reviewJoinRequestAction(...args: Parameters<typeof ServerMod.reviewJoinRequestAction>): ReturnType<typeof ServerMod.reviewJoinRequestAction> {
  return callRpc("actions", "reviewJoinRequestAction", args) as ReturnType<typeof ServerMod.reviewJoinRequestAction>;
}

export function sendMessageAction(...args: Parameters<typeof ServerMod.sendMessageAction>): ReturnType<typeof ServerMod.sendMessageAction> {
  return callRpc("actions", "sendMessageAction", args) as ReturnType<typeof ServerMod.sendMessageAction>;
}

export function markMessagesReadAction(...args: Parameters<typeof ServerMod.markMessagesReadAction>): ReturnType<typeof ServerMod.markMessagesReadAction> {
  return callRpc("actions", "markMessagesReadAction", args) as ReturnType<typeof ServerMod.markMessagesReadAction>;
}

export function markAllMessagesReadAction(...args: Parameters<typeof ServerMod.markAllMessagesReadAction>): ReturnType<typeof ServerMod.markAllMessagesReadAction> {
  return callRpc("actions", "markAllMessagesReadAction", args) as ReturnType<typeof ServerMod.markAllMessagesReadAction>;
}

export function deleteEntryAction(...args: Parameters<typeof ServerMod.deleteEntryAction>): ReturnType<typeof ServerMod.deleteEntryAction> {
  return callRpc("actions", "deleteEntryAction", args) as ReturnType<typeof ServerMod.deleteEntryAction>;
}

export function deleteEntriesAction(...args: Parameters<typeof ServerMod.deleteEntriesAction>): ReturnType<typeof ServerMod.deleteEntriesAction> {
  return callRpc("actions", "deleteEntriesAction", args) as ReturnType<typeof ServerMod.deleteEntriesAction>;
}

export function addFeedbackAction(...args: Parameters<typeof ServerMod.addFeedbackAction>): ReturnType<typeof ServerMod.addFeedbackAction> {
  return callRpc("actions", "addFeedbackAction", args) as ReturnType<typeof ServerMod.addFeedbackAction>;
}

export function assignTaskAction(...args: Parameters<typeof ServerMod.assignTaskAction>): ReturnType<typeof ServerMod.assignTaskAction> {
  return callRpc("actions", "assignTaskAction", args) as ReturnType<typeof ServerMod.assignTaskAction>;
}

export function updateTaskStatusAction(...args: Parameters<typeof ServerMod.updateTaskStatusAction>): ReturnType<typeof ServerMod.updateTaskStatusAction> {
  return callRpc("actions", "updateTaskStatusAction", args) as ReturnType<typeof ServerMod.updateTaskStatusAction>;
}

export function deleteTaskAction(...args: Parameters<typeof ServerMod.deleteTaskAction>): ReturnType<typeof ServerMod.deleteTaskAction> {
  return callRpc("actions", "deleteTaskAction", args) as ReturnType<typeof ServerMod.deleteTaskAction>;
}

export function uploadEmployeeCvAction(...args: Parameters<typeof ServerMod.uploadEmployeeCvAction>): ReturnType<typeof ServerMod.uploadEmployeeCvAction> {
  return callRpc("actions", "uploadEmployeeCvAction", args) as ReturnType<typeof ServerMod.uploadEmployeeCvAction>;
}

export function respondToAppraisalAction(...args: Parameters<typeof ServerMod.respondToAppraisalAction>): ReturnType<typeof ServerMod.respondToAppraisalAction> {
  return callRpc("actions", "respondToAppraisalAction", args) as ReturnType<typeof ServerMod.respondToAppraisalAction>;
}

export function sendPromotionLetterToEmployeeAction(...args: Parameters<typeof ServerMod.sendPromotionLetterToEmployeeAction>): ReturnType<typeof ServerMod.sendPromotionLetterToEmployeeAction> {
  return callRpc("actions", "sendPromotionLetterToEmployeeAction", args) as ReturnType<typeof ServerMod.sendPromotionLetterToEmployeeAction>;
}

export function acknowledgePromotionLetterAction(...args: Parameters<typeof ServerMod.acknowledgePromotionLetterAction>): ReturnType<typeof ServerMod.acknowledgePromotionLetterAction> {
  return callRpc("actions", "acknowledgePromotionLetterAction", args) as ReturnType<typeof ServerMod.acknowledgePromotionLetterAction>;
}

export function importHistoricalReportAction(...args: Parameters<typeof ServerMod.importHistoricalReportAction>): ReturnType<typeof ServerMod.importHistoricalReportAction> {
  return callRpc("actions", "importHistoricalReportAction", args) as ReturnType<typeof ServerMod.importHistoricalReportAction>;
}

export function deleteImportedReportAction(...args: Parameters<typeof ServerMod.deleteImportedReportAction>): ReturnType<typeof ServerMod.deleteImportedReportAction> {
  return callRpc("actions", "deleteImportedReportAction", args) as ReturnType<typeof ServerMod.deleteImportedReportAction>;
}

export function updateAuditAccessAction(...args: Parameters<typeof ServerMod.updateAuditAccessAction>): ReturnType<typeof ServerMod.updateAuditAccessAction> {
  return callRpc("actions", "updateAuditAccessAction", args) as ReturnType<typeof ServerMod.updateAuditAccessAction>;
}
