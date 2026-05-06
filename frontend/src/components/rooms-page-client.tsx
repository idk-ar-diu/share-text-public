"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { BackendStatus } from "@/components/backend-status";
import { RoomPageClient } from "@/components/room-page-client";
import { Card, CardContent } from "@/lib/idk-ui";

function normalizeRoomCode(value: string | null) {
  return value?.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 6) ?? "";
}

export function RoomsPageClient() {
  const searchParams = useSearchParams();
  const roomCode = normalizeRoomCode(searchParams.get("roomCode"));

  if (roomCode) {
    return <RoomPageClient roomCode={roomCode} />;
  }

  return (
    <main className="room-page-shell">
      <div className="page-status-row">
        <Link className="back-link" href="/">
          Back to all rooms
        </Link>
        <BackendStatus />
      </div>

      <Card elevated padding="lg">
        <CardContent className="mt-0">
          <div className="eyebrow">Join room</div>
          <h1 className="text-3xl font-semibold tracking-tight text-[var(--foreground)]">
            Add a room code to continue
          </h1>
          <p className="helper-text">
            Open this page from a room link, or go back and enter the room code from the home page.
          </p>
          <div className="inline-actions">
            <Link className="back-link" href="/">
              Back to all rooms
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
