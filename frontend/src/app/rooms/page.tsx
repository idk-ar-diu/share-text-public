import { Suspense } from "react";

import { RoomsPageClient } from "@/components/rooms-page-client";

export default function RoomsPage() {
  return (
    <Suspense fallback={<main className="room-page-shell">Loading room...</main>}>
      <RoomsPageClient />
    </Suspense>
  );
}
