import type {
  DiscoveryMessageResponse,
  DiscoverySession,
  DiscoveryStart,
} from "@/types/discovery";
import type { Comparison, GuidanceState, MentorMode, Pathway, Possibilities } from "@/types/guidance";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export class DiscoveryApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "DiscoveryApiError";
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body && typeof body === "object" && "detail" in body
      ? body.detail
      : null;
    throw new DiscoveryApiError(
      typeof detail === "string" ? detail : "The discovery service could not complete that request.",
      response.status,
    );
  }
  return body as T;
}

export async function startDiscovery(): Promise<DiscoveryStart> {
  return requestJson<DiscoveryStart>(`${API_URL}/api/v1/discovery/start`, {
    method: "POST",
  });
}

export async function getDiscoverySession(
  sessionId: string,
  sessionToken: string,
): Promise<DiscoverySession> {
  return requestJson<DiscoverySession>(
    `${API_URL}/api/v1/discovery/session/${encodeURIComponent(sessionId)}`,
    {
      headers: { "X-Session-Token": sessionToken },
      cache: "no-store",
    },
  );
}

export async function sendDiscoveryMessage(
  sessionId: string,
  sessionToken: string,
  questionId: string,
  message: string,
): Promise<DiscoveryMessageResponse> {
  return requestJson<DiscoveryMessageResponse>(`${API_URL}/api/v1/discovery/message`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Session-Token": sessionToken,
    },
    body: JSON.stringify({ session_id: sessionId, question_id: questionId, message }),
  });
}

function sessionHeaders(sessionToken: string): HeadersInit {
  return {
    "Content-Type": "application/json",
    "X-Session-Token": sessionToken,
  };
}

export async function fetchMentorMode(): Promise<MentorMode> {
  return requestJson<MentorMode>(`${API_URL}/api/v1/health`);
}

export async function fetchGuidance(sessionId: string, sessionToken: string): Promise<GuidanceState> {
  return requestJson<GuidanceState>(`${API_URL}/api/v1/discovery/guidance/${encodeURIComponent(sessionId)}`, {
    headers: { "X-Session-Token": sessionToken },
    cache: "no-store",
  });
}

export async function createPossibilities(sessionId: string, sessionToken: string): Promise<Possibilities> {
  return requestJson<Possibilities>(`${API_URL}/api/v1/discovery/possibilities`, {
    method: "POST",
    headers: sessionHeaders(sessionToken),
    body: JSON.stringify({ session_id: sessionId }),
  });
}

export async function comparePossibilities(
  sessionId: string,
  sessionToken: string,
  possibilityIds: string[],
): Promise<Comparison> {
  return requestJson<Comparison>(`${API_URL}/api/v1/discovery/compare`, {
    method: "POST",
    headers: sessionHeaders(sessionToken),
    body: JSON.stringify({ session_id: sessionId, possibility_ids: possibilityIds }),
  });
}

export async function createPathway(
  sessionId: string,
  sessionToken: string,
  possibilityId: string,
): Promise<Pathway> {
  return requestJson<Pathway>(`${API_URL}/api/v1/discovery/pathway`, {
    method: "POST",
    headers: sessionHeaders(sessionToken),
    body: JSON.stringify({ session_id: sessionId, possibility_id: possibilityId }),
  });
}

export async function saveProfileNote(sessionId: string, sessionToken: string, note: string): Promise<{ note: string }> {
  return requestJson<{ note: string }>(`${API_URL}/api/v1/discovery/profile-note`, {
    method: "POST",
    headers: sessionHeaders(sessionToken),
    body: JSON.stringify({ session_id: sessionId, note }),
  });
}
