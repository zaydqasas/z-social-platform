import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { Session } from "@supabase/supabase-js";
import { supabase, supabaseConfigured } from "../lib/supabase";

type Post = {
  id: string;
  content: string;
  created_at: string;
  author_id: string;
  profiles?: { username: string; display_name: string | null } | null;
};

function messageFor(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export default function HomeScreen() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [draft, setDraft] = useState("");
  const [loadingPosts, setLoadingPosts] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSession(data.session);
        setCheckingSession(false);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const loadPosts = useCallback(async () => {
    setLoadingPosts(true);
    const { data, error } = await supabase
      .from("posts")
      .select("id, content, created_at, author_id, profiles(username, display_name)")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) Alert.alert("Couldn't load feed", error.message);
    else setPosts((data || []) as Post[]);
    setLoadingPosts(false);
  }, []);

  useEffect(() => {
    if (!session) {
      setPosts([]);
      return;
    }
    loadPosts();
    const channel = supabase
      .channel("public-posts-feed")
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, () => loadPosts())
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [session, loadPosts]);

  async function authenticate() {
    if (!email.trim() || !password) {
      Alert.alert("Missing information", "Enter your email address and password.");
      return;
    }
    setBusy(true);
    const result = mode === "sign-up"
      ? await supabase.auth.signUp({ email: email.trim(), password })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (result.error) Alert.alert("Authentication failed", result.error.message);
    else if (mode === "sign-up" && !result.data.session) {
      Alert.alert("Check your email", "Supabase may require you to confirm your email before signing in.");
    }
  }

  async function publishPost() {
    const content = draft.trim();
    if (!content || !session) return;
    if (content.length > 500) {
      Alert.alert("Post too long", "Posts can contain up to 500 characters.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("posts").insert({ content, author_id: session.user.id });
    setBusy(false);
    if (error) Alert.alert("Couldn't publish", error.message);
    else {
      setDraft("");
      await loadPosts();
    }
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) Alert.alert("Couldn't sign out", error.message);
  }

  if (!supabaseConfigured) {
    return (
      <View style={styles.center}>
        <Text style={styles.brand}>Z</Text>
        <Text style={styles.heading}>Your next social space.</Text>
        <Text style={styles.body}>Supabase isn't configured yet. Copy .env.example to .env and add your project URL and publishable key, then restart Expo.</Text>
      </View>
    );
  }

  if (checkingSession) {
    return <View style={styles.center}><ActivityIndicator color="#B6FF5C" size="large" /></View>;
  }

  if (!session) {
    return (
      <KeyboardAvoidingView style={styles.authScreen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.authContent}>
          <Text style={styles.brand}>Z</Text>
          <Text style={styles.heading}>A new space to be social.</Text>
          <Text style={styles.body}>Ideas, people and culture — connected.</Text>
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>{mode === "sign-in" ? "Welcome back" : "Create your account"}</Text>
            <TextInput
              style={styles.input}
              placeholder="Email address"
              placeholderTextColor="#777B88"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor="#777B88"
              secureTextEntry
              autoCapitalize="none"
              value={password}
              onChangeText={setPassword}
            />
            <Pressable style={[styles.primaryButton, busy && styles.disabled]} onPress={authenticate} disabled={busy}>
              {busy ? <ActivityIndicator color="#10120C" /> : <Text style={styles.primaryButtonText}>{mode === "sign-in" ? "Sign in" : "Create account"}</Text>}
            </Pressable>
            <Pressable onPress={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")} style={styles.switchMode}>
              <Text style={styles.switchText}>{mode === "sign-in" ? "New to Z? Create an account" : "Already have an account? Sign in"}</Text>
            </Pressable>
          </View>
          <Text style={styles.footnote}>Early access foundation · More features are on the way</Text>
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.brandSmall}>Z</Text>
        <Text style={styles.headerLabel}>THE SOCIAL SPACE</Text>
        <Pressable onPress={signOut}><Text style={styles.signOut}>Sign out</Text></Pressable>
      </View>
      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        onRefresh={loadPosts}
        refreshing={loadingPosts}
        contentContainerStyle={styles.feedContent}
        ListHeaderComponent={
          <View style={styles.composer}>
            <Text style={styles.sectionTitle}>Your world. Your voice.</Text>
            <TextInput
              style={styles.composerInput}
              placeholder="What's happening?"
              placeholderTextColor="#777B88"
              multiline
              maxLength={500}
              value={draft}
              onChangeText={setDraft}
            />
            <View style={styles.composerFooter}>
              <Text style={styles.counter}>{draft.length}/500</Text>
              <Pressable style={[styles.primaryButton, styles.postButton, (!draft.trim() || busy) && styles.disabled]} onPress={publishPost} disabled={!draft.trim() || busy}>
                <Text style={styles.primaryButtonText}>Post</Text>
              </Pressable>
            </View>
          </View>
        }
        ListEmptyComponent={<Text style={styles.empty}>{loadingPosts ? "Loading your feed…" : "It's quiet here. Start the conversation."}</Text>}
        renderItem={({ item }) => (
          <View style={styles.post}>
            <View style={styles.postMeta}>
              <Text style={styles.avatar}>{(item.profiles?.display_name || item.profiles?.username || "Z").slice(0, 1).toUpperCase()}</Text>
              <View style={styles.postAuthor}>
                <Text style={styles.authorName}>{item.profiles?.display_name || "Z member"}</Text>
                <Text style={styles.handle}>@{item.profiles?.username || "member"}</Text>
              </View>
              <Text style={styles.timestamp}>{new Date(item.created_at).toLocaleDateString()}</Text>
            </View>
            <Text style={styles.postContent}>{item.content}</Text>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#08090D" },
  center: { flex: 1, backgroundColor: "#08090D", alignItems: "center", justifyContent: "center", padding: 32 },
  authScreen: { flex: 1, backgroundColor: "#08090D", justifyContent: "center", padding: 24 },
  authContent: { width: "100%", maxWidth: 460, alignSelf: "center" },
  brand: { color: "#B6FF5C", fontSize: 76, fontWeight: "900", letterSpacing: -8 },
  brandSmall: { color: "#B6FF5C", fontSize: 34, fontWeight: "900", letterSpacing: -4 },
  heading: { color: "#F4F5F7", fontSize: 28, fontWeight: "800", marginTop: 10 },
  body: { color: "#A1A5B1", fontSize: 15, lineHeight: 23, marginTop: 10, maxWidth: 360, textAlign: "center" },
  panel: { backgroundColor: "#11131A", borderColor: "#242733", borderWidth: 1, borderRadius: 20, padding: 20, marginTop: 34 },
  panelTitle: { color: "#F4F5F7", fontSize: 20, fontWeight: "700", marginBottom: 18 },
  input: { backgroundColor: "#090B10", borderColor: "#292D39", borderWidth: 1, borderRadius: 12, color: "#F4F5F7", padding: 15, marginBottom: 12, fontSize: 15 },
  primaryButton: { backgroundColor: "#B6FF5C", borderRadius: 12, paddingVertical: 14, paddingHorizontal: 20, alignItems: "center", justifyContent: "center", minHeight: 48 },
  primaryButtonText: { color: "#10120C", fontWeight: "800", fontSize: 15 },
  disabled: { opacity: 0.5 },
  switchMode: { paddingVertical: 16, alignItems: "center" },
  switchText: { color: "#B6FF5C", fontSize: 14, fontWeight: "600" },
  footnote: { color: "#777B88", textAlign: "center", marginTop: 24, fontSize: 12 },
  header: { height: 70, paddingHorizontal: 22, borderBottomWidth: 1, borderBottomColor: "#20232D", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerLabel: { color: "#858A98", fontSize: 10, fontWeight: "800", letterSpacing: 2 },
  signOut: { color: "#B6FF5C", fontWeight: "600" },
  feedContent: { width: "100%", maxWidth: 720, alignSelf: "center", padding: 18, paddingBottom: 60 },
  composer: { backgroundColor: "#11131A", borderWidth: 1, borderColor: "#242733", borderRadius: 18, padding: 18, marginBottom: 18 },
  sectionTitle: { color: "#F4F5F7", fontSize: 20, fontWeight: "800", marginBottom: 14 },
  composerInput: { minHeight: 92, color: "#F4F5F7", fontSize: 16, textAlignVertical: "top" },
  composerFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  counter: { color: "#777B88", fontSize: 12 },
  postButton: { minWidth: 90, minHeight: 40, paddingVertical: 10 },
  empty: { color: "#858A98", textAlign: "center", padding: 32 },
  post: { backgroundColor: "#11131A", borderWidth: 1, borderColor: "#242733", borderRadius: 18, padding: 18, marginBottom: 12 },
  postMeta: { flexDirection: "row", alignItems: "center" },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#252B1D", color: "#B6FF5C", textAlign: "center", textAlignVertical: "center", overflow: "hidden", fontWeight: "800", paddingTop: 8 },
  postAuthor: { marginLeft: 10, flex: 1 },
  authorName: { color: "#F4F5F7", fontWeight: "700" },
  handle: { color: "#858A98", fontSize: 12, marginTop: 2 },
  timestamp: { color: "#777B88", fontSize: 11 },
  postContent: { color: "#E6E8ED", fontSize: 15, lineHeight: 23, marginTop: 16 }
});
