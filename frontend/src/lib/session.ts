import type { StoredRoomSession } from "@/lib/types";

const nicknameKey = "share-text:nickname";

function buildKey(roomCode: string) {
  return `share-text:room:${roomCode.toUpperCase()}`;
}

export function getStoredNickname() {
  if (typeof window === "undefined") {
    return "";
  }

  return window.localStorage.getItem(nicknameKey)?.trim() ?? "";
}

export function saveStoredNickname(nickname: string) {
  if (typeof window === "undefined") {
    return;
  }

  const normalizedNickname = nickname.trim();
  if (!normalizedNickname) {
    window.localStorage.removeItem(nicknameKey);
    return;
  }

  window.localStorage.setItem(nicknameKey, normalizedNickname);
}

export function getStoredRoomSession(roomCode: string) {
  if (typeof window === "undefined") {
    return null;
  }

  const rawValue = window.localStorage.getItem(buildKey(roomCode));
  if (!rawValue) {
    return null;
  }

  try {
    return JSON.parse(rawValue) as StoredRoomSession;
  } catch {
    window.localStorage.removeItem(buildKey(roomCode));
    return null;
  }
}

export function saveStoredRoomSession(session: StoredRoomSession) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(buildKey(session.roomCode), JSON.stringify(session));
}

export function clearStoredRoomSession(roomCode: string) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.removeItem(buildKey(roomCode));
}
