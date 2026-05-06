"use client";

import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { markdown } from "@codemirror/lang-markdown";
import { basicSetup } from "codemirror";
import { useEffect, useRef, useState } from "react";
import { yCollab } from "y-codemirror.next";
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";

import { Badge, Button, Card, CardContent, CardHeader } from "@/lib/idk-ui";
import type { PresenceUser, RoomDetail, StoredRoomSession } from "@/lib/types";

type CollaborativeEditorProps = {
  nickname: string;
  onChangeNickname: () => void;
  room: RoomDetail;
  session: StoredRoomSession;
  onLeaveRoom: () => void;
};

export function CollaborativeEditor({
  nickname,
  onChangeNickname,
  room,
  session,
  onLeaveRoom,
}: CollaborativeEditorProps) {
  const editorHostRef = useRef<HTMLDivElement | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<"connecting" | "connected" | "disconnected">(
    "connecting",
  );
  const [presenceUsers, setPresenceUsers] = useState<PresenceUser[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    const doc = new Y.Doc();
    const ytext = doc.getText("content");
    const undoManager = new Y.UndoManager(ytext);
    const provider = new WebsocketProvider(session.wsUrl, room.roomCode, doc, {
      params: {
        token: session.sessionToken,
      },
      maxBackoffTime: 2000,
    });

    provider.awareness.setLocalStateField("user", {
      name: session.nickname,
      color: session.color,
      colorLight: session.colorLight,
      isAdmin: session.isAdmin,
    });

    const state = EditorState.create({
      doc: ytext.toString(),
      extensions: [
        basicSetup,
        markdown(),
        EditorView.lineWrapping,
        EditorView.theme({
          "&": {
            backgroundColor: "transparent",
            color: "var(--foreground)",
            height: "100%",
            fontSize: "15px",
          },
          "&.cm-focused": {
            outline: "none",
          },
          ".cm-scroller": {
            minHeight: "68vh",
            fontFamily: "var(--font-geist-mono), monospace",
            padding: "1.2rem 1.25rem 1.5rem",
          },
          ".cm-gutters": {
            display: "none",
          },
          ".cm-content": {
            caretColor: "var(--primary)",
          },
          ".cm-cursor, .cm-dropCursor": {
            borderLeftColor: "var(--primary)",
          },
          ".cm-selectionBackground": {
            backgroundColor: "rgba(29, 78, 216, 0.14)",
          },
        }),
        yCollab(ytext, provider.awareness, { undoManager }),
      ],
    });

    const view = editorHostRef.current
      ? new EditorView({
          state,
          parent: editorHostRef.current,
        })
      : null;

    const syncPresence = () => {
      const users = Array.from(provider.awareness.getStates().entries())
        .map(([clientId, awarenessState]) => {
          const user = awarenessState.user as
            | { name?: string; color?: string; colorLight?: string; isAdmin?: boolean }
            | undefined;

          if (!user?.name) {
            return null;
          }

          return {
            clientId: String(clientId),
            name: user.name,
            color: user.color ?? session.color,
            colorLight: user.colorLight ?? session.colorLight,
            hasCursor: Boolean(awarenessState.cursor),
            isSelf: clientId === doc.clientID,
            isAdmin: Boolean(user.isAdmin),
          } satisfies PresenceUser;
        })
        .filter((user): user is PresenceUser => user !== null)
        .sort((left, right) => {
          if (left.isSelf) {
            return -1;
          }
          if (right.isSelf) {
            return 1;
          }
          return left.name.localeCompare(right.name);
        });

      setPresenceUsers(users);
    };

    const handleStatus = (event: { status: "connecting" | "connected" | "disconnected" }) => {
      setConnectionStatus(event.status);
    };

    provider.on("status", handleStatus);
    provider.awareness.on("change", syncPresence);
    syncPresence();

    return () => {
      provider.awareness.off("change", syncPresence);
      provider.off("status", handleStatus);
      view?.destroy();
      provider.destroy();
      doc.destroy();
    };
  }, [
    room.roomCode,
    session.color,
    session.colorLight,
    session.isAdmin,
    session.nickname,
    session.sessionToken,
    session.wsUrl,
  ]);

  const statusVariant =
    connectionStatus === "connected"
      ? "success"
      : connectionStatus === "disconnected"
        ? "danger"
        : "info";

  return (
    <section className="workspace-shell">
      <Card elevated padding="lg">
        <div className="workspace-toolbar">
          <div>
            <div className="eyebrow">Room {room.roomCode}</div>
            <h1 className="text-3xl font-semibold tracking-tight">{room.name}</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {session.isAdmin ? (
              <span className="admin-shine-badge">{nickname}</span>
            ) : (
              <Badge size="md" variant="info">
                {nickname}
              </Badge>
            )}
            <Badge size="md" variant={statusVariant}>
              {connectionStatus}
            </Badge>
            <Button onClick={onChangeNickname} size="sm" variant="ghost">
              Change name
            </Button>
            <Button
              className="mobile-sidebar-toggle"
              onClick={() => setSidebarOpen((current) => !current)}
              size="sm"
              variant="ghost"
            >
              {sidebarOpen ? "Hide people" : "Show people"}
            </Button>
            <Button onClick={onLeaveRoom} size="sm" variant="ghost">
              Leave room
            </Button>
          </div>
        </div>

        <div className="workspace-subbar">
          <span>{presenceUsers.length} people in the room</span>
          <span>{room.isPublic ? "Public room" : "Private room"}</span>
          <span>Share the room code and room passcode with collaborators.</span>
        </div>
      </Card>

      <div className="workspace-grid">
        <Card className="editor-frame" elevated padding="sm">
          <div className="editor-surface" ref={editorHostRef} />
        </Card>

        <Card className={`presence-panel${sidebarOpen ? " open" : ""}`} elevated padding="md">
          <CardHeader
            action={<Badge variant="success">{presenceUsers.length} online</Badge>}
            description="Everyone updates here as soon as they connect."
            title="People in this room"
          />
          <CardContent className="presence-list">
            {presenceUsers.map((user) => (
              <div className={`presence-item${user.isAdmin ? " admin-presence-item" : ""}`} key={user.clientId}>
                <span
                  className={`presence-dot${user.isAdmin ? " admin-presence-dot" : ""}`}
                  style={{
                    backgroundColor: user.isAdmin ? "#f59e0b" : user.color,
                    boxShadow: user.isAdmin ? undefined : `0 0 0 8px ${user.colorLight}`,
                  }}
                />
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--foreground)]">
                    {user.isAdmin ? "Admin" : user.isSelf ? `${user.name} (You)` : user.name}
                  </div>
                  <div className="muted-note">
                    {user.isAdmin
                      ? "Room admin"
                      : user.hasCursor
                        ? "Editing now"
                        : "Connected to the document"}
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
