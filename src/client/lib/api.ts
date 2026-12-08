import type { BoardItem, CutLine, Polygon, RoundKind, ThemeId } from '../../shared/types';
import type {
  ArchiveResponse,
  BootstrapResponse,
  CompleteDailyResponse,
  SubmitRoundResponse,
} from '../../server/routes/game';

/**
 * Typed client for the Devvit server API.
 *
 * The DTO imports are `import type` only: they are erased at build time, so
 * no server code ever reaches the client bundle, while the response shapes
 * stay single-sourced in the server routes.
 */

export type SyncGuestRunResponse = CompleteDailyResponse & { syncedRounds: number };

export type ShareCommentResponse = {
  shared: boolean;
  alreadyShared?: boolean;
  commentId?: string | null;
};

export type SubscribeResponse = {
  subscribed: boolean;
  subredditName: string;
};

export type ApiErrorBody = {
  error?: string;
  code?: string;
};

export type UgcCreateInput = {
  title: string;
  themeId: ThemeId;
  mode: RoundKind;
  shapes: Polygon[];
  items: BoardItem[];
  creatorCuts: CutLine[];
};

export type UgcCreateResponse = { postId: string; postUrl: string };

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    headers: {
      ...(init?.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let body: ApiErrorBody = {};
    try {
      body = await response.json();
    } catch {
      // Non-JSON error body: keep the status text.
    }
    throw new ApiError(
      body.error ?? `Request failed (${response.status})`,
      response.status,
      body.code
    );
  }

  const data: T = await response.json();
  return data;
}

export const api = {
  bootstrap: (): Promise<BootstrapResponse> => request('/api/bootstrap'),

  submitRound: (input: {
    roundIndex: number;
    cuts: CutLine[];
    isPractice?: boolean;
  }): Promise<SubmitRoundResponse> =>
    request('/api/submit-round', { method: 'POST', body: JSON.stringify(input) }),

  completeDaily: (): Promise<CompleteDailyResponse> =>
    request('/api/complete-daily', { method: 'POST', body: '{}' }),

  syncGuestRun: (input: {
    postId?: string;
    rounds: { roundIndex: number; cuts: CutLine[] }[];
  }): Promise<SyncGuestRunResponse> =>
    request('/api/sync-guest-run', { method: 'POST', body: JSON.stringify(input) }),

  shareComment: (): Promise<ShareCommentResponse> =>
    request('/api/share-comment', { method: 'POST', body: '{}' }),

  subscribe: (): Promise<SubscribeResponse> =>
    request('/api/subscribe', { method: 'POST', body: '{}' }),

  archive: (): Promise<ArchiveResponse> => request('/api/archive'),

  ugcCreate: (input: UgcCreateInput): Promise<UgcCreateResponse> =>
    request('/api/ugc/create', { method: 'POST', body: JSON.stringify(input) }),
};
