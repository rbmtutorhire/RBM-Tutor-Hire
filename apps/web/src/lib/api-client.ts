import type {
  AcceptInviteRequest,
  AdminAuditLogDetail,
  AdminAuditLogListQuery,
  AdminAuditLogListResponse,
  AdminMessageCreateRequest,
  AdminMessageInboxQuery,
  AdminMessageInboxResponse,
  AdminMessageListQuery,
  AdminMessageThreadSeenRequest,
  AdminMessageThreadSeenResponse,
  AdminRole,
  AdminRoleCreateRequest,
  AdminRoleListResponse,
  AdminRoleUpdateRequest,
  AdminSchoolBlockRequest,
  AdminSchoolDetail,
  AdminSchoolListQuery,
  AdminSchoolListResponse,
  AdminMasterClassSubject,
  AdminMasterClassSubjectCreateRequest,
  AdminMasterClassSubjectGroupPageResponse,
  AdminMasterClassSubjectPageResponse,
  AdminMasterClassSubjectQuery,
  AdminMasterItem,
  AdminMasterListQuery,
  AdminMasterListResponse,
  AdminMasterPageResponse,
  AdminMasterType,
  AdminMasterWriteRequest,
  AdminNotification,
  AdminNotificationListQuery,
  AdminNotificationListResponse,
  AdminNotificationTemplate,
  AdminNotificationTemplateCreateRequest,
  AdminNotificationTemplateListQuery,
  AdminNotificationTemplateListResponse,
  AdminNotificationTemplateUpdateRequest,
  AdminSchoolVerifyRequest,
  AdminTeacherBulkRequest,
  AdminTeacherBulkResponse,
  AdminTeacherCorrectionRequest,
  AdminTeacherDetail,
  AdminTeacherDocumentPreviewResponse,
  AdminTeacherListQuery,
  AdminTeacherListResponse,
  AdminTeacherRejectRequest,
  AdminTeacherStrikeRequest,
  AdminTeacherStrikeResponse,
  AdminTeamListQuery,
  AdminTeamListResponse,
  AdminTeamMember,
  AdminTeamMemberCreateRequest,
  AdminTeamMemberCreateResponse,
  AdminTeamMemberUpdateRequest,
  AdminTeamResetPasswordRequest,
  AdminTeamResetPasswordResponse,
  AdminTeamResendInviteResponse,
  AdminTeamRevokeRequest,
  AcceptInviteResponse,
  AdminRequestCardListResponse,
  ChangeMobileRequest,
  ChangeMobileResponse,
  ChangePasswordRequest,
  EmailDeliverySettings,
  EmailDeliverySettingsUpdate,
  EmailTokenRequest,
  ErrorCode,
  ErrorField,
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  LegalCurrentResponse,
  LoginRequest,
  LoginResponse,
  MasterBoardsResponse,
  MasterClassesResponse,
  MasterClassSubjectsResponse,
  MasterDistrictsResponse,
  MasterExperienceLevelsResponse,
  MasterHiringTypesResponse,
  MasterPincodeResponse,
  MasterPincodesResponse,
  MasterQualificationsResponse,
  MasterSchoolTypesResponse,
  MasterStatesResponse,
  MasterSubjectsResponse,
  MeResponse,
  Message,
  MessageListResponse,
  NotificationHistoryItem,
  NotificationHistoryListQuery,
  NotificationHistoryListResponse,
  NotificationReadAllResponse,
  NotificationRole,
  NotificationRoleSetting,
  NotificationSettingsResponse,
  NotificationSettingsUpdateRequest,
  OnboardingEventRequest,
  OnboardingFunnelQuery,
  OnboardingFunnelResponse,
  PasswordChangedResponse,
  PipelineCard,
  PipelineCardListResponse,
  RefreshResponse,
  RegisterRequest,
  RegisterResponse,
  RequestCreateRequest,
  RequestCreateResponse,
  RequestListQuery,
  RequestRespondRequest,
  RequestSourceRequest,
  RequestSourceResponse,
  RequirementCreateRequest,
  RequirementListQuery,
  RequirementListResponse,
  RequirementStatusRequest,
  RequirementSummary,
  RequirementUpdateRequest,
  ResendOtpRequest,
  ResendOtpResponse,
  ResendVerificationRequest,
  ResendVerificationResponse,
  ResetPasswordRequest,
  SchoolCandidateDetail,
  SchoolCompleteResponse,
  SchoolContactEmailRequestResponse,
  SchoolContactEmailVerifyRequest,
  SchoolContactEmailVerifyResponse,
  SchoolContactPhoneOtpRequestResponse,
  SchoolContactPhoneVerifyRequest,
  SchoolContactPhoneVerifyResponse,
  SchoolDocument,
  SchoolDocumentListResponse,
  SchoolDocumentPreviewResponse,
  SchoolDocumentRecordRequest,
  SchoolDocumentUploadUrlRequest,
  SchoolDocumentUploadUrlResponse,
  SchoolPipelineInterviewCompleteRequest,
  SchoolPipelineMarkJoinedRequest,
  SchoolPipelineMarkJoinedResponse,
  SchoolPipelineNoShowResponse,
  SchoolPipelineRejectRequest,
  SchoolMessageCreateRequest,
  SchoolPipelineScheduleInterviewRequest,
  SchoolProfileUpdateRequest,
  SchoolSummary,
  SessionUser,
  TeacherAgreementAcceptance,
  TeacherAgreementAcceptRequest,
  TeacherAgreementCurrent,
  TeacherBaseRequest,
  TeacherCompleteResponse,
  TeacherDocument,
  TeacherDocumentListResponse,
  TeacherDocumentPreviewResponse,
  TeacherDocumentRegisterRequest,
  TeacherDocumentUploadUrlRequest,
  TeacherDocumentUploadUrlResponse,
  TeacherRequest,
  TeacherRequestListResponse,
  TeacherDomainRequest,
  TeacherLocationsRequest,
  TeacherSummary,
  VerifyEmailResponse,
  VerifyMobileRequest,
  VerifyMobileResponse,
  WhatsappAccount,
  WhatsappAccountCreate,
  WhatsappAccountListResponse,
  WhatsappAccountUpdate,
  WhatsappAudience,
  WhatsappAudienceAssign,
  WhatsappAudienceCreate,
  WhatsappAudienceListResponse,
  WhatsappAudienceUpdate,
  WhatsappCampaignAction,
  WhatsappCampaignCreate,
  WhatsappCampaignDetail,
  WhatsappCampaignListQuery,
  WhatsappCampaignListResponse,
  WhatsappCampaignPreview,
  WhatsappCampaignPreviewResponse,
  WhatsappContact,
  WhatsappContactArchive,
  WhatsappContactArchiveResponse,
  WhatsappContactBulkTags,
  WhatsappContactBulkTagsResponse,
  WhatsappContactCreate,
  WhatsappContactDetail,
  WhatsappContactListQuery,
  WhatsappContactListResponse,
  WhatsappContactRestore,
  WhatsappContactRestoreResponse,
  WhatsappContactTagListResponse,
  WhatsappContactTagUsage,
  WhatsappContactUpdate,
  WhatsappConversation,
  WhatsappConversationListQuery,
  WhatsappConversationListResponse,
  WhatsappConversationMessageSend,
  WhatsappConversationMessageSendResponse,
  WhatsappConversationNoteCreate,
  WhatsappConversationNoteCreateResponse,
  WhatsappConversationStateUpdate,
  WhatsappConversationThreadResponse,
  WhatsappMediaRetryResponse,
  WhatsappImportCommitResponse,
  WhatsappImportListQuery,
  WhatsappImportListResponse,
  WhatsappImportMapping,
  WhatsappImportPreviewResponse,
  WhatsappNumberHealth,
  WhatsappRecipientListQuery,
  WhatsappRecipientListResponse,
  WhatsappSettings,
  WhatsappSettingsUpdate,
  WhatsappSummary,
  WhatsappTagAction,
  WhatsappTagActionResponse,
  WhatsappTagCreate,
  WhatsappTemplate,
  WhatsappTemplateCreate,
  WhatsappTemplateListQuery,
  WhatsappTemplateListResponse,
  WhatsappTemplateUpdate,
} from '@rbm/contracts';

export type ApiErrorCode = ErrorCode | 'NETWORK_ERROR' | 'UNKNOWN_ERROR';

interface ApiErrorOptions {
  fields?: ErrorField[];
  details?: Record<string, unknown>;
  requestId?: string;
  retryAfterSeconds?: number;
}

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly fields?: ErrorField[];
  readonly details?: Record<string, unknown>;
  readonly requestId?: string;
  readonly retryAfterSeconds?: number;

  constructor(code: ApiErrorCode, status: number, message: string, options: ApiErrorOptions = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.fields = options.fields;
    this.details = options.details;
    this.requestId = options.requestId;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

interface ErrorBody {
  code: ApiErrorCode;
  message: string;
  fields?: ErrorField[];
  details?: Record<string, unknown>;
  request_id?: string;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  auth?: boolean;
  retry?: boolean;
  reportError?: boolean;
}

function toQueryString(query: object): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      params.set(key, String(value));
    }
  }

  return params.toString();
}

let accessToken: string | null = null;
let refreshPromise: Promise<string> | null = null;
let whatsappAccountId: string | null = null;
let whatsappAudienceId: string | null = null;

export function setWhatsappAccountId(accountId: string | null): void {
  whatsappAccountId = accountId;
}

export function getWhatsappAccountId(): string | null {
  return whatsappAccountId;
}

export function setWhatsappAudienceId(audienceId: string | null): void {
  whatsappAudienceId = audienceId;
}

export function getWhatsappAudienceId(): string | null {
  return whatsappAudienceId;
}

export function withWhatsappAccountParam(path: string): string {
  if (whatsappAccountId === null) {
    return path;
  }

  const queryIndex = path.indexOf('?');
  const pathname = queryIndex === -1 ? path : path.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : path.slice(queryIndex + 1);
  const params = new URLSearchParams(query);

  if (!params.has('account_id')) {
    params.set('account_id', whatsappAccountId);
  }

  const nextQuery = params.toString();
  return nextQuery === '' ? pathname : `${pathname}?${nextQuery}`;
}

const whatsappAudienceScopedPrefixes = [
  '/v1/admin/whatsapp/contacts',
  '/v1/admin/whatsapp/imports',
  '/v1/admin/whatsapp/templates',
  '/v1/admin/whatsapp/campaigns',
  '/v1/admin/whatsapp/conversations',
];

function withWhatsappAudienceParam(path: string): string {
  if (whatsappAudienceId === null) {
    return path;
  }

  const queryIndex = path.indexOf('?');
  const pathname = queryIndex === -1 ? path : path.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : path.slice(queryIndex + 1);
  const params = new URLSearchParams(query);

  if (!params.has('audience_id')) {
    params.set('audience_id', whatsappAudienceId);
  }

  const nextQuery = params.toString();
  return nextQuery === '' ? pathname : `${pathname}?${nextQuery}`;
}

function scopeWhatsappOperatorPath(path: string): string {
  if (
    !path.startsWith('/v1/admin/whatsapp/') ||
    path === '/v1/admin/whatsapp/accounts' ||
    path.startsWith('/v1/admin/whatsapp/accounts?') ||
    path.startsWith('/v1/admin/whatsapp/accounts/')
  ) {
    return path;
  }

  const withAccount = withWhatsappAccountParam(path);

  return whatsappAudienceScopedPrefixes.some((prefix) => withAccount.startsWith(prefix))
    ? withWhatsappAudienceParam(withAccount)
    : withAccount;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function clearAccessToken(): void {
  accessToken = null;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function apiOrigin(): string {
  return (process.env.API_ORIGIN ?? 'http://localhost:3000').replace(/\/+$/, '');
}

function retryAfter(response: Response): number | undefined {
  const header = response.headers.get('Retry-After');
  if (header === null) {
    return undefined;
  }

  const seconds = Number.parseInt(header, 10);
  return Number.isFinite(seconds) ? seconds : undefined;
}

function parsePayload(text: string): unknown {
  if (text.length === 0) {
    return undefined;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

async function send<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (options.body !== undefined && options.formData === undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.auth !== false && accessToken !== null) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  let response: Response;

  try {
    response = await fetch(`${apiOrigin()}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body:
        options.formData ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
      credentials: 'include',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(
      'NETWORK_ERROR',
      0,
      'We could not reach the server. Check your connection and try again.',
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  const payload = parsePayload(text);

  if (!response.ok) {
    const error = (payload as { error?: ErrorBody } | undefined)?.error;

    throw new ApiError(
      error?.code ?? 'UNKNOWN_ERROR',
      response.status,
      error?.message ?? 'The request could not be completed.',
      {
        fields: error?.fields,
        details: error?.details,
        requestId: error?.request_id,
        retryAfterSeconds: retryAfter(response),
      },
    );
  }

  if (
    payload === null ||
    typeof payload !== 'object' ||
    (payload as { success?: unknown }).success !== true
  ) {
    throw new ApiError('UNKNOWN_ERROR', 502, 'The server returned an unexpected response.');
  }

  return (payload as { data: T }).data;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const scopedPath = scopeWhatsappOperatorPath(path);

  try {
    return await send<T>(scopedPath, options);
  } catch (error) {
    const canRefresh =
      error instanceof ApiError &&
      error.status === 401 &&
      options.auth !== false &&
      options.retry !== false;

    if (!canRefresh) {
      if (error instanceof ApiError && options.reportError !== false) {
        reportApiError(error, scopedPath, options);
      }

      throw error;
    }

    try {
      await refreshAccessToken();
    } catch {
      clearAccessToken();
      notifySessionExpired();
      throw error;
    }

    try {
      return await send<T>(scopedPath, { ...options, retry: false });
    } catch (retryError) {
      const sessionExpired = retryError instanceof ApiError && retryError.status === 401;

      if (sessionExpired) {
        clearAccessToken();
        notifySessionExpired();
      } else if (retryError instanceof ApiError && options.reportError !== false) {
        reportApiError(retryError, scopedPath, options);
      }

      throw retryError;
    }
  }
}

async function sendBlob(rawPath: string): Promise<Blob> {
  const path = scopeWhatsappOperatorPath(rawPath);

  async function attempt(): Promise<Response> {
    try {
      return await fetch(`${apiOrigin()}${path}`, {
        headers: {
          Accept: 'text/csv',
          ...(accessToken === null ? {} : { Authorization: `Bearer ${accessToken}` }),
        },
        credentials: 'include',
        cache: 'no-store',
      });
    } catch {
      throw new ApiError(
        'NETWORK_ERROR',
        0,
        'We could not reach the server. Check your connection and try again.',
      );
    }
  }

  let response = await attempt();

  if (response.status === 401) {
    try {
      await refreshAccessToken();
    } catch {
      clearAccessToken();
      notifySessionExpired();
      throw new ApiError('AUTH_EXPIRED', 401, 'Your session has expired. Sign in again.');
    }

    response = await attempt();
  }

  if (!response.ok) {
    const payload = parsePayload(await response.text()) as { error?: ErrorBody } | undefined;

    throw new ApiError(
      payload?.error?.code ?? 'UNKNOWN_ERROR',
      response.status,
      payload?.error?.message ?? 'The file could not be downloaded.',
      {
        fields: payload?.error?.fields,
        details: payload?.error?.details,
        requestId: payload?.error?.request_id,
      },
    );
  }

  return response.blob();
}

export const SESSION_EXPIRED_EVENT = 'rbm:session-expired';
export const API_ERROR_EVENT = 'rbm:api-error';

export interface ApiErrorEventDetail {
  code: ApiErrorCode;
  status: number;
  message: string;
  method: string;
  path: string;
  requestId?: string;
}

function reportApiError(error: ApiError, path: string, options: RequestOptions): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.dispatchEvent(
    new CustomEvent<ApiErrorEventDetail>(API_ERROR_EVENT, {
      detail: {
        code: error.code,
        status: error.status,
        message: error.message,
        method: options.method ?? 'GET',
        path,
        ...(error.requestId === undefined ? {} : { requestId: error.requestId }),
      },
    }),
  );
}

function notifySessionExpired(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
}

export async function refreshAccessToken(): Promise<string> {
  if (refreshPromise === null) {
    refreshPromise = (async () => {
      const data = await send<RefreshResponse>('/v1/auth/refresh', {
        method: 'POST',
        auth: false,
      });
      setAccessToken(data.access_token);
      return data.access_token;
    })().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || error.fields === undefined) {
    return {};
  }

  return Object.fromEntries(error.fields.map((field) => [field.field, field.issue]));
}

export const api = {
  legal: {
    current: () => request<LegalCurrentResponse>('/v1/legal/current', { auth: false }),
  },
  me: {
    get: () => request<MeResponse>('/v1/me'),
    school: {
      updateProfile: (body: SchoolProfileUpdateRequest) =>
        request<SchoolSummary>('/v1/me/school/profile', { method: 'PUT', body }),
      complete: () => request<SchoolCompleteResponse>('/v1/me/school/complete', { method: 'POST' }),
      requestPhoneOtp: () =>
        request<SchoolContactPhoneOtpRequestResponse>('/v1/me/school/contact/phone/request-otp', {
          method: 'POST',
        }),
      verifyPhoneOtp: (body: SchoolContactPhoneVerifyRequest) =>
        request<SchoolContactPhoneVerifyResponse>('/v1/me/school/contact/phone/verify-otp', {
          method: 'POST',
          body,
        }),
      requestEmailVerification: () =>
        request<SchoolContactEmailRequestResponse>(
          '/v1/me/school/contact/email/request-verification',
          { method: 'POST' },
        ),
      verifyContactEmail: (body: SchoolContactEmailVerifyRequest) =>
        request<SchoolContactEmailVerifyResponse>('/v1/me/school/contact/email/verify', {
          method: 'POST',
          body,
          auth: false,
        }),
      documents: {
        list: () => request<SchoolDocumentListResponse>('/v1/me/school/documents'),
        uploadUrl: (body: SchoolDocumentUploadUrlRequest) =>
          request<SchoolDocumentUploadUrlResponse>('/v1/me/school/documents/upload-url', {
            method: 'POST',
            body,
          }),
        record: (body: SchoolDocumentRecordRequest) =>
          request<SchoolDocument>('/v1/me/school/documents', { method: 'POST', body }),
        preview: (id: string) =>
          request<SchoolDocumentPreviewResponse>(`/v1/me/school/documents/${id}/preview-url`, {
            method: 'POST',
          }),
        remove: (id: string) =>
          request<void>(`/v1/me/school/documents/${id}`, { method: 'DELETE' }),
      },
    },
  },
  notifications: {
    list: (query: NotificationHistoryListQuery) =>
      request<NotificationHistoryListResponse>(`/v1/notifications?${toQueryString(query)}`, {
        reportError: false,
      }),
    markRead: (id: string) =>
      request<NotificationHistoryItem>(`/v1/notifications/${id}/read`, {
        method: 'PATCH',
        reportError: false,
      }),
    readAll: () =>
      request<NotificationReadAllResponse>('/v1/notifications/read-all', {
        method: 'POST',
        reportError: false,
      }),
  },
  messages: {
    markSeen: (id: string) =>
      request<Message>(`/v1/messages/${id}/seen`, {
        method: 'PATCH',
        reportError: false,
      }),
  },
  requirements: {
    list: (query: RequirementListQuery) => {
      const params = new URLSearchParams();

      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) {
          params.set(key, String(value));
        }
      }

      return request<RequirementListResponse>(`/v1/requirements?${params.toString()}`);
    },
    get: (id: string) => request<RequirementSummary>(`/v1/requirements/${id}`),
    create: (body: RequirementCreateRequest) =>
      request<{ id: string; status: 'draft' | 'open' }>('/v1/requirements', {
        method: 'POST',
        body,
      }),
    update: (id: string, body: RequirementUpdateRequest) =>
      request<RequirementSummary>(`/v1/requirements/${id}`, { method: 'PUT', body }),
    status: (id: string, body: RequirementStatusRequest) =>
      request<RequirementSummary>(`/v1/requirements/${id}/status`, {
        method: 'PATCH',
        body,
      }),
  },
  school: {
    pipeline: {
      list: (requirementId: string) =>
        request<PipelineCardListResponse>(`/v1/school/requirements/${requirementId}/pipeline`),
      get: (id: string) => request<SchoolCandidateDetail>(`/v1/school/pipeline/${id}`),
      select: (id: string) =>
        request<PipelineCard>(`/v1/school/pipeline/${id}/select`, {
          method: 'POST',
          reportError: false,
        }),
      reject: (id: string, body: SchoolPipelineRejectRequest) =>
        request<PipelineCard>(`/v1/school/pipeline/${id}/reject`, {
          method: 'POST',
          body,
          reportError: false,
        }),
      scheduleInterview: (id: string, body: SchoolPipelineScheduleInterviewRequest) =>
        request<PipelineCard>(`/v1/school/pipeline/${id}/schedule-interview`, {
          method: 'POST',
          body,
          reportError: false,
        }),
      completeInterview: (id: string, body: SchoolPipelineInterviewCompleteRequest) =>
        request<PipelineCard>(`/v1/school/pipeline/${id}/interview-complete`, {
          method: 'POST',
          body,
          reportError: false,
        }),
      reportNoShow: (id: string) =>
        request<SchoolPipelineNoShowResponse>(`/v1/school/pipeline/${id}/interview-no-show`, {
          method: 'POST',
          reportError: false,
        }),
      finalSelect: (id: string) =>
        request<PipelineCard>(`/v1/school/pipeline/${id}/final-select`, {
          method: 'POST',
          reportError: false,
        }),
      markJoined: (id: string, body: SchoolPipelineMarkJoinedRequest) =>
        request<SchoolPipelineMarkJoinedResponse>(`/v1/school/pipeline/${id}/mark-joined`, {
          method: 'POST',
          body,
          reportError: false,
        }),
    },
    requirements: {
      messages: {
        list: (requirementId: string) =>
          request<MessageListResponse>(`/v1/school/requirements/${requirementId}/messages`, {
            reportError: false,
          }),
        create: (requirementId: string, body: SchoolMessageCreateRequest) =>
          request<Message>(`/v1/school/requirements/${requirementId}/messages`, {
            method: 'POST',
            body,
            reportError: false,
          }),
      },
    },
  },
  master: {
    boards: () => request<MasterBoardsResponse>('/v1/master/boards'),
    schoolTypes: () => request<MasterSchoolTypesResponse>('/v1/master/school-types'),
    hiringTypes: () => request<MasterHiringTypesResponse>('/v1/master/hiring-types'),
    experienceLevels: () => request<MasterExperienceLevelsResponse>('/v1/master/experience-levels'),
    states: () => request<MasterStatesResponse>('/v1/master/states'),
    districts: (stateId?: string, options?: { launchedOnly?: boolean }) => {
      const params = new URLSearchParams();

      if (stateId !== undefined) {
        params.set('state_id', stateId);
      }

      if (options?.launchedOnly === true) {
        params.set('launched_only', 'true');
      }

      const query = params.toString();

      return request<MasterDistrictsResponse>(
        query === '' ? '/v1/master/districts' : `/v1/master/districts?${query}`,
      );
    },
    pincode: (pincode: string) =>
      request<MasterPincodeResponse>(`/v1/master/pincodes/${encodeURIComponent(pincode)}`),
    pincodesByDistrict: (districtId: string) =>
      request<MasterPincodesResponse>(
        `/v1/master/pincodes?district_id=${encodeURIComponent(districtId)}`,
      ),
    subjects: () => request<MasterSubjectsResponse>('/v1/master/subjects'),
    classes: () => request<MasterClassesResponse>('/v1/master/classes'),
    classSubjects: () => request<MasterClassSubjectsResponse>('/v1/master/class-subjects'),
    qualifications: () => request<MasterQualificationsResponse>('/v1/master/qualifications'),
  },
  teacher: {
    requests: {
      list: () => request<TeacherRequestListResponse>('/v1/teacher/requests'),
      get: (id: string) => request<TeacherRequest>(`/v1/teacher/requests/${id}`),
      respond: (id: string, body: RequestRespondRequest) =>
        request<TeacherRequest>(`/v1/teacher/requests/${id}/respond`, {
          method: 'POST',
          body,
        }),
      messages: (id: string) =>
        request<MessageListResponse>(`/v1/teacher/requests/${id}/messages`, {
          reportError: false,
        }),
    },
    updateBase: (body: TeacherBaseRequest) =>
      request<TeacherSummary>('/v1/me/teacher/base', { method: 'PUT', body }),
    updateDomain: (body: TeacherDomainRequest) =>
      request<TeacherSummary>('/v1/me/teacher/domain', { method: 'PUT', body }),
    updateLocations: (body: TeacherLocationsRequest) =>
      request<TeacherSummary>('/v1/me/teacher/locations', { method: 'PUT', body }),
    complete: () => request<TeacherCompleteResponse>('/v1/me/teacher/complete', { method: 'POST' }),
    documents: {
      list: () => request<TeacherDocumentListResponse>('/v1/me/teacher/documents'),
      uploadUrl: (body: TeacherDocumentUploadUrlRequest) =>
        request<TeacherDocumentUploadUrlResponse>('/v1/me/teacher/documents/upload-url', {
          method: 'POST',
          body,
        }),
      register: (body: TeacherDocumentRegisterRequest) =>
        request<TeacherDocument>('/v1/me/teacher/documents', { method: 'POST', body }),
      preview: (id: string) =>
        request<TeacherDocumentPreviewResponse>(`/v1/me/teacher/documents/${id}/preview-url`, {
          method: 'POST',
        }),
    },
    onboarding: {
      recordEvent: (body: OnboardingEventRequest) =>
        request<void>('/v1/me/onboarding/events', { method: 'POST', body }),
    },
    agreement: {
      current: () => request<TeacherAgreementCurrent>('/v1/me/teacher/agreement/current'),
      accept: (body: TeacherAgreementAcceptRequest) =>
        request<TeacherAgreementAcceptance>('/v1/me/teacher/agreement/accept', {
          method: 'POST',
          body,
        }),
    },
  },
  admin: {
    team: {
      list: (query: AdminTeamListQuery) =>
        request<AdminTeamListResponse>(`/v1/admin/team/members?${toQueryString(query)}`),
      get: (id: string) => request<AdminTeamMember>(`/v1/admin/team/members/${id}`),
      create: (body: AdminTeamMemberCreateRequest) =>
        request<AdminTeamMemberCreateResponse>('/v1/admin/team/members', {
          method: 'POST',
          body,
          reportError: false,
        }),
      update: (id: string, body: AdminTeamMemberUpdateRequest) =>
        request<AdminTeamMember>(`/v1/admin/team/members/${id}`, {
          method: 'PATCH',
          body,
          reportError: false,
        }),
      suspend: (id: string) =>
        request<AdminTeamMember>(`/v1/admin/team/members/${id}/suspend`, {
          method: 'POST',
          reportError: false,
        }),
      reactivate: (id: string) =>
        request<AdminTeamMember>(`/v1/admin/team/members/${id}/reactivate`, {
          method: 'POST',
          reportError: false,
        }),
      revoke: (id: string, body: AdminTeamRevokeRequest) =>
        request<AdminTeamMember>(`/v1/admin/team/members/${id}/revoke`, {
          method: 'POST',
          body,
          reportError: false,
        }),
      resetPassword: (id: string, body: AdminTeamResetPasswordRequest) =>
        request<AdminTeamResetPasswordResponse>(`/v1/admin/team/members/${id}/reset-password`, {
          method: 'POST',
          body,
          reportError: false,
        }),
      resendInvite: (id: string) =>
        request<AdminTeamResendInviteResponse>(`/v1/admin/team/members/${id}/resend-invite`, {
          method: 'POST',
          reportError: false,
        }),
      cancelInvite: (id: string) =>
        request<void>(`/v1/admin/team/members/${id}/invite`, {
          method: 'DELETE',
          reportError: false,
        }),
    },
    roles: {
      list: () => request<AdminRoleListResponse>('/v1/admin/roles'),
      create: (body: AdminRoleCreateRequest) =>
        request<AdminRole>('/v1/admin/roles', { method: 'POST', body, reportError: false }),
      update: (id: string, body: AdminRoleUpdateRequest) =>
        request<AdminRole>(`/v1/admin/roles/${id}`, {
          method: 'PATCH',
          body,
          reportError: false,
        }),
      archive: (id: string) =>
        request<AdminRole>(`/v1/admin/roles/${id}/archive`, {
          method: 'POST',
          reportError: false,
        }),
      restore: (id: string) =>
        request<AdminRole>(`/v1/admin/roles/${id}/restore`, {
          method: 'POST',
          reportError: false,
        }),
    },
    auditLogs: {
      list: (query: AdminAuditLogListQuery) =>
        request<AdminAuditLogListResponse>(`/v1/admin/audit-logs?${toQueryString(query)}`),
      get: (id: string) => request<AdminAuditLogDetail>(`/v1/admin/audit-logs/${id}`),
    },
    messages: {
      listThreads: (query: AdminMessageInboxQuery) =>
        request<AdminMessageInboxResponse>(`/v1/admin/messages/threads?${toQueryString(query)}`, {
          reportError: false,
        }),
      markThreadSeen: (body: AdminMessageThreadSeenRequest) =>
        request<AdminMessageThreadSeenResponse>('/v1/admin/messages/threads/seen', {
          method: 'POST',
          body,
          reportError: false,
        }),
      list: (query: AdminMessageListQuery) =>
        request<MessageListResponse>(`/v1/admin/messages?${toQueryString(query)}`, {
          reportError: false,
        }),
      create: (body: AdminMessageCreateRequest) =>
        request<Message>('/v1/admin/messages', { method: 'POST', body, reportError: false }),
    },
    requests: {
      list: (query: RequestListQuery) =>
        request<AdminRequestCardListResponse>(`/v1/admin/requests?${toQueryString(query)}`),
      create: (body: RequestCreateRequest) =>
        request<RequestCreateResponse>('/v1/admin/requests', { method: 'POST', body }),
      source: (body: RequestSourceRequest) =>
        request<RequestSourceResponse>('/v1/admin/requests/source', { method: 'POST', body }),
      sendSourced: (id: string) =>
        request<RequestCreateResponse>(`/v1/admin/requests/${id}/send`, {
          method: 'POST',
        }),
    },
    master: {
      list: () => request<AdminMasterListResponse>('/v1/admin/master'),
      listPage: (type: AdminMasterType, query: AdminMasterListQuery) =>
        request<AdminMasterPageResponse>(`/v1/admin/master/${type}?${toQueryString(query)}`),
      listClassSubjects: (query: AdminMasterClassSubjectQuery) =>
        request<AdminMasterClassSubjectPageResponse>(
          `/v1/admin/master/class-subjects?${toQueryString(query)}`,
        ),
      listClassSubjectsGrouped: (query: AdminMasterClassSubjectQuery) =>
        request<AdminMasterClassSubjectGroupPageResponse>(
          `/v1/admin/master/class-subjects/grouped?${toQueryString(query)}`,
        ),
      create: (type: AdminMasterType, body: AdminMasterWriteRequest) =>
        request<AdminMasterItem>(`/v1/admin/master/${type}`, { method: 'POST', body }),
      update: (type: AdminMasterType, id: string, body: AdminMasterWriteRequest) =>
        request<AdminMasterItem>(`/v1/admin/master/${type}/${id}`, { method: 'PUT', body }),
      addClassSubject: (body: AdminMasterClassSubjectCreateRequest) =>
        request<AdminMasterClassSubject>('/v1/admin/master/class-subjects', {
          method: 'POST',
          body,
        }),
      removeClassSubject: (classId: string, subjectId: string) =>
        request<void>(`/v1/admin/master/class-subjects/${classId}/${subjectId}`, {
          method: 'DELETE',
        }),
    },
    schools: {
      list: (query: AdminSchoolListQuery) => {
        const params = new URLSearchParams();

        for (const [key, value] of Object.entries(query)) {
          if (value !== undefined) {
            params.set(key, String(value));
          }
        }

        return request<AdminSchoolListResponse>(`/v1/admin/schools?${params.toString()}`);
      },
      get: (id: string) => request<AdminSchoolDetail>(`/v1/admin/schools/${id}`),
      verify: (id: string, body: AdminSchoolVerifyRequest) =>
        request<SchoolSummary>(`/v1/admin/schools/${id}/verify`, { method: 'POST', body }),
      block: (id: string, body: AdminSchoolBlockRequest) =>
        request<SchoolSummary>(`/v1/admin/schools/${id}/block`, { method: 'POST', body }),
      unblock: (id: string) =>
        request<SchoolSummary>(`/v1/admin/schools/${id}/unblock`, { method: 'POST' }),
      previewDocument: (documentId: string) =>
        request<SchoolDocumentPreviewResponse>(`/v1/school-documents/${documentId}/preview-url`),
    },
    teachers: {
      list: (query: AdminTeacherListQuery) => {
        const params = new URLSearchParams();

        for (const [key, value] of Object.entries(query)) {
          if (value !== undefined) {
            params.set(key, String(value));
          }
        }

        return request<AdminTeacherListResponse>(`/v1/admin/teachers?${params.toString()}`);
      },
      get: (id: string) => request<AdminTeacherDetail>(`/v1/admin/teachers/${id}`),
      bulk: (body: AdminTeacherBulkRequest) =>
        request<AdminTeacherBulkResponse>('/v1/admin/teachers/bulk', {
          method: 'POST',
          body,
        }),
      previewDocument: (id: string, documentId: string) =>
        request<AdminTeacherDocumentPreviewResponse>(
          `/v1/admin/teachers/${id}/documents/${documentId}/preview-url`,
          { method: 'POST' },
        ),
      approve: (id: string) =>
        request<TeacherSummary>(`/v1/admin/teachers/${id}/approve`, { method: 'POST' }),
      reject: (id: string, body: AdminTeacherRejectRequest) =>
        request<TeacherSummary>(`/v1/admin/teachers/${id}/reject`, {
          method: 'POST',
          body,
        }),
      strike: (id: string, body: AdminTeacherStrikeRequest) =>
        request<AdminTeacherStrikeResponse>(`/v1/admin/teachers/${id}/strike`, {
          method: 'POST',
          body,
        }),
      correct: (id: string, body: AdminTeacherCorrectionRequest) =>
        request<TeacherSummary>(`/v1/admin/teachers/${id}`, {
          method: 'PATCH',
          body,
        }),
    },
    onboarding: {
      funnel: (query: OnboardingFunnelQuery) => {
        const params = new URLSearchParams();

        for (const [key, value] of Object.entries(query)) {
          if (value === undefined) continue;

          if (Array.isArray(value)) {
            for (const item of value) {
              params.append(key, String(item));
            }
          } else {
            params.set(key, String(value));
          }
        }

        return request<OnboardingFunnelResponse>(
          `/v1/admin/onboarding/funnel?${params.toString()}`,
        );
      },
    },
    notifications: {
      getSettings: () => request<NotificationSettingsResponse>('/v1/admin/notification-settings'),
      updateSettings: (role: NotificationRole, body: NotificationSettingsUpdateRequest) =>
        request<NotificationRoleSetting>(`/v1/admin/notification-settings/${role}`, {
          method: 'PUT',
          body,
          reportError: false,
        }),
      getEmailDeliverySettings: () =>
        request<EmailDeliverySettings>('/v1/admin/email-delivery-settings'),
      updateEmailDeliverySettings: (body: EmailDeliverySettingsUpdate) =>
        request<EmailDeliverySettings>('/v1/admin/email-delivery-settings', {
          method: 'PUT',
          body,
          reportError: false,
        }),
      listTemplates: (query: AdminNotificationTemplateListQuery) =>
        request<AdminNotificationTemplateListResponse>(
          `/v1/admin/notification-templates?${toQueryString(query)}`,
        ),
      createTemplate: (body: AdminNotificationTemplateCreateRequest) =>
        request<AdminNotificationTemplate>('/v1/admin/notification-templates', {
          method: 'POST',
          body,
          reportError: false,
        }),
      updateTemplate: (id: string, body: AdminNotificationTemplateUpdateRequest) =>
        request<AdminNotificationTemplate>(`/v1/admin/notification-templates/${id}`, {
          method: 'PUT',
          body,
          reportError: false,
        }),
      list: (query: AdminNotificationListQuery) =>
        request<AdminNotificationListResponse>(`/v1/admin/notifications?${toQueryString(query)}`),
      retry: (id: string) =>
        request<AdminNotification>(`/v1/admin/notifications/${id}/retry`, {
          method: 'POST',
          reportError: false,
        }),
    },
    whatsapp: {
      accounts: {
        list: () => request<WhatsappAccountListResponse>('/v1/admin/whatsapp/accounts'),
        create: (body: WhatsappAccountCreate) =>
          request<WhatsappAccount>('/v1/admin/whatsapp/accounts', { method: 'POST', body }),
        update: (id: string, body: WhatsappAccountUpdate) =>
          request<WhatsappAccount>(`/v1/admin/whatsapp/accounts/${id}`, {
            method: 'PATCH',
            body,
          }),
      },
      audiences: {
        list: () => request<WhatsappAudienceListResponse>('/v1/admin/whatsapp/audiences'),
        create: (body: WhatsappAudienceCreate) =>
          request<WhatsappAudience>('/v1/admin/whatsapp/audiences', { method: 'POST', body }),
        update: (id: string, body: WhatsappAudienceUpdate) =>
          request<WhatsappAudience>(`/v1/admin/whatsapp/audiences/${id}`, {
            method: 'PUT',
            body,
          }),
      },
      summary: () => request<WhatsappSummary>('/v1/admin/whatsapp/summary'),
      numberHealth: () => request<WhatsappNumberHealth>('/v1/admin/whatsapp/number-health'),
      syncNumberHealth: () =>
        request<WhatsappNumberHealth>('/v1/admin/whatsapp/number-health/sync', {
          method: 'POST',
        }),
      conversations: {
        list: (query: WhatsappConversationListQuery) =>
          request<WhatsappConversationListResponse>(
            `/v1/admin/whatsapp/conversations?${toQueryString(query)}`,
          ),
        get: (id: string, before?: string) => {
          const query = toQueryString({ before });

          return request<WhatsappConversationThreadResponse>(
            `/v1/admin/whatsapp/conversations/${id}${query === '' ? '' : `?${query}`}`,
          );
        },
        markRead: (id: string) =>
          request<void>(`/v1/admin/whatsapp/conversations/${id}/read`, {
            method: 'POST',
          }),
        send: (id: string, body: WhatsappConversationMessageSend) =>
          request<WhatsappConversationMessageSendResponse>(
            `/v1/admin/whatsapp/conversations/${id}/messages`,
            { method: 'POST', body, reportError: false },
          ),
        addNote: (id: string, body: WhatsappConversationNoteCreate) =>
          request<WhatsappConversationNoteCreateResponse>(
            `/v1/admin/whatsapp/conversations/${id}/notes`,
            { method: 'POST', body, reportError: false },
          ),
        deleteNote: (id: string, noteId: string) =>
          request<void>(`/v1/admin/whatsapp/conversations/${id}/notes/${noteId}`, {
            method: 'DELETE',
            reportError: false,
          }),
        retryMedia: (id: string, messageId: string) =>
          request<WhatsappMediaRetryResponse>(
            `/v1/admin/whatsapp/conversations/${id}/media/${messageId}/retry`,
            { method: 'POST', reportError: false },
          ),
        setState: (id: string, body: WhatsappConversationStateUpdate) =>
          request<WhatsappConversation>(`/v1/admin/whatsapp/conversations/${id}/state`, {
            method: 'POST',
            body,
          }),
      },
      campaigns: {
        list: (query: WhatsappCampaignListQuery) =>
          request<WhatsappCampaignListResponse>(
            `/v1/admin/whatsapp/campaigns?${toQueryString(query)}`,
          ),
        get: (id: string) => request<WhatsappCampaignDetail>(`/v1/admin/whatsapp/campaigns/${id}`),
        create: (body: WhatsappCampaignCreate) =>
          request<WhatsappCampaignDetail>('/v1/admin/whatsapp/campaigns', {
            method: 'POST',
            body,
            reportError: false,
          }),
        preview: (body: WhatsappCampaignPreview) =>
          request<WhatsappCampaignPreviewResponse>('/v1/admin/whatsapp/campaigns/preview', {
            method: 'POST',
            body,
            reportError: false,
          }),
        action: (id: string, body: WhatsappCampaignAction) =>
          request<WhatsappCampaignDetail>(`/v1/admin/whatsapp/campaigns/${id}/action`, {
            method: 'POST',
            body,
            reportError: false,
          }),
        recipients: (id: string, query: WhatsappRecipientListQuery) =>
          request<WhatsappRecipientListResponse>(
            `/v1/admin/whatsapp/campaigns/${id}/recipients?${toQueryString(query)}`,
          ),
        recipientsCsv: (id: string) =>
          sendBlob(`/v1/admin/whatsapp/campaigns/${id}/recipients?format=csv`),
      },
      tags: {
        list: () => request<WhatsappContactTagListResponse>('/v1/admin/whatsapp/tags'),
        create: (body: WhatsappTagCreate) =>
          request<WhatsappContactTagUsage>('/v1/admin/whatsapp/tags', {
            method: 'POST',
            body,
          }),
        action: (body: WhatsappTagAction) =>
          request<WhatsappTagActionResponse>('/v1/admin/whatsapp/tags/action', {
            method: 'POST',
            body,
          }),
      },
      contacts: {
        list: (query: WhatsappContactListQuery) => {
          const params = new URLSearchParams();

          for (const [key, value] of Object.entries(query)) {
            if (value === undefined) {
              continue;
            }

            if (key === 'tag' && Array.isArray(value)) {
              for (const tag of value) {
                params.append('tag', tag);
              }
              continue;
            }

            params.set(key, String(value));
          }

          return request<WhatsappContactListResponse>(
            `/v1/admin/whatsapp/contacts?${params.toString()}`,
          );
        },
        create: (body: WhatsappContactCreate) =>
          request<WhatsappContact>('/v1/admin/whatsapp/contacts', { method: 'POST', body }),
        get: (id: string) => request<WhatsappContactDetail>(`/v1/admin/whatsapp/contacts/${id}`),
        update: (id: string, body: WhatsappContactUpdate) =>
          request<WhatsappContact>(`/v1/admin/whatsapp/contacts/${id}`, { method: 'PUT', body }),
        archive: (body: WhatsappContactArchive) =>
          request<WhatsappContactArchiveResponse>('/v1/admin/whatsapp/contacts/archive', {
            method: 'POST',
            body,
          }),
        restore: (body: WhatsappContactRestore) =>
          request<WhatsappContactRestoreResponse>('/v1/admin/whatsapp/contacts/restore', {
            method: 'POST',
            body,
          }),
        bulkTags: (body: WhatsappContactBulkTags) =>
          request<WhatsappContactBulkTagsResponse>('/v1/admin/whatsapp/contacts/tags', {
            method: 'POST',
            body,
          }),
      },
      imports: {
        preview: (file: File, mapping: WhatsappImportMapping) => {
          const formData = new FormData();
          formData.set('file', file);
          formData.set('mapping', JSON.stringify(mapping));

          return request<WhatsappImportPreviewResponse>(
            '/v1/admin/whatsapp/contacts/import/preview',
            { method: 'POST', formData, reportError: false },
          );
        },
        commit: (file: File, mapping: WhatsappImportMapping, optIn: boolean, tags: string[]) => {
          const formData = new FormData();
          formData.set('file', file);
          formData.set('mapping', JSON.stringify(mapping));
          formData.set('opt_in', String(optIn));
          formData.set('tags', JSON.stringify(tags));

          return request<WhatsappImportCommitResponse>('/v1/admin/whatsapp/contacts/import', {
            method: 'POST',
            formData,
            reportError: false,
          });
        },
        list: (query: WhatsappImportListQuery) =>
          request<WhatsappImportListResponse>(`/v1/admin/whatsapp/imports?${toQueryString(query)}`),
      },
      templates: {
        list: (query: WhatsappTemplateListQuery) =>
          request<WhatsappTemplateListResponse>(
            `/v1/admin/whatsapp/templates?${toQueryString(query)}`,
          ),
        get: (id: string) => request<WhatsappTemplate>(`/v1/admin/whatsapp/templates/${id}`),
        create: (body: WhatsappTemplateCreate) =>
          request<WhatsappTemplate>('/v1/admin/whatsapp/templates', {
            method: 'POST',
            body,
          }),
        update: (id: string, body: WhatsappTemplateUpdate) =>
          request<WhatsappTemplate>(`/v1/admin/whatsapp/templates/${id}`, {
            method: 'PUT',
            body,
          }),
        submit: (id: string) =>
          request<WhatsappTemplate>(`/v1/admin/whatsapp/templates/${id}/submit`, {
            method: 'POST',
            reportError: false,
          }),
        sync: (id: string) =>
          request<WhatsappTemplate>(`/v1/admin/whatsapp/templates/${id}/sync`, {
            method: 'POST',
            reportError: false,
          }),
        disable: (id: string) =>
          request<WhatsappTemplate>(`/v1/admin/whatsapp/templates/${id}/disable`, {
            method: 'POST',
            reportError: false,
          }),
        assignAudience: (id: string, body: WhatsappAudienceAssign) =>
          request<WhatsappTemplate>(`/v1/admin/whatsapp/templates/${id}/audience`, {
            method: 'POST',
            body,
          }),
      },
      settings: {
        get: () => request<WhatsappSettings>('/v1/admin/whatsapp/settings'),
        update: (body: WhatsappSettingsUpdate) =>
          request<WhatsappSettings>('/v1/admin/whatsapp/settings', {
            method: 'PUT',
            body,
          }),
      },
    },
  },
  auth: {
    register: (body: RegisterRequest) =>
      request<RegisterResponse>('/v1/auth/register', { method: 'POST', body, auth: false }),
    login: (body: LoginRequest) =>
      request<LoginResponse>('/v1/auth/login', { method: 'POST', body, auth: false }),
    session: () => request<SessionUser>('/v1/auth/session'),
    logout: () => request<void>('/v1/auth/logout', { method: 'POST', auth: false }),
    resendVerification: (body: ResendVerificationRequest) =>
      request<ResendVerificationResponse>('/v1/auth/resend-verification', {
        method: 'POST',
        body,
        auth: false,
      }),
    verifyEmail: (body: EmailTokenRequest) =>
      request<VerifyEmailResponse>('/v1/auth/verify-email', {
        method: 'POST',
        body,
        auth: false,
      }),
    forgotPassword: (body: ForgotPasswordRequest) =>
      request<ForgotPasswordResponse>('/v1/auth/forgot-password', {
        method: 'POST',
        body,
        auth: false,
      }),
    resetPassword: (body: ResetPasswordRequest) =>
      request<PasswordChangedResponse>('/v1/auth/reset-password', {
        method: 'POST',
        body,
        auth: false,
      }),
    changePassword: (body: ChangePasswordRequest) =>
      request<PasswordChangedResponse>('/v1/auth/change-password', {
        method: 'POST',
        body,
      }),
    acceptInvite: (body: AcceptInviteRequest) =>
      request<AcceptInviteResponse>('/v1/auth/invite/accept', {
        method: 'POST',
        body,
        auth: false,
      }),
    changeMobile: (body: ChangeMobileRequest) =>
      request<ChangeMobileResponse>('/v1/auth/change-mobile', { method: 'POST', body }),
    resendOtp: (body: ResendOtpRequest) =>
      request<ResendOtpResponse>('/v1/auth/resend-otp', { method: 'POST', body }),
    verifyMobile: (body: VerifyMobileRequest) =>
      request<VerifyMobileResponse>('/v1/auth/verify-mobile', { method: 'POST', body }),
  },
};
