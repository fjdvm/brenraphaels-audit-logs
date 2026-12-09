export const authenticationActions = [
  'user.login', 'user.login_failed', 'user.logout', 'user.created', 'user.deleted', 'user.restored',
  'password.changed', 'password.forgot_requested', 'credentials.resent',
  'access_grant.granted', 'access_grant.revoked', 'audit_log.exported',
  'password.forgot_completed', 'user.role_changed',
  'account_request.declined', 'account_request.bulk_created', 'account_request.bulk_declined',
  'system.handoff_authorized', 'system.handoff_exchanged', 'system.handoff_denied',
  'payment_settings.changed',
  'user.access_cutoff_requested', 'user.access_cutoff_withdrawn',
  // The Portal's daily job that anonymizes long-deleted Users: one event per run, counts only.
  'users.anonymized',
  // Written by this service itself for retention (ADR-0006): counts and ids only.
  'audit_log.purged', 'audit_log.deletion_notice_sent',
] as const;

const hrmsTrainingActions = [
  'training.created', 'training.updated', 'training.rescheduled', 'training.cancelled',
  'training.employee_assigned', 'training.employee_unassigned', 'training.results_marked',
  'training.feedback_recorded', 'training.reminder_sent', 'training.notice_retried',
  'training_material.uploaded', 'training_material.deleted',
] as const;
const hrmsOfferActions = ['offer.document_deadline_extended', 'offer.forfeited', 'offer.document_replacement_requested', 'offer.document_replacement_cancelled', 'offer.document_resubmitted', 'offer.workplace_changed'] as const;
export const hrmsLeavingActions = [
  'resignation.recorded', 'resignation.edited', 'resignation.cancelled',
  'access_cutoff.requested', 'access_cutoff.withdrawn', 'access_cutoff.confirmed',
  'certificate_of_employment.issued', 'certificate_of_employment.resent',
  'previous_employee_flag.raised', 'previous_employee_flag.confirmed', 'previous_employee_flag.dismissed', 'previous_employee_flag.linked_manually',
  'rehire_record.created',
] as const;
// Bulk Onboarding actions (fjdvm/hrms#625). Counts and the Staff member only: see bulk-account-metadata.ts.
export const hrmsBulkAccountActions = ['account_request.bulk_requested', 'account_request.bulk_no_account_needed'] as const;
// Retention holds and the daily retention run (fjdvm/hrms#629). Ids, counts and flags only: see retention-metadata.ts.
export const hrmsRetentionActions = ['retention_hold.placed', 'retention_hold.lifted', 'retention_hold.expired', 'retention.run_completed'] as const;
// Erasing a Data request's personal data now (fjdvm/hrms#633), and the later removal of the Careers account when Careers was unreachable. Ids, counts and flags only: see retention-metadata.ts.
export const hrmsErasureActions = ['data_erasure.completed', 'data_erasure.careers_account_removed'] as const;
// Attendance imports, Biometric ID links and payroll inputs exports (fjdvm/hrms#634). Counts, period and format only: see attendance-metadata.ts.
// `attendance.imported` (Performance) is the older import and stays as it is.
export const hrmsAttendanceActions = ['attendance_file.imported', 'biometric_id.linked', 'payroll_inputs.exported'] as const;
// Importing existing Employees from a file (fjdvm/hrms#641). Counts only: see employee-import-metadata.ts. Each person created has the ordinary Employee-creation event.
export const hrmsEmployeeImportActions = ['employees.imported'] as const;
// Workplaces (fjdvm/hrms, POS branch sync): the POS list applied to HRMS, and HR-managed sites. Counts and ids only: see workplace-metadata.ts.
export const hrmsWorkplaceActions = ['workplaces.synced_from_pos', 'workplace.created', 'workplace.renamed', 'workplace.closed', 'workplace.reopened', 'workplaces.linked_existing'] as const;
// The HR Report exported from the Dashboard (fjdvm/hrms). Range, format, signed flag and section count only: see hr-report-metadata.ts.
export const hrmsHrReportActions = ['hr_report.exported'] as const;
const hrmsEmployeeActions = ['employee.document_replaced', 'employee.start_date_changed', ...hrmsLeavingActions, ...hrmsBulkAccountActions, ...hrmsRetentionActions, ...hrmsErasureActions, ...hrmsAttendanceActions, ...hrmsEmployeeImportActions, ...hrmsWorkplaceActions, ...hrmsHrReportActions] as const;
const hrmsPerformanceActions = [
  'kpi.activated', 'kpi.deactivated', 'weight_set.created', 'weight_set.updated',
  'performance_period.opened', 'non_working_date.added', 'non_working_date.updated',
  'non_working_date.removed', 'attendance.imported', 'attendance_day.excused',
  'attendance_day.marked_absent', 'attendance.no_attendance_confirmed', 'rating.saved',
  'development_need.flagged',
] as const;

const recordActions = ['record.created', 'record.updated', 'record.deleted', 'record.viewed'] as const;
export const imsActions = [
  ...recordActions,
  'purchase_requisition.submitted',
  'purchase_requisition.approved',
  'purchase_requisition.rejected',
  'purchase_order.created',
  'purchase_order.approved',
  'purchase_order.rejected',
  'delivery.received',
  'delivery.discrepancy_logged',
  'goods_receipt.inspected',
  'return_to_vendor.submitted',
  'return_to_vendor.approved',
  'return_to_vendor.rejected',
  'stock_in.approved',
  'stock_in.rejected',
  'stock_in.put_away',
  'cycle_count.reconciled',
  'loss_report.submitted',
  'loss_report.approved',
  'loss_report.rejected',
  'lot.recalled',
  'production_request.submitted',
  'production_request.approved',
  'production_request.rejected',
  'material.issued',
  'production_batch.stage_changed',
  'production_batch.qa_approved',
  'production_batch.qa_rejected',
  'stock_transfer.requested',
  'stock_transfer.approved',
  'stock_transfer.rejected',
  'stock_transfer.dispatched',
  'stock_transfer.received',
  'ims.signed_in',
  'ims.access_denied',
] as const;

/**
 * CREOMS (Source CRMS) Actions by the Module they are sent with (fjdvm/epic-crms, every action and event audited,
 * 2026-12-01). The pairing is the producer contract; Action and Module are still validated independently.
 */
export const crmsActionsByModule = {
  Overview: [
    'ai_insight.run', 'ai_insight.dismissed', 'ai_advisor.asked',
    'dashboard.pdf_exported', 'dashboard.ai_insights_pdf_exported', 'feedback.analysis_run',
  ],
  'Customer Profiles': [
    'walk_in_customer.created', 'walk_in_customer.updated', 'customer_profile.viewed',
    'customer_note.created', 'customer_note.viewed',
    'customer_task.created', 'customer_task.done', 'customer_task.reopened',
    'customer_task.due_date_changed', 'customer_task.reassigned',
  ],
  Orders: [
    'order.placed', 'order.expired', 'order.email_sent', 'order.email_failed', 'order.email_resent',
    'order.delivery_fee_quoted', 'order.confirmed', 'order.rejected', 'order.cancelled', 'order.items_cancelled',
    'order.cancellation_requested', 'order.cancel_request_approved', 'order.cancel_request_declined',
    'order.packing_slip_downloaded', 'cod_flag.raised', 'cod_flag.ask_gcash', 'cod_amount.changed',
    'storefront.sync_requested',
  ],
  'Products & Stocks': [
    'product_content.published', 'product_content.removed', 'product_price.changed', 'product_image.saved',
    'product_stock.synced', 'product.removed',
  ],
  Payments: [
    'order.marked_paid', 'refund.checked', 'refund.retried', 'refund.restarted', 'refund.sent_by_hand',
  ],
  Fulfilment: [
    'order.preparing', 'order.dispatched', 'order.dispatch_updated', 'order.delivered', 'order.delivered_by_courier',
    'order.delivery_photo_attached', 'order.delivery_photo_reconciled', 'order.cod_collected',
    'order.cancelled_after_dispatch', 'order.cancellation_proof_reconciled',
    'failed_delivery.recorded', 'failed_delivery.rebooked', 'failed_delivery.restocked', 'failed_delivery.written_off',
    'delivery_photo.imported',
  ],
  Returns: [
    'return.approved', 'return.declined', 'return.goods_received', 'return.refunded', 'return.replaced',
    'return.decided', 'return.inspected', 'return.refund_approved', 'return.refund_started',
    'return.refund_destination_viewed', 'return.refund_destination_changed', 'return.refund_proof_saved',
    'return.refund_proof_reconciled', 'return.replacement_order_created', 'return.window_extended', 'return.lot_code_changed',
    'refund_proof.read', 'refund_proof.corrected', 'refund_proof.flag_overridden',
    'writeoff.requested', 'writeoff.approved',
  ],
  'Customer Support': [
    'ticket.opened', 'ticket.claimed', 'ticket.released', 'ticket.status_changed', 'ticket.priority_changed',
    'ticket.category_changed', 'ticket.ai_priority_accepted', 'ticket.ai_category_accepted',
    'ticket.ai_priority_changed', 'ticket.ai_category_changed',
    'ticket.replied', 'ticket.note_added', 'ticket.put_on_hold', 'ticket.taken_off_hold', 'ticket.escalated',
    'ticket.reassigned', 'ticket.drafted_reply_requested', 'ticket.drafted_reply_sent',
    'order_assistant.answer_marked_wrong', 'ticket.auto_reply_on', 'ticket.auto_reply_off', 'ticket.ai_auto_replied',
  ],
  Management: [
    'approval.requested', 'approval.claimed', 'approval.granted', 'approval.declined', 'approval_limit.changed',
    'ai_suggestion.accepted', 'free_delivery_threshold.changed', 'payment_window.changed',
    'payment_account.added', 'payment_account.edited', 'payment_account.deleted', 'payment_account.activated',
    'payment_account.deactivated', 'payment_account.qr_set', 'payment_account.qr_removed',
    'payment_method.enabled', 'payment_method.disabled', 'service_levels.changed', 'automatic_checks.changed',
    'working_hours.changed', 'holidays.changed', 'holidays.refreshed',
    'senior_pwd_discount.changed', 'pwd.id_read', 'pwd.photo_viewed', 'pwd.approved', 'pwd.declined', 'pwd.revoked',
  ],
  System: ['system.error'],
} as const;

/** CRMS Actions sent with no Module: signing in and out, refused access, uploaded files shared by every screen, and Staff emails. */
export const crmsActionsWithoutModule = [
  'crms.signed_in', 'crms.signed_out', 'crms.access_denied', 'file.upload_started', 'file.uploaded', 'file.viewed',
  // An email copy of an in-app alert to a Staff member (fjdvm/epic-crms#924), sent or failed, with no email address.
  'staff_email.sent', 'staff_email.failed',
] as const;

/** Customer-facing storefront Actions (Source Ecommerce). Staff actions taken through CREOMS are recorded by CRMS only. */
export const ecommerceActions = [
  // Kept so earlier events stay valid.
  'customer.address_changed', 'order.cancelled', 'order.packed', 'order.stock_reserved', 'order.stock_released',
  'feedback.request_sent',
  // Account and sign-in.
  'customer.signed_up', 'customer.welcome_email_sent', 'customer.returned', 'customer.welcome_back_email_sent',
  'customer.signed_in', 'customer.sign_in_failed', 'customer.signed_out',
  'customer.password_changed', 'customer.password_reset_requested', 'customer.password_reset_completed',
  'customer.email_verified', 'customer.verification_resent', 'customer.profile_completed', 'customer.profile_updated',
  'customer.address_added', 'customer.address_updated', 'customer.address_removed', 'customer.default_address_set',
  'customer.account_deleted', 'senior_pwd.id_uploaded',
  // Orders and payment.
  'order.placed', 'order.expired', 'order.cancel_requested', 'order.cancel_request_withdrawn',
  'order.received_confirmed', 'order.feedback_submitted',
  'payment.invoice_created', 'payment.completed', 'payment.expired',
  'refund.succeeded', 'refund.failed', 'payout.succeeded', 'payout.failed',
  // Delivery reported by the courier.
  'delivery.status_changed', 'delivery.completed_by_courier',
  // Returns.
  'return.requested', 'return.evidence_uploaded', 'return.cancelled',
  // Support and the Order assistant.
  'support_ticket.opened', 'support_ticket.message_sent', 'support_ticket.completed', 'support_ticket.reopened',
  'support_ticket.auto_completed', 'support_ticket.returned_from_hold', 'contact.message_sent', 'assistant.handoff_sent',
  // Housekeeping and notifications.
  'assistant_chat.purged', 'delivery_photo.purged', 'customer_notification.sent', 'customer_notification.failed',
  // Careers account removal (ecommerce#468): the daily dormant-account job, and an Applicant erasure HRMS asks for. Ids and counts only.
  'careers_account.purged', 'careers_account.deleted_on_request',
] as const;

export const actionCatalog = {
  CRMS: [
    ...recordActions,
    ...new Set(Object.values(crmsActionsByModule).flat()),
    ...crmsActionsWithoutModule,
  ],
  HRMS: [
    ...recordActions,
    'job_posting.created', 'job_posting.updated', 'job_posting.published',
    'job_posting.closed', 'job_posting.filled',
    'job_template.created', 'job_template.updated', 'job_template.deleted',
    ...hrmsTrainingActions,
    ...hrmsPerformanceActions,
    ...hrmsOfferActions,
    ...hrmsEmployeeActions,
  ],
  POS: recordActions, IMS: imsActions,
  Authentication: authenticationActions,
  'File storage': ['file.uploaded', 'file.downloaded', 'file.deleted', 'file.shared'],
  Notifications: ['notification.sent', 'notification.failed'],
  Ecommerce: ecommerceActions,
} as const;
export const sources = Object.keys(actionCatalog) as Array<keyof typeof actionCatalog>;

// Portal Module names plus producer vocabulary; retain legacy names for earlier events.
export const moduleCatalog: Partial<Record<keyof typeof actionCatalog, readonly string[]>> = {
  CRMS: ['Dashboard', 'Customer Profiles', 'Campaigns', 'Conversations', 'Tickets', 'Orders', 'Payments', 'Fulfilment', 'Returns', 'Marketing', 'Feedback',
    // Portal Module names CREOMS sends since 2026-12-01, plus the areas outside a Module.
    ...Object.keys(crmsActionsByModule).filter(module => !['Customer Profiles', 'Orders', 'Payments', 'Fulfilment', 'Returns'].includes(module))],
  HRMS: ['Dashboard', 'Recruitment and Hiring', 'Employee Information', 'Payroll & ESS', 'Attendance Biometrics', 'User Management', 'Training', 'Performance'],
  POS: ['Dashboard', 'Sales Processing', 'Order Management', 'Product Management/Price Configuration', 'Sales Report Analytics', 'Location/Branch Management', 'Stock Management'],
  IMS: ['Dashboard', 'Resources & Suppliers', 'Orders & Procurement', 'Goods Receiving', 'Inventory', 'Production & Quality', 'Stock Transfer',
    'Inventory Module', 'Production and Quality', 'Distribution'],
};
export const catalog = sources.map(source => ({ source, modules: moduleCatalog[source] ?? [], actions: actionCatalog[source] }));
