import type {
  AdminJoinRoomPayload,
  AdminPayload,
  CreateRoomPayload,
  JoinRoomPayload,
  JoinRoomResponse,
  OneTimePinResponse,
  OwnerRoomSettings,
  RoomDetail,
  RoomSummary,
} from "@/lib/types";

function getApiBaseUrl() {
  const configuredBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "");
  if (configuredBaseUrl) {
    return configuredBaseUrl;
  }

  if (typeof window !== "undefined") {
    const protocol = window.location.protocol === "https:" ? "https:" : "http:";
    return `${protocol}//${window.location.hostname}:8000`;
  }

  return "http://localhost:8000";
}

async function readError(response: Response) {
  try {
    const data = (await response.json()) as { detail?: string };
    return data.detail ?? "Something went wrong.";
  } catch {
    return "Something went wrong.";
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function fetchActiveRooms() {
  return apiFetch<RoomSummary[]>("/api/rooms?scope=active");
}

export async function fetchBackendHealth() {
  return apiFetch<{ status: string }>("/api/health");
}

export async function fetchRoomDetail(roomCode: string) {
  return apiFetch<RoomDetail>(`/api/rooms/${roomCode}`);
}

export async function createRoom(payload: CreateRoomPayload) {
  return apiFetch<{ room: RoomSummary; ownerKey: string }>("/api/rooms", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function joinRoom(roomCode: string, payload: JoinRoomPayload) {
  return apiFetch<JoinRoomResponse>(`/api/rooms/${roomCode}/join`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchOwnerRoomSettings(roomCode: string, ownerKey: string) {
  return apiFetch<OwnerRoomSettings>(`/api/rooms/${roomCode}/owner`, {
    method: "POST",
    body: JSON.stringify({ ownerKey }),
  });
}

export async function updateRoomVisibility(roomCode: string, ownerKey: string, isPublic: boolean) {
  return apiFetch<RoomDetail>(`/api/rooms/${roomCode}/visibility`, {
    method: "PATCH",
    body: JSON.stringify({ ownerKey, isPublic }),
  });
}

export async function generateOneTimePin(roomCode: string, ownerKey: string) {
  return apiFetch<OneTimePinResponse>(`/api/rooms/${roomCode}/one-time-pin`, {
    method: "POST",
    body: JSON.stringify({ ownerKey }),
  });
}

export async function fetchAdminRooms(payload: AdminPayload) {
  return apiFetch<RoomSummary[]>("/api/admin/rooms", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function adminJoinRoom(roomCode: string, payload: AdminJoinRoomPayload) {
  return apiFetch<JoinRoomResponse>(`/api/admin/rooms/${roomCode}/join`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function adminDeleteRoom(roomCode: string, payload: AdminPayload) {
  await apiFetch<void>(`/api/admin/rooms/${roomCode}/delete`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
