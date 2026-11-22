// Supabase connection settings.
// Find both values in Supabase Dashboard → Project Settings → API.
// The "anon public" key is meant to be used in the browser; the database rules (RLS) protect your data.
// NEVER put the "service_role" key here.
window.APP_CONFIG = {
  supabaseUrl: 'https://mcemuburtglarujdhtox.supabase.co',        // e.g. https://abcdefgh.supabase.co
  supabaseAnonKey: 'sb_publishable_MbloMXIK9iBUqTrE6Au5CQ_Y6l51Tf9',
  // Shown in the footer of the landing page. Leave empty ('') to hide it.
  youtubeChannelUrl: 'https://www.youtube.com/channel/UCtFDlYuwRmWHDeruHO81uow',

  // Paddle checkout. All three values are safe to publish (the client-side token only opens checkouts).
  // Paddle → Developer tools → Authentication → Client-side tokens  (sandbox tokens start with "test_")
  // Paddle → Catalog → Products → your product → Prices            (price IDs start with "pri_")
  // When you go live, change environment to 'production' and use the live token and live price IDs.
  paddle: {
    environment: 'sandbox',
    clientToken: 'test_699f0452f10004cf3eee4653702',
    priceMonthly: 'pri_01m80nfm6x6029cyax9xdaqzpr',    // $9.80 every month
    priceQuarterly: 'pri_01m80nmfqhf0r5pshjprn0apc0',  // $27 every 3 months
    priceYearly: 'pri_01m80nn47zzc6fgbgx5ve4xvaz'      // $98 every year
  }
};
