import { createClient } from '@supabase/supabase-js';

const SB_URL = import.meta.env.VITE_SUPABASE_URL || 'https://lkltfigaylemgsehkkdg.supabase.co';
const SB_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxrbHRmaWdheWxlbWdzZWhra2RnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTgwMDM2NzksImV4cCI6MjA3MzU3OTY3OX0.75jPhekoPJfsoeaTPSApbGVhq75ObzdYvYAXT_CBUak';

// 기존 대덕밸리 운영 스키마(`pingpong`)와 100% 분리된 `pingpong_v2` 스키마 전용 클라이언트
export const sbV2 = createClient(SB_URL, SB_ANON_KEY, {
  db: { schema: 'pingpong_v2' },
  realtime: { params: { eventsPerSecond: 20 } },
});

export async function checkV2Connection(): Promise<{ connected: boolean; tourneyCount: number }> {
  try {
    const { data, error } = await sbV2.from('tournaments').select('id').limit(20);
    if (error) return { connected: false, tourneyCount: 0 };
    return { connected: true, tourneyCount: data?.length ?? 0 };
  } catch {
    return { connected: false, tourneyCount: 0 };
  }
}
