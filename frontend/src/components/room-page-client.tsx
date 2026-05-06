"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { BackendStatus } from "@/components/backend-status";
import { CollaborativeEditor } from "@/components/collaborative-editor";
import {
  fetchOwnerRoomSettings,
  fetchRoomDetail,
  generateOneTimePin,
  joinRoom,
  updateRoomVisibility,
} from "@/lib/api";
import { Badge, Button, Card, CardContent, Input, useToast } from "@/lib/idk-ui";
import {
  clearStoredRoomSession,
  getStoredNickname,
  getStoredRoomSession,
  saveStoredNickname,
  saveStoredRoomSession,
} from "@/lib/session";
import type { OwnerRoomSettings, RoomDetail, StoredRoomSession } from "@/lib/types";

type RoomPageClientProps = {
  roomCode: string;
};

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

export function RoomPageClient({ roomCode }: RoomPageClientProps) {
  const normalizedRoomCode = roomCode.toUpperCase();
  const { show } = useToast();
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [loadingRoom, setLoadingRoom] = useState(true);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [session, setSession] = useState<StoredRoomSession | null>(null);
  const [nickname, setNickname] = useState("");
  const [nicknameDraft, setNicknameDraft] = useState("");
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [isEditingNickname, setIsEditingNickname] = useState(false);
  const [joinForm, setJoinForm] = useState({
    joinSecret: "",
  });
  const [ownerSettings, setOwnerSettings] = useState<OwnerRoomSettings | null>(null);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [oneTimePin, setOneTimePin] = useState<string | null>(null);
  const [showOwnerPasscode, setShowOwnerPasscode] = useState(false);

  useEffect(() => {
    const storedNickname = getStoredNickname();
    setNickname(storedNickname);
    setNicknameDraft(storedNickname);
    setIsEditingNickname(!storedNickname);
    setSession(getStoredRoomSession(normalizedRoomCode));

    let cancelled = false;

    async function loadRoom() {
      try {
        const nextRoom = await fetchRoomDetail(normalizedRoomCode);
        if (!cancelled) {
          setRoom(nextRoom);
          setRoomError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setRoomError(error instanceof Error ? error.message : "Unable to load room.");
        }
      } finally {
        if (!cancelled) {
          setLoadingRoom(false);
        }
      }
    }

    void loadRoom();

    return () => {
      cancelled = true;
    };
  }, [normalizedRoomCode]);

  useEffect(() => {
    let cancelled = false;
    const ownerKey = session?.ownerKey;

    if (!ownerKey) {
      setOwnerSettings(null);
      setOwnerError(null);
      setOneTimePin(null);
      return;
    }
    const resolvedOwnerKey = ownerKey;

    async function loadOwnerSettings() {
      try {
        const nextSettings = await fetchOwnerRoomSettings(normalizedRoomCode, resolvedOwnerKey);
        if (!cancelled) {
          setOwnerSettings(nextSettings);
          setOwnerError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setOwnerError(error instanceof Error ? error.message : "Unable to load owner settings.");
        }
      }
    }

    void loadOwnerSettings();

    return () => {
      cancelled = true;
    };
  }, [normalizedRoomCode, session?.ownerKey]);

  function handleSaveNickname(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedNickname = nicknameDraft.trim();

    if (!normalizedNickname) {
      setNicknameError("Please enter the name you want to use.");
      return;
    }

    saveStoredNickname(normalizedNickname);
    setNickname(normalizedNickname);
    setNicknameDraft(normalizedNickname);
    setNicknameError(null);
    setIsEditingNickname(false);

    if (session) {
      clearStoredRoomSession(normalizedRoomCode);
      setSession(null);
      show({
        tone: "info",
        title: "Name updated",
        description: `Re-enter ${room?.name ?? "the room"} to start using ${normalizedNickname}.`,
      });
      return;
    }

    show({
      tone: "success",
      title: "Name saved",
      description: `You will join rooms as ${normalizedNickname}.`,
    });
  }

  async function handleJoinRoom(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setJoinError(null);

    const activeNickname = nickname.trim();
    if (!activeNickname) {
      setIsEditingNickname(true);
      setNicknameError("Set your name first, then enter the room.");
      return;
    }

    try {
      const joinedRoom = await joinRoom(normalizedRoomCode, {
        ...buildJoinSecretPayload(joinForm.joinSecret),
        nickname: activeNickname,
      });
      const nextSession = {
        ...joinedRoom,
        nickname: activeNickname,
      };
      saveStoredRoomSession(nextSession);
      setSession(nextSession);
      show({
        tone: "success",
        title: "Connected",
        description: `You are now inside ${joinedRoom.roomName}.`,
      });
    } catch (error) {
      setJoinError(error instanceof Error ? error.message : "Unable to join room.");
    }
  }

  function handleLeaveRoom() {
    clearStoredRoomSession(normalizedRoomCode);
    setSession(null);
    show({
      tone: "info",
      title: "Left room",
      description: `Your local session for ${normalizedRoomCode} has been cleared.`,
    });
  }

  async function handleToggleVisibility(isPublic: boolean) {
    if (!session?.ownerKey) {
      return;
    }

    try {
      const nextRoom = await updateRoomVisibility(normalizedRoomCode, session.ownerKey, isPublic);
      setRoom(nextRoom);
      setOwnerSettings((current) => (current ? { ...current, isPublic } : current));
      setOwnerError(null);
      show({
        tone: "success",
        title: isPublic ? "Room is public" : "Room is private",
        description: isPublic
          ? "Friends can find it in the active room list."
          : "Friends need the direct room code to find it.",
      });
    } catch (error) {
      setOwnerError(error instanceof Error ? error.message : "Unable to update visibility.");
    }
  }

  async function handleGenerateOneTimePin() {
    if (!session?.ownerKey) {
      return;
    }

    try {
      const response = await generateOneTimePin(normalizedRoomCode, session.ownerKey);
      setOneTimePin(response.oneTimePin);
      setOwnerError(null);
      show({
        tone: "success",
        title: "One-time PIN ready",
        description: `It expires in ${response.expiresInMinutes} minutes and works once.`,
      });
    } catch (error) {
      setOwnerError(error instanceof Error ? error.message : "Unable to generate one-time PIN.");
    }
  }

  return (
    <main className="room-page-shell">
      <div className="page-status-row">
        <Link className="back-link" href="/">
          Back to all rooms
        </Link>
        <BackendStatus />
      </div>

      {loadingRoom ? <p className="helper-text">Loading room...</p> : null}
      {roomError ? <p className="error-text">{roomError}</p> : null}

      {room && session && isEditingNickname ? (
        <Card className="room-name-card" elevated padding="lg">
          <CardContent className="mt-0">
            <div className="workspace-toolbar">
              <div>
                <div className="eyebrow">Change nickname</div>
                <h2 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
                  Update the name saved on this device
                </h2>
                <p className="helper-text">
                  Saving a new name will leave this room locally so you can re-enter with the updated
                  nickname.
                </p>
              </div>
              <Button onClick={() => setIsEditingNickname(false)} size="sm" variant="ghost">
                Cancel
              </Button>
            </div>

            <form className="field-stack room-name-form" onSubmit={handleSaveNickname}>
              <label className="field-label">
                Your nickname
                  <Input
                    autoFocus
                    maxLength={24}
                    onChange={(event) => setNicknameDraft(event.target.value)}
                    value={nicknameDraft}
                  />
              </label>

              {nicknameError ? <p className="error-text">{nicknameError}</p> : null}

              <div className="inline-actions">
                <Button type="submit">Save and re-enter</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {room && session ? (
        <>
          <CollaborativeEditor
            nickname={nickname}
            onChangeNickname={() => setIsEditingNickname(true)}
            onLeaveRoom={handleLeaveRoom}
            room={room}
            session={session}
          />

          {session.ownerKey ? (
            <Card className="room-name-card" elevated padding="lg">
              <CardContent className="mt-0">
                <div className="workspace-toolbar">
                  <div>
                    <div className="eyebrow">Host controls</div>
                    <h2 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
                      Share and manage this room
                    </h2>
                    <p className="helper-text">
                      These controls only appear on the browser that created the room.
                    </p>
                  </div>
                  <Badge variant={ownerSettings?.isPublic ? "success" : "info"}>
                    {ownerSettings?.isPublic ? "Public" : "Private"}
                  </Badge>
                </div>

                <div className="field-stack">
                  <label className="field-label">
                    Room passcode
                    <div className="inline-actions">
                      <Input
                        readOnly
                        value={
                          ownerSettings?.passcode
                            ? showOwnerPasscode
                              ? ownerSettings.passcode
                              : "********"
                            : "Loading..."
                        }
                      />
                      <Button
                        onClick={() => setShowOwnerPasscode((current) => !current)}
                        type="button"
                        variant="ghost"
                      >
                        {showOwnerPasscode ? "Hide" : "Show"}
                      </Button>
                    </div>
                  </label>

                  <label className="field-label">
                    Room visibility
                    <div className="inline-actions">
                      <Button
                        onClick={() => void handleToggleVisibility(true)}
                        type="button"
                        variant={ownerSettings?.isPublic ? "secondary" : "ghost"}
                      >
                        Public
                      </Button>
                      <Button
                        onClick={() => void handleToggleVisibility(false)}
                        type="button"
                        variant={ownerSettings?.isPublic === false ? "secondary" : "ghost"}
                      >
                        Private
                      </Button>
                    </div>
                  </label>

                  <label className="field-label">
                    One-time PIN
                    <div className="inline-actions">
                      <Input readOnly value={oneTimePin ?? ""} />
                      <Button onClick={() => void handleGenerateOneTimePin()} type="button" variant="ghost">
                        Generate
                      </Button>
                    </div>
                    <p className="helper-text">
                      A one-time PIN is 6 digits, expires in 30 minutes, and works once.
                    </p>
                  </label>

                  {ownerError ? <p className="error-text">{ownerError}</p> : null}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}

      {room && !session ? (
        <section className="join-layout">
          <Card elevated padding="lg">
            <CardContent className="mt-0">
              <div className="workspace-toolbar">
                <div>
                  <div className="eyebrow">Join room</div>
                  <h1 className="text-3xl font-semibold tracking-tight text-[var(--foreground)]">
                    {room.name}
                  </h1>
                  <p className="helper-text">
                    Enter the room passcode or one-time PIN. Your saved nickname will appear beside your
                    live cursor.
                  </p>
                </div>
                <div className="identity-chip">
                  <Badge variant="info">Room passcode or PIN required</Badge>
                  {nickname ? (
                    <Button onClick={() => setIsEditingNickname(true)} size="sm" variant="ghost">
                      Change name
                    </Button>
                  ) : null}
                </div>
              </div>

              {isEditingNickname ? (
                <form className="field-stack room-name-form" onSubmit={handleSaveNickname}>
                  <label className="field-label">
                    Your nickname
                    <Input
                      autoFocus
                      maxLength={24}
                      onChange={(event) => setNicknameDraft(event.target.value)}
                      value={nicknameDraft}
                    />
                  </label>

                  {nicknameError ? <p className="error-text">{nicknameError}</p> : null}

                  <div className="inline-actions">
                    <Button type="submit">Save name</Button>
                    {nickname ? (
                      <Button onClick={() => setIsEditingNickname(false)} type="button" variant="ghost">
                        Keep current
                      </Button>
                    ) : null}
                  </div>
                </form>
              ) : (
                <div className="saved-name-banner">
                  <span className="helper-text">Joining as</span>
                  <Badge size="md" variant="success">
                    {nickname}
                  </Badge>
                </div>
              )}

              <form className="field-stack" onSubmit={handleJoinRoom}>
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

                <Button fullWidth type="submit">
                  Enter room
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card elevated padding="lg">
            <div className="eyebrow">Inside this room</div>
            <h2 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
              Shared text, people list, and live cursor awareness.
            </h2>
            <ul className="feature-list">
              <li>Every collaborator edits the same document in real time.</li>
              <li>Presence updates show who is in the room and when they are typing.</li>
              <li>Room content stays saved, so rejoining later restores the document.</li>
            </ul>
          </Card>
        </section>
      ) : null}
    </main>
  );
}
