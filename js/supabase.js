// Supabase接続設定

const SUPABASE_URL = "https://gntedyfhzwfzqzoeuopr.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_jQAc3NyMWGNT98nnFXXt4g_qqwAZWnB";

window.supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);

console.log("Supabase接続設定完了！");