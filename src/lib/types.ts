export type Role = "admin" | "team" | "client";
export type ClientStatus = "onboarding" | "active" | "paused" | "archived";
export const CLIENT_STATUSES: ClientStatus[] = ["onboarding", "active", "paused", "archived"];

export type Profile = {
  id: string;
  email: string | null;
  username: string | null;
  full_name: string;
  role: Role;
  job_title: string | null;
  phone: string | null;
  avatar_url: string | null;
  locale: "ar" | "en";
  is_active: boolean;
  is_owner?: boolean;
  notify_email?: string | null;
  email_notifications?: boolean;
  created_at: string;
};

export type Client = {
  id: string;
  name: string;
  name_ar: string | null;
  industry: string | null;
  website: string | null;
  logo_url: string | null;
  brand_color: string | null;
  status: ClientStatus;
  contract_start: string | null;
  monthly_budget: number | null;
  target_results: number | null;
  target_cpr: number | null;
  target_label: string | null;
  target_result_type: string | null;
  currency: string;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  created_at: string;
  updated_at: string;
};

export type ActivityEntry = {
  id: number;
  client_id: string | null;
  actor_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  meta: Record<string, unknown>;
  visible_to_client: boolean;
  created_at: string;
  actor?: { full_name: string } | null;
  client?: { id: string; name: string; name_ar: string | null } | null;
};

/** Action result shape used with useActionState. */
export type FormState = {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Submitted values, returned on error so the form can be refilled. */
  values?: Record<string, string>;
} | null;

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------
export type PostStatus = "draft" | "pending_review" | "changes_requested" | "approved" | "published";
export const POST_STATUSES: PostStatus[] = ["draft", "pending_review", "changes_requested", "approved", "published"];

export type PostFormat = "post" | "carousel" | "reel" | "story" | "video" | "article";
export const POST_FORMATS: PostFormat[] = ["post", "carousel", "reel", "story", "video", "article"];

export type Platform = "instagram" | "facebook" | "tiktok" | "snapchat" | "x" | "linkedin" | "youtube" | "other";
export const PLATFORMS: Platform[] = ["instagram", "facebook", "tiktok", "snapchat", "x", "linkedin", "youtube", "other"];

export type Post = {
  id: string;
  client_id: string;
  title: string;
  caption: string;
  platforms: Platform[];
  format: PostFormat;
  status: PostStatus;
  scheduled_at: string | null;
  published_url: string | null;
  created_by: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PostMedia = {
  id: string;
  post_id: string;
  client_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  position: number;
  created_at: string;
  url?: string | null;
};

export type PostComment = {
  id: string;
  post_id: string;
  author_id: string | null;
  body: string;
  decision: "approved" | "changes_requested" | null;
  created_at: string;
  author?: { full_name: string; role: Role; avatar_url: string | null } | null;
};

export type FileCategory = "deliverable" | "brand" | "report" | "contract" | "other";
export const FILE_CATEGORIES: FileCategory[] = ["deliverable", "brand", "report", "contract", "other"];

export type ClientFile = {
  id: string;
  client_id: string;
  name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  category: FileCategory;
  visible_to_client: boolean;
  uploaded_by: string | null;
  uploaded_by_client?: boolean;
  created_at: string;
  url?: string | null;
};

/** Kinds of file a client may upload. */
export const CLIENT_FILE_CATEGORIES = ["brand", "report", "contract", "other"] as const satisfies readonly FileCategory[];

/** Limit enforced by the storage bucket. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export const AD_PLATFORMS = ["meta", "google", "tiktok", "snapchat", "x", "linkedin", "other"] as const;
export type AdPlatform = (typeof AD_PLATFORMS)[number];
