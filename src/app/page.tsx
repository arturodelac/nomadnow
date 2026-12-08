import { NomadApp } from "@/components/NomadApp";
import { SetupNotice } from "@/components/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export default function HomePage() {
  if (!isSupabaseConfigured()) {
    return <SetupNotice />;
  }

  return <NomadApp />;
}
