import { supabase } from "@/integrations/supabase/client";

/** Indica si el usuario actual puede utilizar las funciones de IA. */
export async function hasAiAccess() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;

  const [admin, access] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle(),
    supabase.from("access_requests").select("status,can_use_ai").eq("user_id", user.id).maybeSingle(),
  ]);

  return Boolean(admin.data) || access.data?.status === "approved" && access.data.can_use_ai === true;
}
