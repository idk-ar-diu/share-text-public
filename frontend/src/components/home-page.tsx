"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  SectionCard,
  StatCard,
  useToast,
} from "@/lib/idk-ui";

import { BackendStatus } from "@/components/backend-status";
import { adminDeleteRoom, adminJoinRoom, createRoom, fetchActiveRooms, fetchAdminRooms, joinRoom } from "@/lib/api";
import { getStoredNickname, saveStoredNickname, saveStoredRoomSession } from "@/lib/session";
import type { RoomSummary } from "@/lib/types";

type Mode = "create" | "join";
const PASSCODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generatePasscode() {
  const randomValues = new Uint32Array(8);
  window.crypto.getRandomValues(randomValues);
  return Array.from(randomValues, (value) => PASSCODE_ALPHABET[value % PASSCODE_ALPHABET.length]).join(
    "",
  );
}

function normalizePasscodeInput(value: string) {
  return value.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 8);
}

function buildJoinSecretPayload(secret: string) {
  const normalizedSecret = normalizePasscodeInput(secret);
  if (/^\d{6}$/.test(normalizedSecret)) {
    return { oneTimePin: normalizedSecret };
  }
  return { passcode: normalizedSecret };
}

function formatLastActive(value: string) {
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const deltaMinutes = Math.round((new Date(value).getTime() - Date.now()) / 60000);

  if (Math.abs(deltaMinutes) < 60) {
    return formatter.format(deltaMinutes, "minute");
  }

  const deltaHours = Math.round(deltaMinutes / 60);
  if (Math.abs(deltaHours) < 24) {
    return formatter.format(deltaHours, "hour");
  }

  return formatter.format(Math.round(deltaHours / 24), "day");
}

export function HomePage() {
  const router = useRouter();
  const { show } = useToast();
  const [mode, setMode] = useState<Mode>("create");
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [adminRooms, setAdminRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingAdminRooms, setLoadingAdminRooms] = useState(false);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [nickname, setNickname] = useState("");
  const [nicknameDraft, setNicknameDraft] = useState("");
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [isEditingNickname, setIsEditingNickname] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [createForm, setCreateForm] = useState({
    name: "",
    passcode: "",
    hostCode: "",
    isPublic: true,
  });
  const [joinForm, setJoinForm] = useState({
    roomCode: "",
    joinSecret: "",
  });
  const [adminForm, setAdminForm] = useState({
    adminKey: "",
    nickname: "Admin",
  });

  useEffect(() => {
    const storedNickname = getStoredNickname();
    setNickname(storedNickname);
    setNicknameDraft(storedNickname);
    setIsEditingNickname(!storedNickname);

    let cancelled = false;

    async function loadRooms() {
      try {
        const nextRooms = await fetchActiveRooms();
        if (!cancelled) {
          setRooms(nextRooms);
          setRoomsError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setRoomsError(error instanceof Error ? error.message : "Unable to load rooms.");
        }
      } finally {
        if (!cancelled) {
          setLoadingRooms(false);
        }
      }
    }

    void loadRooms();
    setCreateForm((current) => ({
      ...current,
      passcode: current.passcode || generatePasscode(),
    }));
    const timer = window.setInterval(() => {
      void loadRooms();
    }, 12000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  function normalizeNickname(value: string) {
    return value.trim();
  }

  function handleSaveNickname(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedNickname = normalizeNickname(nicknameDraft);

    if (!normalizedNickname) {
      setNicknameError("Please enter the name you want to use.");
      return;
    }

    saveStoredNickname(normalizedNickname);
    setNickname(normalizedNickname);
    setNicknameDraft(normalizedNickname);
    setNicknameError(null);
    setIsEditingNickname(false);
    show({
      tone: "success",
      title: "Name saved",
      description: `You will join rooms as ${normalizedNickname}.`,
    });
  }

  async function handleCreateRoom(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);

    if (!nickname) {
      setIsEditingNickname(true);
      setNicknameError("Set your name first, then create a room.");
      return;
    }

    try {
      const createdRoom = await createRoom({
        name: createForm.name,
        passcode: createForm.passcode,
        hostCode: createForm.hostCode,
        isPublic: createForm.isPublic,
      });
      const joinedRoom = await joinRoom(createdRoom.room.roomCode, {
        passcode: createForm.passcode,
        nickname,
      });

      saveStoredRoomSession({
        ...joinedRoom,
        nickname,
        ownerKey: createdRoom.ownerKey,
      });

      show({
        tone: "success",
        title: "Room ready",
        description: `Entering ${createdRoom.room.name}.`,
      });

      startTransition(() => {
        router.push(`/rooms/?roomCode=${encodeURIComponent(createdRoom.room.roomCode)}`);
      });
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Unable to create room.");
    }
  }

  async function handleQuickJoin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setJoinError(null);

    if (!nickname) {
      setIsEditingNickname(true);
      setNicknameError("Set your name first, then join a room.");
      return;
    }

    try {
      const joinedRoom = await joinRoom(joinForm.roomCode.trim().toUpperCase(), {
        ...buildJoinSecretPayload(joinForm.joinSecret),
        nickname,
      });

      saveStoredRoomSession({
        ...joinedRoom,
        nickname,
      });

      show({
        tone: "success",
        title: "Joined room",
        description: `You are entering ${joinedRoom.roomName}.`,
      });

      startTransition(() => {
        router.push(`/rooms/?roomCode=${encodeURIComponent(joinedRoom.roomCode)}`);
      });
    } catch (error) {
      setJoinError(error instanceof Error ? error.message : "Unable to join room.");
    }
  }

  async function refreshRooms() {
    setLoadingRooms(true);
    try {
      const nextRooms = await fetchActiveRooms();
      setRooms(nextRooms);
      setRoomsError(null);
    } catch (error) {
      setRoomsError(error instanceof Error ? error.message : "Unable to refresh rooms.");
    } finally {
      setLoadingRooms(false);
    }
  }

  async function refreshAdminRooms(adminKey = adminForm.adminKey) {
    const normalizedAdminKey = adminKey.trim();
    if (!normalizedAdminKey) {
      setAdminError("Enter the admin key first.");
      return;
    }

    setLoadingAdminRooms(true);
    try {
      const nextRooms = await fetchAdminRooms({ adminKey: normalizedAdminKey });
      setAdminRooms(nextRooms);
      setAdminError(null);
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : "Unable to load admin rooms.");
    } finally {
      setLoadingAdminRooms(false);
    }
  }

  async function handleAdminLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await refreshAdminRooms();
  }

  async function handleAdminEnterRoom(roomCode: string) {
    const normalizedAdminKey = adminForm.adminKey.trim();
    const adminNickname = normalizeNickname(adminForm.nickname) || "Admin";

    if (!normalizedAdminKey) {
      setAdminError("Enter the admin key first.");
      return;
    }

    try {
      const joinedRoom = await adminJoinRoom(roomCode, {
        adminKey: normalizedAdminKey,
        nickname: adminNickname,
      });

      saveStoredRoomSession({
        ...joinedRoom,
        nickname: adminNickname,
        isAdmin: true,
      });
      saveStoredNickname(adminNickname);
      setNickname(adminNickname);
      setNicknameDraft(adminNickname);

      show({
        tone: "success",
        title: "Admin connected",
        description: `Entering ${joinedRoom.roomName}.`,
      });

      startTransition(() => {
        router.push(`/rooms/?roomCode=${encodeURIComponent(joinedRoom.roomCode)}`);
      });
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : "Unable to enter room as admin.");
    }
  }

  async function handleAdminDeleteRoom(room: RoomSummary) {
    const normalizedAdminKey = adminForm.adminKey.trim();
    if (!normalizedAdminKey) {
      setAdminError("Enter the admin key first.");
      return;
    }

    const confirmed = window.confirm(`Delete ${room.name} (${room.roomCode})? This cannot be undone.`);
    if (!confirmed) {
      return;
    }

    try {
      await adminDeleteRoom(room.roomCode, { adminKey: normalizedAdminKey });
      setAdminRooms((current) => current.filter((item) => item.roomCode !== room.roomCode));
      setRooms((current) => current.filter((item) => item.roomCode !== room.roomCode));
      setAdminError(null);
      show({
        tone: "success",
        title: "Room deleted",
        description: `${room.name} has been removed.`,
      });
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : "Unable to delete room.");
    }
  }

  function closeAdminModal() {
    setAdminModalOpen(false);
    setAdminError(null);
  }

  return (
    <main className="page-shell">
      <div className="page-status-row">
        <BackendStatus onAdminOpen={() => setAdminModalOpen(true)} />
      </div>

      <section className="home-top-grid">
        <Card elevated padding="lg">
          <CardContent className="mt-0">
            <span className="eyebrow">Share Text</span>
            <div className="hero-heading">Type together in the same room.</div>
            <p className="hero-copy">
              Create a passcode-protected room, invite collaborators with the room code, and watch
              everyone type into the same document with live cursors and presence.
            </p>

            <div className="hero-stat-grid">
              <StatCard
                label="Room model"
                value="Room passcode"
                hint="Private enough for small-team sharing"
              />
              <StatCard
                label="Realtime"
                value="Live cursors"
                hint="Remote selections update as people type"
              />
              <StatCard
                label="Persistence"
                value="Always saved"
                hint="Document survives after everyone leaves"
              />
            </div>
          </CardContent>
        </Card>

        <SectionCard
          elevated
          title={isEditingNickname ? "Choose your name" : "Join or create"}
          description={
            isEditingNickname
              ? "Pick the nickname to keep on this device so you do not need to type it every time."
              : "Switch between creating a new room and jumping into an existing one."
          }
          action={
            isEditingNickname ? (
              <Badge variant="info">Saved on this device</Badge>
            ) : (
              <div className="identity-chip">
                {nickname ? (
                  <>
                    <Badge variant="success">{nickname}</Badge>
                    <Button onClick={() => setIsEditingNickname(true)} size="sm" variant="ghost">
                      Change name
                    </Button>
                  </>
                ) : null}
              </div>
            )
          }
        >
          {isEditingNickname ? (
            <form className="field-stack" onSubmit={handleSaveNickname}>
              <label className="field-label">
                Your nickname
                  <Input
                    autoFocus
                    maxLength={24}
                    onChange={(event) => setNicknameDraft(event.target.value)}
                    value={nicknameDraft}
                  />
              </label>

              <p className="helper-text">
                This name will be reused for every room on this browser until you change it.
              </p>

              {nicknameError ? <p className="error-text">{nicknameError}</p> : null}

              <Button fullWidth type="submit">
                Save name
              </Button>
            </form>
          ) : (
            <div className="field-stack">
              <div className="mode-switch" role="tablist" aria-label="Room mode">
                <button
                  aria-pressed={mode === "create"}
                  className={`mode-switch-button${mode === "create" ? " active" : ""}`}
                  onClick={() => setMode("create")}
                  type="button"
                >
                  Create room
                </button>
                <button
                  aria-pressed={mode === "join"}
                  className={`mode-switch-button${mode === "join" ? " active" : ""}`}
                  onClick={() => setMode("join")}
                  type="button"
                >
                  Quick join
                </button>
              </div>

              {mode === "create" ? (
                <form className="field-stack" onSubmit={handleCreateRoom}>
                  <label className="field-label">
                    Room name
                    <Input
                      maxLength={80}
                      onChange={(event) =>
                        setCreateForm((current) => ({ ...current, name: event.target.value }))
                      }
                      value={createForm.name}
                    />
                  </label>

                  <label className="field-label">
                    Create key
                    <Input
                      maxLength={80}
                      onChange={(event) =>
                        setCreateForm((current) => ({
                          ...current,
                          hostCode: event.target.value,
                        }))
                      }
                      type="password"
                      value={createForm.hostCode}
                    />
                    <p className="helper-text">
                      This shared key allows friends to create rooms. It must match the backend create key.
                    </p>
                  </label>

                  <label className="field-label">
                    Room visibility
                    <div className="inline-actions">
                      <Button
                        onClick={() =>
                          setCreateForm((current) => ({
                            ...current,
                            isPublic: true,
                          }))
                        }
                        type="button"
                        variant={createForm.isPublic ? "secondary" : "ghost"}
                      >
                        Public
                      </Button>
                      <Button
                        onClick={() =>
                          setCreateForm((current) => ({
                            ...current,
                            isPublic: false,
                          }))
                        }
                        type="button"
                        variant={!createForm.isPublic ? "secondary" : "ghost"}
                      >
                        Private
                      </Button>
                    </div>
                    <p className="helper-text">
                      Public rooms appear in the active room list. Private rooms need the direct room code.
                    </p>
                  </label>

                  <label className="field-label">
                    Room passcode
                    <div className="inline-actions">
                      <Input
                        autoCapitalize="characters"
                        maxLength={8}
                        onChange={(event) =>
                          setCreateForm((current) => ({
                            ...current,
                            passcode: normalizePasscodeInput(event.target.value),
                          }))
                        }
                        pattern="[A-Za-z0-9]{8}"
                        value={createForm.passcode}
                      />
                      <Button
                        onClick={() =>
                          setCreateForm((current) => ({
                            ...current,
                            passcode: generatePasscode(),
                          }))
                        }
                        type="button"
                        variant="ghost"
                      >
                        Generate
                      </Button>
                    </div>
                    <p className="helper-text">
                      Share this 8-character room passcode with friends who should be able to enter.
                    </p>
                  </label>

                  {createError ? <p className="error-text">{createError}</p> : null}

                  <Button fullWidth loading={isPending} type="submit">
                    Create and enter room
                  </Button>
                </form>
              ) : (
                <form className="field-stack" onSubmit={handleQuickJoin}>
                  <label className="field-label">
                    Room code
                    <Input
                      maxLength={6}
                      onChange={(event) =>
                        setJoinForm((current) => ({
                          ...current,
                          roomCode: event.target.value.toUpperCase().slice(0, 6),
                        }))
                      }
                      value={joinForm.roomCode}
                    />
                  </label>

                  <label className="field-label">
                    Room passcode or one-time PIN
                    <Input
                      autoCapitalize="characters"
                      maxLength={8}
                      onChange={(event) =>
                        setJoinForm((current) => ({
                          ...current,
                          joinSecret: normalizePasscodeInput(event.target.value),
                        }))
                      }
                      value={joinForm.joinSecret}
                    />
                    <p className="helper-text">
                      Enter an 8-character room passcode or a 6-digit one-time PIN.
                    </p>
                  </label>

                  {joinError ? <p className="error-text">{joinError}</p> : null}

                  <Button fullWidth loading={isPending} type="submit" variant="secondary">
                    Join room
                  </Button>
                </form>
              )}
            </div>
          )}
        </SectionCard>
      </section>

      <section className="recent-rooms-section">
        <SectionCard
          elevated
          title="Recent active rooms"
          description="A larger room list for jumping straight back into whatever is still active."
          action={
            <Button onClick={() => void refreshRooms()} size="sm" variant="ghost">
              Refresh
            </Button>
          }
        >
          {roomsError ? <p className="error-text">{roomsError}</p> : null}
          {loadingRooms ? <p className="helper-text">Loading active rooms...</p> : null}

          {!loadingRooms && rooms.length === 0 ? (
            <EmptyState
              action={
                <Button size="sm" variant="secondary">
                  Create the first room
                </Button>
              }
              description="Once someone creates a room, it will show up here with its latest activity."
              title="No active rooms yet"
            />
          ) : null}

          <div className="room-list">
            {rooms.map((room) => (
              <Link
                className="room-link-card"
                href={`/rooms/?roomCode=${encodeURIComponent(room.roomCode)}`}
                key={room.roomCode}
              >
                <div className="room-link-top">
                  <div>
                    <div className="text-base font-semibold text-[var(--foreground)]">{room.name}</div>
                    <div className="helper-text">Code {room.roomCode}</div>
                  </div>
                  <Badge variant="success">{room.onlineCount} online</Badge>
                </div>
                <div className="room-link-bottom">
                  <span>Last active {formatLastActive(room.lastActivityAt)}</span>
                  <span>Open room</span>
                </div>
              </Link>
            ))}
          </div>
        </SectionCard>
      </section>

      {adminModalOpen ? (
        <div className="admin-modal-backdrop" onMouseDown={closeAdminModal} role="presentation">
          <section
            aria-label="Admin login"
            aria-modal="true"
            className="admin-modal"
            onMouseDown={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="admin-modal-header">
              <div>
                <div className="eyebrow">Admin</div>
                <h2 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
                  Room control
                </h2>
                <p className="helper-text">Enter the admin key to manage rooms.</p>
              </div>
              <Button onClick={closeAdminModal} size="sm" type="button" variant="ghost">
                Close
              </Button>
            </div>

            <form className="field-stack" onSubmit={handleAdminLogin}>
              <label className="field-label">
                Admin key
                <Input
                  autoFocus
                  onChange={(event) =>
                    setAdminForm((current) => ({ ...current, adminKey: event.target.value }))
                  }
                  type="password"
                  value={adminForm.adminKey}
                />
              </label>

              <label className="field-label">
                Admin nickname
                <Input
                  maxLength={24}
                  onChange={(event) =>
                    setAdminForm((current) => ({ ...current, nickname: event.target.value }))
                  }
                  value={adminForm.nickname}
                />
              </label>

              {adminError ? <p className="error-text">{adminError}</p> : null}

              <Button fullWidth loading={loadingAdminRooms} type="submit" variant="secondary">
                Log in
              </Button>
            </form>

            {adminRooms.length > 0 ? (
              <div className="admin-room-list">
                {adminRooms.map((room) => (
                  <div className="admin-room-item" key={room.roomCode}>
                    <div className="min-w-0">
                      <div className="text-base font-semibold text-[var(--foreground)]">{room.name}</div>
                      <div className="helper-text">
                        Code {room.roomCode} / {room.isPublic ? "Public" : "Private"} / {room.onlineCount}{" "}
                        online
                      </div>
                    </div>
                    <div className="inline-actions">
                      <Button
                        loading={isPending}
                        onClick={() => void handleAdminEnterRoom(room.roomCode)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        Enter
                      </Button>
                      <Button
                        onClick={() => void handleAdminDeleteRoom(room)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {!loadingAdminRooms && !adminError && adminForm.adminKey && adminRooms.length === 0 ? (
              <p className="helper-text">No rooms found.</p>
            ) : null}
          </section>
        </div>
      ) : null}
    </main>
  );
}
