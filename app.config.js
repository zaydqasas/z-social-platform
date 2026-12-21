const appJson = require("./app.json");

module.exports = ({ config }) => {
  const base = config || appJson.expo;
  return {
    ...base,
    extra: {
      ...(base.extra || {}),
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || "",
      supabaseAnonKey:
        process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
        process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        "",
    },
  };
};
