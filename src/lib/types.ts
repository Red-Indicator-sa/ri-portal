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
