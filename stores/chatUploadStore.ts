import { create } from "zustand";
import { backend } from "@/lib/backend";
import {
  CHAT_VIDEO_MAX_BYTES,
  makeChatVideoThumbnail,
  perfLog,
  prepareChatVideo,
  uploadChatThumbnail,
  uploadChatVideoFile,
} from "@/lib/chatVideo";

export type ChatVideoUploadStatus = "preparing" | "uploading" | "failed" | "sent";
export type ChatVideoUploadError = "tooLarge" | "failed" | null;

export type ChatVideoUpload = {
  id: string;
  conversationId: string;
  senderId: string;
  /** Local file the sender picked (already compressed once preparing finishes). */
  uri: string;
  name: string;
  durationSec: number | null;
  size: number;
  thumbUri: string | null;
  /** 0..1 for the ring; the message is shown from the first frame of the pick. */
  progress: number;
  status: ChatVideoUploadStatus;
  error: ChatVideoUploadError;
  /** Set once the row exists, so the optimistic bubble can hand over to it. */
  messageId: string | null;
  compressionSkipped: boolean;
  startedAt: number;
};

type StartInput = {
  conversationId: string;
  senderId: string;
  uri: string;
  name: string;
  durationSec: number | null;
  size: number;
  thumbUri?: string | null;
};

type ChatUploadState = {
  uploads: ChatVideoUpload[];
  start: (input: StartInput) => string;
  retry: (id: string) => void;
  dismiss: (id: string) => void;
  prune: (ids: string[]) => void;
};

let uploadSeq = 0;

function patch(id: string, changes: Partial<ChatVideoUpload>) {
  useChatUploadStore.setState((state) => ({
    uploads: state.uploads.map((u) => (u.id === id ? { ...u, ...changes } : u)),
  }));
}

/**
 * Compresses, thumbnails, uploads and only then creates the message row, so the
 * chat never waits on the network: the bubble and its ring are local state.
 */
async function runUpload(id: string) {
  const task = useChatUploadStore.getState().uploads.find((u) => u.id === id);
  if (!task) return;

  patch(id, { status: "preparing", progress: 0, error: null });
  try {
    if (!task.thumbUri) {
      const thumbStart = Date.now();
      const thumbUri = await makeChatVideoThumbnail(task.uri);
      perfLog("thumbnail", Date.now() - thumbStart);
      if (thumbUri) patch(id, { thumbUri });
    }

    const prepared = await prepareChatVideo(task.uri, task.size);
    patch(id, { uri: prepared.uri, size: prepared.size, compressionSkipped: prepared.compressionSkipped });
    if (prepared.size > CHAT_VIDEO_MAX_BYTES) {
      patch(id, { status: "failed", error: "tooLarge" });
      return;
    }

    patch(id, { status: "uploading", progress: 0.05 });
    const uploadStart = Date.now();
    const videoUrl = await uploadChatVideoFile({
      userId: task.senderId,
      conversationId: task.conversationId,
      uri: prepared.uri,
      size: prepared.size,
      onProgress: (fraction) => patch(id, { progress: 0.05 + Math.min(1, Math.max(0, fraction)) * 0.9 }),
    });
    perfLog("upload", Date.now() - uploadStart, `${(prepared.size / 1024 / 1024).toFixed(1)}MB`);

    const current = useChatUploadStore.getState().uploads.find((u) => u.id === id);
    const thumbUri = current?.thumbUri ?? null;
    const thumbUrl = thumbUri
      ? await uploadChatThumbnail({ userId: task.senderId, conversationId: task.conversationId, uri: thumbUri })
      : null;

    patch(id, { progress: 0.98 });
    const saved = await backend.sendMessage(
      task.senderId,
      task.conversationId,
      null,
      videoUrl ?? prepared.uri,
      {
        kind: "video",
        name: task.name,
        duration: task.durationSec,
        thumbPath: thumbUrl ?? thumbUri,
      },
    );
    patch(id, { status: "sent", progress: 1, messageId: saved.id });
  } catch {
    patch(id, { status: "failed", error: "failed" });
  }
}

export const useChatUploadStore = create<ChatUploadState>((set, get) => ({
  uploads: [],
  start: (input) => {
    const id = `upload-${++uploadSeq}`;
    const upload: ChatVideoUpload = {
      id,
      conversationId: input.conversationId,
      senderId: input.senderId,
      uri: input.uri,
      name: input.name,
      durationSec: input.durationSec,
      size: input.size,
      thumbUri: input.thumbUri ?? null,
      progress: 0,
      status: "preparing",
      error: null,
      messageId: null,
      compressionSkipped: false,
      startedAt: Date.now(),
    };
    set((state) => ({ uploads: [...state.uploads, upload] }));
    void runUpload(id);
    return id;
  },
  retry: (id) => {
    const task = get().uploads.find((u) => u.id === id);
    if (!task || task.status !== "failed") return;
    patch(id, { status: "preparing", progress: 0, error: null });
    void runUpload(id);
  },
  dismiss: (id) => set((state) => ({ uploads: state.uploads.filter((u) => u.id !== id) })),
  prune: (ids) => {
    if (ids.length === 0) return;
    const remove = new Set(ids);
    set((state) => ({ uploads: state.uploads.filter((u) => !remove.has(u.id)) }));
  },
}));
