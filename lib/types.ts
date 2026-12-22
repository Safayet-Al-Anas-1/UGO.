import type { LatLng } from "./dhaka";

// Admin review states for a student ID card. "approved" replaces the old
// face-verification "verified" state; face checks were removed entirely.
export type VerificationStatus = "pending" | "approved" | "rejected";

export type Profile = {
  id: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  university_id: string;
  email: string;
  phone: string;
  /** Filled on the sign-up page; older accounts have none. */
  department?: string | null;
  /** Set when the student chose a password (Student ID login). */
  password_set_at?: string | null;
  avatar_path: string | null;
  bio?: string | null;
  rating: number;
  is_provider: boolean;
  created_at: string;
  is_admin?: boolean;
  suspended?: boolean;
  suspended_reason?: string | null;
  suspended_at?: string | null;
  /** Emergency contact the rider asks their live position be shared with. */
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
};

export type Verification = {
  id: string;
  user_id: string;
  id_card_front_path: string;
  id_card_back_path: string;
  status: VerificationStatus;
  reviewer_notes: string | null;
  reviewed_at: string | null;
  created_at: string;
};

// ---- Ride / parcel requests ----
export type ServiceType = "bike" | "car" | "parcel";
export type RequestStatus =
  | "open"
  | "taken"
  | "on_the_way"
  /** Driver tapped "Start ride": the planned route is being followed. */
  | "in_progress"
  /** Legacy value, still read so older rows keep working. */
  | "picked_up"
  | "completed"
  | "cancelled"
  | "expired";

export type ParcelDetails = {
  receiver_name: string;
  receiver_phone: string;
  receiver_office?: string | null;
  size: "small" | "medium" | "large";
  weight_kg: number;
  note: string | null;
  photo_path: string | null;
};

export type RideRequest = {
  id: string;
  requester_id: string;
  service: ServiceType;
  status: RequestStatus;
  pickup: LatLng;
  pickup_label: string;
  destination: LatLng;
  destination_label: string;
  distance_km: number;
  duration_min: number;
  fare: number;
  seats?: number;
  parcel: ParcelDetails | null;
  acceptor_id: string | null;
  acceptor_location: LatLng | null;
  created_at: string;
  expires_at: string;
  taken_at: string | null;
  completed_at: string | null;
  ended_early?: boolean;
  end_reason?: string | null;
  /** Planned pickup → destination polyline, kept on the ride once it starts. */
  route_polyline?: LatLng[] | null;
  started_at?: string | null;
  started_by?: string | null;
  /** Set when a safety alert is raised; visible to admin reviewers. */
  flagged?: boolean;
  flag_reason?: string | null;
  /** Deviation bookkeeping: consecutive off-route readings and last alert time. */
  deviation_streak?: number;
  deviation_alert_at?: string | null;
};

// ---- Moments ----
export type MomentMedia = "photo" | "video" | "text";
export type MomentVisibility = "public" | "followers";
export type Moment = {
  id: string;
  user_id: string;
  media: MomentMedia;
  media_path: string | null;
  text: string | null;
  bg_color: string | null;
  text_color?: string | null;
  caption: string | null;
  visibility?: MomentVisibility;
  created_at: string;
  expires_at: string;
  edited_at?: string | null;
};
export type MomentView = { moment_id: string; viewer_id: string; viewed_at: string; reaction?: string | null };

// ---- Community ----
export type MediaKind = "image" | "video";
export type Post = {
  id: string;
  user_id: string;
  text: string;
  image_paths: string[];
  // Parallel to image_paths. Older posts have no entry and are treated as images.
  media_types?: MediaKind[];
  created_at: string;
  edited_at?: string | null;
};
export type ReactionType = "like" | "love" | "haha" | "wow" | "sad" | "angry" | "smile";
export type PostLike = { post_id: string; user_id: string; type: ReactionType };
export type CommentLike = { comment_id: string; user_id: string; type: ReactionType };
export type Block = { blocker_id: string; blocked_id: string; created_at: string };
export type Follow = { follower_id: string; following_id: string; created_at: string };
export type PostComment = {
  id: string;
  post_id: string;
  user_id: string;
  text: string;
  parent_id?: string | null;
  created_at: string;
};

// ---- Platform charges / admin ----
export type PlatformCharge = {
  id: string;
  user_id: string;
  request_id: string;
  amount: number;
  paid: boolean;
  created_at: string;
  paid_at: string | null;
};

export type PlatformSummary = {
  due: number;
  unpaidCount: number;
  suspended: boolean;
};

export type AdminUserSummary = {
  profile: Profile;
  ridesTaken: number;
  ridesGiven: number;
  earnings: number;
  chargesDue: number;
  unpaidCount: number;
};

// ---- Ride ratings, live locations, admin review ----
export type RideRole = "requester" | "acceptor";

export type RideRating = {
  id: string;
  request_id: string;
  rater_id: string;
  ratee_id: string;
  role: RideRole;
  stars: number;
  feedback: string | null;
  created_at: string;
};

export type RideLocationPing = {
  id: string;
  request_id: string;
  user_id: string;
  role: RideRole;
  location: LatLng;
  recorded_at: string;
};

// ---- Live ride tracking + safety ----
export type RideLivePosition = {
  request_id: string;
  user_id: string;
  role: RideRole;
  location: LatLng;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  sharing: boolean;
  recorded_at: string;
};

/** One short trail row per shared reading; deleted when the ride ends (24 h cap). */
export type RideLocationTrail = {
  id: string;
  request_id: string;
  user_id: string;
  role: RideRole;
  location: LatLng;
  accuracy: number | null;
  recorded_at: string;
};

export type RideSafetyKind =
  | "started"
  | "deviation"
  | "ok"
  | "danger"
  | "share_stopped"
  | "report"
  | "no_response"
  | "reroute"
  | "completed";

export type RideSafetyResponse = "ok" | "danger";

export type RideSafetyEvent = {
  id: string;
  request_id: string;
  kind: RideSafetyKind;
  actor_id: string | null;
  role: RideRole | null;
  note: string | null;
  created_at: string;
};

export type AdminFlaggedRide = {
  request: RideRequest;
  requester: Profile | null;
  acceptor: Profile | null;
  events: RideSafetyEvent[];
  last_position: LatLng | null;
};

export type AdminRideSummary = {
  request: RideRequest;
  requester: Profile | null;
  acceptor: Profile | null;
  requester_location: LatLng | null;
  acceptor_location: LatLng | null;
  ping_count: number;
  last_ping_at: string | null;
};

export type RatingResult = { ok: boolean; reason?: "missing" | "not_completed" | "not_participant" | "rated"; rating?: RideRating };

// ---- Notifications ----
export type NotificationCategory = "ride" | "parcel" | "moment" | "post" | "request_taken" | "system";
export type AppNotification = {
  id: string;
  user_id: string; // recipient
  actor_id: string;
  category: NotificationCategory;
  text: string;
  target_type: "request" | "moment" | "post" | "chat";
  target_id: string;
  read: boolean;
  created_at: string;
};

// ---- Chat ----
export type MessageAttachmentKind = "image" | "video" | "file" | "voice";
export type Conversation = {
  id: string;
  request_id: string | null;
  created_by: string;
  created_at: string;
  is_group: boolean;
  title: string | null;
};
export type ConversationMember = { conversation_id: string; user_id: string };
export type ReplyTargetType = "moment" | "post";
export type MessageReplyContext = {
  type: ReplyTargetType;
  id: string;
  excerpt: string | null;
  thumb: string | null;
};
export type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  text: string | null;
  image_path: string | null;
  attachment_kind?: MessageAttachmentKind | null;
  attachment_name?: string | null;
  duration_sec?: number | null;
  /** Small JPEG for a video message, so the chat list never loads the video. */
  video_thumb_path?: string | null;
  reply_to_type?: ReplyTargetType | null;
  reply_to_id?: string | null;
  reply_excerpt?: string | null;
  reply_thumb?: string | null;
  created_at: string;
  read_by: string[];
  edited_at?: string | null;
};

// ---- Settings ----
export type UserSettings = {
  user_id: string;
  muted: Record<string, boolean>; // category -> muted
};

type ProfileInsert = {
  id: string;
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  university_id: string;
  email: string;
  phone?: string;
  department?: string | null;
  password_set_at?: string | null;
  avatar_path?: string | null;
  bio?: string | null;
  rating?: number;
  is_provider?: boolean;
  created_at?: string;
  is_admin?: boolean;
  suspended?: boolean;
  suspended_reason?: string | null;
  suspended_at?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
};

type VerificationInsert = {
  id?: string;
  user_id: string;
  id_card_front_path: string;
  id_card_back_path: string;
  status?: VerificationStatus;
  reviewer_notes?: string | null;
  reviewed_at?: string | null;
  created_at?: string;
};

export interface Database {
  public: {
    Tables: {
      profiles: { Row: Profile; Insert: ProfileInsert; Update: Partial<ProfileInsert>; Relationships: [] };
      verifications: { Row: Verification; Insert: VerificationInsert; Update: Partial<VerificationInsert>; Relationships: [] };
    };
    Views: { [_ in never]: never };
    Functions: {
      search_people: { Args: { q: string; max_rows?: number }; Returns: Profile[] };
      /** Student ID -> account email + status flags (search-only, no secrets). */
      login_lookup: {
        Args: { p_student_id: string };
        Returns: { email: string; active: boolean; password_set: boolean }[];
      };
      /** Phone number -> account email, for "Forgot password?". */
      forgot_lookup: {
        Args: { p_phone: string };
        Returns: { email: string; active: boolean }[];
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
}

export function displayName(p: Profile | null | undefined): string {
  if (!p) return "Member";
  return [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || "Member";
}

export function initials(p: Profile | null | undefined): string {
  if (!p) return "U";
  const a = p.first_name?.[0] ?? "";
  const b = p.last_name?.[0] ?? "";
  return (a + b).toUpperCase() || "U";
}