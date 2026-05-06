export type RoomSummary = {
  roomCode: string;
  name: string;
  onlineCount: number;
  isPublic: boolean;
  createdAt: string;
  lastActivityAt: string;
};

export type RoomDetail = RoomSummary;

export type CreateRoomPayload = {
  name: string;
  passcode: string;
  hostCode: string;
  isPublic: boolean;
};

export type JoinRoomPayload = {
  passcode?: string;
  oneTimePin?: string;
  nickname: string;
};

export type JoinRoomResponse = {
  roomCode: string;
  roomName: string;
  sessionToken: string;
  color: string;
  colorLight: string;
  wsUrl: string;
};

export type StoredRoomSession = JoinRoomResponse & {
  nickname: string;
  ownerKey?: string;
  isAdmin?: boolean;
};

export type OwnerRoomSettings = {
  roomCode: string;
  isPublic: boolean;
  passcode: string;
};

export type OneTimePinResponse = {
  oneTimePin: string;
  expiresInMinutes: number;
};

export type AdminPayload = {
  adminKey: string;
};

export type AdminJoinRoomPayload = AdminPayload & {
  nickname: string;
};

export type PresenceUser = {
  clientId: string;
  name: string;
  color: string;
  colorLight: string;
  hasCursor: boolean;
  isSelf: boolean;
  isAdmin: boolean;
};
