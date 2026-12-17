/** Backend `PermissionChoice` values (django) — use for guards and UI gates. */
export const PORTAL_PERMISSIONS = {
  PORTAL_ACCESS: 'portal_access',
  PORTAL_READ_USAGE: 'portal_read_usage',

  PORTAL_READ_RECITER: 'portal_read_reciter',
  PORTAL_CREATE_RECITER: 'portal_create_reciter',
  PORTAL_UPDATE_RECITER: 'portal_update_reciter',
  PORTAL_DELETE_RECITER: 'portal_delete_reciter',

  PORTAL_READ_RECITATION: 'portal_read_recitation',
  PORTAL_CREATE_RECITATION: 'portal_create_recitation',
  PORTAL_UPDATE_RECITATION: 'portal_update_recitation',
  PORTAL_DELETE_RECITATION: 'portal_delete_recitation',

  PORTAL_UPLOAD_TIMING: 'portal_upload_timing',

  PORTAL_READ_TEXT_ASSET: 'portal_read_text_asset',
  PORTAL_CREATE_TEXT_ASSET: 'portal_create_text_asset',
  PORTAL_UPDATE_TEXT_ASSET: 'portal_update_text_asset',
  PORTAL_DELETE_TEXT_ASSET: 'portal_delete_text_asset',

  PORTAL_READ_MUSHAF: 'portal_read_mushaf',
  PORTAL_CREATE_MUSHAF: 'portal_create_mushaf',
  PORTAL_UPDATE_MUSHAF: 'portal_update_mushaf',
  PORTAL_DELETE_MUSHAF: 'portal_delete_mushaf',

  PORTAL_READ_FONT: 'portal_read_font',
  PORTAL_CREATE_FONT: 'portal_create_font',
  PORTAL_UPDATE_FONT: 'portal_update_font',
  PORTAL_DELETE_FONT: 'portal_delete_font',

  /** Programs (portal) — dormant until BE API ships. */
  PORTAL_READ_PROGRAM: 'portal_read_program',
  PORTAL_CREATE_PROGRAM: 'portal_create_program',
  PORTAL_UPDATE_PROGRAM: 'portal_update_program',
  PORTAL_DELETE_PROGRAM: 'portal_delete_program',

  PORTAL_READ_PUBLISHER: 'portal_read_publisher',
  PORTAL_CREATE_PUBLISHER: 'portal_create_publisher',
  PORTAL_UPDATE_PUBLISHER: 'portal_update_publisher',
  PORTAL_DELETE_PUBLISHER: 'portal_delete_publisher',

  /** Reading the selected publisher's issue reports; a reporter always reads their own. */
  PORTAL_VIEW_ISSUE_REPORTS: 'portal_view_issue_reports',
  /** Commenting on other people's issue reports (implies view); a reporter always answers their own. */
  PORTAL_REPLY_ISSUE_REPORTS: 'portal_reply_issue_reports',
  /** Issue report create/update/delete — placeholders: the backend leaves these to the reporter. */
  PORTAL_CREATE_ISSUE_REPORT: 'portal_create_issue_report',
  PORTAL_UPDATE_ISSUE_REPORT: 'portal_update_issue_report',
  PORTAL_DELETE_ISSUE_REPORT: 'portal_delete_issue_report',

  PORTAL_VIEW_PUBLISHER_MEMBERS: 'portal_view_publisher_members',
  PORTAL_INVITE_PUBLISHER_MEMBERS: 'portal_invite_publisher_members',
  PORTAL_READ_GROUP: 'portal_read_group',
  PORTAL_CREATE_GROUP: 'portal_create_group',
  PORTAL_UPDATE_GROUP: 'portal_update_group',
  PORTAL_DELETE_GROUP: 'portal_delete_group',
  PORTAL_UPDATE_PUBLISHER_MEMBERS: 'portal_update_publisher_members',
  PORTAL_DELETE_PUBLISHER_MEMBERS: 'portal_delete_publisher_members',

  PORTAL_VIEW_ACCESS_REQUESTS: 'portal_view_access_requests',
  PORTAL_ACCEPT_OR_REJECT_ACCESS_REQUESTS: 'portal_accept_or_reject_access_requests',
  PORTAL_MANAGE_ACCESS_REQUESTS_SETTINGS: 'portal_manage_access_requests_settings',

  PORTAL_REVIEW_CONTENT: 'portal_review_content',
  /** Choosing which fully approved translation/tafsir version consumers see. */
  PORTAL_PUBLISH_CONTENT: 'portal_publish_content',
  /** Removing a version from the quran-pm CLI and every consumer surface (Itqan admins). */
  PORTAL_REMOVE_PACKAGE_VERSION: 'portal_remove_package_version',
  /** Creating the publisher's shelves (community quran-pm package sources) and filling them. */
  PORTAL_MANAGE_SHELVES: 'portal_manage_shelves',
  /** Editing an asset's text (content editor, uploading or restoring a version);
   *  PORTAL_UPDATE_* covers metadata only. */
  PORTAL_EDIT_TEXT_ASSET_CONTENT: 'portal_edit_text_asset_content',

  PORTAL_ACCESS_ALL_LANGUAGES: 'portal_access_all_languages',
  PORTAL_MANAGE_ASSET_COLUMNS: 'portal_manage_asset_columns',
  PORTAL_ADD_ASSET_LANGUAGE: 'portal_add_asset_language',
} as const;

export type PortalPermissionCode = (typeof PORTAL_PERMISSIONS)[keyof typeof PORTAL_PERMISSIONS];
