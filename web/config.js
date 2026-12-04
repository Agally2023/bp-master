// Public configuration (safe to publish: the publishable key only identifies the project; access is enforced by row level security + MFA).
window.BPM_CONFIG = {
  SUPABASE_URL: 'https://gtokqbahkdjwyasagosi.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_9CQAwg_g5Ljl7tlximwxKQ_n9oYwisL',
  REPORT_API_URL: 'https://bp-master-report.onrender.com/report',   // PPT service (Render Blueprint: render.yaml)
  // After registering the Entra app (Data entry > Sync setup), so every device syncs from SharePoint without setup
  msClientId: 'f28c7af3-8ff1-460c-802a-5411150e42d1', msTenant: '49b1f826-dbb3-44ff-989c-704d6084d1fd',
  msFolder: 'https://victoryfarmsltd.sharepoint.com/sites/AquaData/Shared%20Documents/Hatchery%20Department/1.%20Hatchery%20Masterfile',
  IDLE_LOGOUT_MINUTES: 15,
  MFA_REQUIRED: false,           // two-step verification is OFF for now; set true (and run supabase/mfa_on.sql) to re-enable
};
