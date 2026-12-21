import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { Session } from "@supabase/supabase-js";
import { supabase, supabaseConfigured } from "../lib/supabase";

type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string;
  avatar_url: string | null;
};

type Post = {
  id: string;
  content: string;
  created_at: string;
  author_id: string;
  profiles?: { username: string; display_name: string | null } | null;
  likes_count: number;
  comments_count: number;
  liked_by_me: boolean;
};

type Comment = {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: string;
};

type Tab = "feed" | "discover" | "profile";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export default function HomeScreen() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<Tab>("feed");

  const [myProfile, setMyProfile] = useState<Profile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [followerCount, setFollowerCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [selectedProfile, setSelectedProfile] = useState<Profile | null>(null);
  const [publicProfilePosts, setPublicProfilePosts] = useState<{ id: string; content: string; created_at: string }[]>([]);
  const [publicFollowerCount, setPublicFollowerCount] = useState(0);
  const [publicFollowingCount, setPublicFollowingCount] = useState(0);
  const [loadingPublicProfile, setLoadingPublicProfile] = useState(false);

  const [posts, setPosts] = useState<Post[]>([]);
  const [draft, setDraft] = useState("");
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [expandedCommentsPostId, setExpandedCommentsPostId] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) setNotice(error.message);
      setSession(data.session);
      setCheckingSession(false);
    }).catch((error) => {
      if (mounted) {
        setNotice(errorMessage(error));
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

  const loadProfileData = useCallback(async () => {
    if (!session) return;
    const [profileResult, followingResult, followersResult] = await Promise.all([
      supabase.from("profiles").select("id, username, display_name, bio, avatar_url").eq("id", session.user.id).maybeSingle(),
      supabase.from("follows").select("following_id").eq("follower_id", session.user.id),
      supabase.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", session.user.id),
    ]);
    if (profileResult.error) {
      setNotice("Couldn't load your profile: " + profileResult.error.message);
      return;
    }
    if (profileResult.data) {
      const profile = profileResult.data as Profile;
      setMyProfile(profile);
      setDisplayName(profile.display_name || "");
      setUsername(profile.username || "");
      setBio(profile.bio || "");
    } else {
      setNotice("Your profile hasn't been created yet. Please contact support.");
    }
    if (followingResult.error) setNotice("Couldn't load following list: " + followingResult.error.message);
    else {
      const ids = (followingResult.data || []).map((item) => item.following_id);
      setFollowingIds(ids);
      setFollowingCount(ids.length);
    }
    if (followersResult.error) setNotice("Couldn't load follower count: " + followersResult.error.message);
    else setFollowerCount(followersResult.count || 0);
  }, [session]);

  const loadPeople = useCallback(async () => {
    if (!session) return;
    const { data, error } = await supabase
      .from("profiles")
      .select("id, username, display_name, bio, avatar_url")
      .neq("id", session.user.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) setNotice("Couldn't discover people: " + error.message);
    else setProfiles((data || []) as Profile[]);
  }, [session]);

  const loadPosts = useCallback(async () => {
    setLoadingPosts(true);
    const { data, error } = await supabase
      .from("posts")
      .select("id, content, created_at, author_id, profiles!posts_author_id_fkey(username, display_name)")
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      setNotice("Couldn't load feed: " + error.message);
      setLoadingPosts(false);
      return;
    }

    const basePosts = data || [];
    const postIds = basePosts.map((post) => post.id);
    if (postIds.length === 0) {
      setPosts([]);
      setComments([]);
      setLoadingPosts(false);
      return;
    }

    const [likesResult, commentsResult] = await Promise.all([
      supabase.from("likes").select("post_id, user_id").in("post_id", postIds),
      supabase.from("comments").select("id, post_id, author_id, content, created_at").in("post_id", postIds).order("created_at", { ascending: true }).limit(500),
    ]);

    if (likesResult.error) setNotice("Posts loaded, but likes couldn't be loaded: " + likesResult.error.message);
    if (commentsResult.error) setNotice("Posts loaded, but comments couldn't be loaded: " + commentsResult.error.message);

    const likeRows = likesResult.data || [];
    const commentRows = (commentsResult.data || []) as Comment[];
    setComments(commentRows);
    setPosts(basePosts.map((post) => ({
      ...(post as Omit<Post, "likes_count" | "comments_count" | "liked_by_me">),
      likes_count: likeRows.filter((like) => like.post_id === post.id).length,
      comments_count: commentRows.filter((comment) => comment.post_id === post.id).length,
      liked_by_me: Boolean(session?.user.id && likeRows.some((like) => like.post_id === post.id && like.user_id === session.user.id)),
    })));
    setLoadingPosts(false);
  }, [session?.user.id]);

  useEffect(() => {
    if (!session) {
      setPosts([]);
      setMyProfile(null);
      return;
    }
    void loadProfileData();
    void loadPosts();
    void loadPeople();
    const channel = supabase
      .channel("public-posts-feed")
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, () => { void loadPosts(); })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [session, loadProfileData, loadPosts, loadPeople]);

  async function authenticate() {
    setNotice("");
    if (!email.trim() || !password) {
      setNotice("Enter your email address and password.");
      return;
    }
    if (mode === "sign-up" && password.length < 6) {
      setNotice("Your password must contain at least 6 characters.");
      return;
    }
    setBusy(true);
    try {
      const result = mode === "sign-up"
        ? await supabase.auth.signUp({ email: email.trim(), password })
        : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) setNotice(result.error.message);
      else if (mode === "sign-up" && !result.data.session) {
        setNotice("Account created. Check your email for a confirmation link, then sign in.");
      } else {
        setNotice("");
      }
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile() {
    if (!session) return;
    const cleanUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
      setNotice("Username must be 3–30 characters and use only lowercase letters, numbers or underscores.");
      return;
    }
    if (displayName.trim().length > 60 || bio.length > 160) {
      setNotice("Display name is limited to 60 characters and bio to 160.");
      return;
    }
    setBusy(true);
    setNotice("");
    const { data, error } = await supabase
      .from("profiles")
      .update({ username: cleanUsername, display_name: displayName.trim(), bio: bio.trim() })
      .eq("id", session.user.id)
      .select("id, username, display_name, bio, avatar_url")
      .single();
    setBusy(false);
    if (error) setNotice(error.message.includes("duplicate") ? "That username is already taken. Try another." : error.message);
    else {
      setMyProfile(data as Profile);
      setUsername(data.username);
      setNotice("Profile saved successfully.");
    }
  }

  async function openPublicProfile(profile: Profile) {
    setSelectedProfile(profile);
    setLoadingPublicProfile(true);
    setPublicProfilePosts([]);
    const [followersResult, followingResult, postsResult] = await Promise.all([
      supabase.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", profile.id),
      supabase.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", profile.id),
      supabase.from("posts").select("id, content, created_at").eq("author_id", profile.id).order("created_at", { ascending: false }).limit(50),
    ]);
    if (followersResult.error || followingResult.error || postsResult.error) setNotice("Some profile details could not be loaded. Please try again.");
    setPublicFollowerCount(followersResult.count || 0);
    setPublicFollowingCount(followingResult.count || 0);
    setPublicProfilePosts(postsResult.data || []);
    setLoadingPublicProfile(false);
  }

  async function toggleFollow(profile: Profile) {
    if (!session || busy) return;
    const isFollowing = followingIds.includes(profile.id);
    setBusy(true);
    setNotice("");
    const result = isFollowing
      ? await supabase.from("follows").delete().eq("follower_id", session.user.id).eq("following_id", profile.id)
      : await supabase.from("follows").insert({ follower_id: session.user.id, following_id: profile.id });
    setBusy(false);
    if (result.error) setNotice(result.error.message);
    else {
      setFollowingIds((current) => isFollowing ? current.filter((id) => id !== profile.id) : [...current, profile.id]);
      setFollowingCount((count) => Math.max(0, count + (isFollowing ? -1 : 1)));
    }
  }

  async function publishPost() {
    const content = draft.trim();
    if (!content || !session || busy) return;
    setBusy(true);
    setNotice("");
    const { error } = await supabase.from("posts").insert({ content, author_id: session.user.id });
    setBusy(false);
    if (error) setNotice(error.message);
    else {
      setDraft("");
      await loadPosts();
    }
  }

  async function toggleLike(post: Post) {
    if (!session || busy) return;
    setBusy(true);
    setNotice("");
    const result = post.liked_by_me
      ? await supabase.from("likes").delete().eq("user_id", session.user.id).eq("post_id", post.id)
      : await supabase.from("likes").insert({ user_id: session.user.id, post_id: post.id });
    setBusy(false);
    if (result.error) setNotice("Couldn't update like: " + result.error.message);
    else {
      setPosts((current) => current.map((item) => item.id === post.id
        ? { ...item, liked_by_me: !post.liked_by_me, likes_count: Math.max(0, item.likes_count + (post.liked_by_me ? -1 : 1)) }
        : item));
    }
  }

  async function submitComment(postId: string) {
    if (!session || busy) return;
    const content = (commentDrafts[postId] || "").trim();
    if (!content) return;
    setBusy(true);
    setNotice("");
    const { data, error } = await supabase
      .from("comments")
      .insert({ post_id: postId, author_id: session.user.id, content })
      .select("id, post_id, author_id, content, created_at")
      .single();
    setBusy(false);
    if (error) setNotice("Couldn't add comment: " + error.message);
    else {
      setComments((current) => [...current, data as Comment]);
      setPosts((current) => current.map((item) => item.id === postId ? { ...item, comments_count: item.comments_count + 1 } : item));
      setCommentDrafts((current) => ({ ...current, [postId]: "" }));
    }
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) setNotice(error.message);
  }

  if (!supabaseConfigured) {
    return <View style={styles.center}><Text style={styles.brand}>Z</Text><Text style={styles.heading}>Your next social space.</Text><Text style={styles.body}>Supabase isn't configured. Check your local .env file and restart Expo.</Text></View>;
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
            <TextInput style={styles.input} placeholder="Email address" placeholderTextColor="#777B88" autoCapitalize="none" autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} />
            <TextInput style={styles.input} placeholder="Password" placeholderTextColor="#777B88" secureTextEntry autoCapitalize="none" value={password} onChangeText={setPassword} />
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            <Pressable style={[styles.primaryButton, busy && styles.disabled]} onPress={authenticate} disabled={busy}>
              {busy ? <ActivityIndicator color="#10120C" /> : <Text style={styles.primaryButtonText}>{mode === "sign-in" ? "Sign in" : "Create account"}</Text>}
            </Pressable>
            <Pressable onPress={() => { setMode(mode === "sign-in" ? "sign-up" : "sign-in"); setNotice(""); }} style={styles.switchMode}>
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
      <View style={styles.nav}>
        {(["feed", "discover", "profile"] as Tab[]).map((item) => (
          <Pressable key={item} onPress={() => { setTab(item); setNotice(""); }} style={[styles.navItem, tab === item && styles.navItemActive]}>
            <Text style={[styles.navText, tab === item && styles.navTextActive]}>{item === "feed" ? "Feed" : item === "discover" ? "Discover" : "Profile"}</Text>
          </Pressable>
        ))}
      </View>
      {notice ? <Pressable onPress={() => setNotice("")} style={styles.noticeBar}><Text style={styles.notice}>{notice}</Text><Text style={styles.dismiss}>×</Text></Pressable> : null}

      {selectedProfile ? (
        <ScrollView contentContainerStyle={styles.feedContent}>
          <Pressable onPress={() => setSelectedProfile(null)} style={styles.backButton}>
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>
          <View style={styles.profileCard}>
            <View style={styles.avatarXL}><Text style={styles.avatarLargeText}>{(selectedProfile.display_name || selectedProfile.username).slice(0, 1).toUpperCase()}</Text></View>
            <Text style={styles.profileName}>{selectedProfile.display_name || selectedProfile.username}</Text>
            <Text style={styles.handle}>@{selectedProfile.username}</Text>
            {selectedProfile.bio ? <Text style={styles.publicBio}>{selectedProfile.bio}</Text> : null}
            <View style={styles.stats}>
              <View style={styles.stat}><Text style={styles.statNumber}>{publicFollowerCount}</Text><Text style={styles.statLabel}>Followers</Text></View>
              <View style={styles.stat}><Text style={styles.statNumber}>{publicFollowingCount}</Text><Text style={styles.statLabel}>Following</Text></View>
            </View>
            <Pressable style={[styles.followButton, styles.publicFollowButton, followingIds.includes(selectedProfile.id) && styles.followingButton]} onPress={() => toggleFollow(selectedProfile)} disabled={busy}>
              <Text style={[styles.followButtonText, followingIds.includes(selectedProfile.id) && styles.followingButtonText]}>{followingIds.includes(selectedProfile.id) ? "Following" : "Follow"}</Text>
            </Pressable>
          </View>
          <Text style={styles.sectionTitle}>Posts</Text>
          {loadingPublicProfile ? <ActivityIndicator color="#B6FF5C" /> : publicProfilePosts.length ? publicProfilePosts.map((post) => (
            <View key={post.id} style={styles.post}><Text style={styles.timestamp}>{new Date(post.created_at).toLocaleDateString()}</Text><Text style={styles.postContent}>{post.content}</Text></View>
          )) : <Text style={styles.empty}>No posts yet.</Text>}
        </ScrollView>
      ) : tab === "feed" ? (
        <FlatList
          data={posts}
          keyExtractor={(item) => item.id}
          onRefresh={loadPosts}
          refreshing={loadingPosts}
          contentContainerStyle={styles.feedContent}
          ListHeaderComponent={
            <View style={styles.composer}>
              <Text style={styles.sectionTitle}>Your world. Your voice.</Text>
              <TextInput style={styles.composerInput} placeholder="What's happening?" placeholderTextColor="#777B88" multiline maxLength={500} value={draft} onChangeText={setDraft} />
              <View style={styles.composerFooter}>
                <Text style={styles.counter}>{draft.length}/500</Text>
                <Pressable style={[styles.primaryButton, styles.postButton, (!draft.trim() || busy) && styles.disabled]} onPress={publishPost} disabled={!draft.trim() || busy}>
                  {busy ? <ActivityIndicator color="#10120C" /> : <Text style={styles.primaryButtonText}>Post</Text>}
                </Pressable>
              </View>
            </View>
          }
          ListEmptyComponent={<Text style={styles.empty}>{loadingPosts ? "Loading your feed…" : "It's quiet here. Start the conversation."}</Text>}
          renderItem={({ item }) => (
            <View style={styles.post}>
              <View style={styles.postMeta}>
                <Text style={styles.avatar}>{(item.profiles?.display_name || item.profiles?.username || "Z").slice(0, 1).toUpperCase()}</Text>
                <Pressable style={styles.postAuthor} onPress={() => {
                  const author = profiles.find((profile) => profile.id === item.author_id);
                  if (author) void openPublicProfile(author);
                }}>
                  <Text style={styles.authorName}>{item.profiles?.display_name || "Z member"}</Text>
                  <Text style={styles.handle}>@{item.profiles?.username || "member"}</Text>
                </Pressable>
                <Text style={styles.timestamp}>{new Date(item.created_at).toLocaleDateString()}</Text>
              </View>
              <Text style={styles.postContent}>{item.content}</Text>
              <View style={styles.postActions}>
                <Pressable onPress={() => toggleLike(item)} disabled={busy} style={styles.postAction}>
                  <Text style={[styles.postActionText, item.liked_by_me && styles.likedText]}>{item.liked_by_me ? "♥ Liked" : "♡ Like"} · {item.likes_count}</Text>
                </Pressable>
                <Pressable
                  onPress={() => setExpandedCommentsPostId((current) => current === item.id ? null : item.id)}
                  style={styles.postAction}
                >
                  <Text style={styles.postActionText}>Comment · {item.comments_count}</Text>
                </Pressable>
              </View>
              {expandedCommentsPostId === item.id ? (
                <View style={styles.commentsPanel}>
                  {comments.filter((comment) => comment.post_id === item.id).map((comment) => (
                    <View key={comment.id} style={styles.commentItem}>
                      <Text style={styles.commentAuthor}>Z member</Text>
                      <Text style={styles.commentContent}>{comment.content}</Text>
                    </View>
                  ))}
                  {comments.every((comment) => comment.post_id !== item.id) ? (
                    <Text style={styles.noComments}>Be the first to comment.</Text>
                  ) : null}
                  <View style={styles.commentComposer}>
                    <TextInput
                      style={styles.commentInput}
                      placeholder="Write a comment…"
                      placeholderTextColor="#777B88"
                      value={commentDrafts[item.id] || ""}
                      onChangeText={(value) => setCommentDrafts((current) => ({ ...current, [item.id]: value }))}
                      maxLength={1000}
                    />
                    <Pressable
                      style={[styles.commentButton, (!(commentDrafts[item.id] || "").trim() || busy) && styles.disabled]}
                      onPress={() => submitComment(item.id)}
                      disabled={!(commentDrafts[item.id] || "").trim() || busy}
                    >
                      <Text style={styles.commentButtonText}>Send</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </View>
          )}
        />
      ) : tab === "discover" ? (
        <FlatList
          data={profiles}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.feedContent}
          onRefresh={loadPeople}
          refreshing={false}
          ListHeaderComponent={<View style={styles.pageIntro}><Text style={styles.sectionTitle}>Find your people.</Text><Text style={styles.muted}>Discover members and build your network.</Text></View>}
          ListEmptyComponent={<Text style={styles.empty}>No other members yet. Invite someone to join Z.</Text>}
          renderItem={({ item }) => (
            <View style={styles.personCard}>
              <View style={styles.avatarLarge}><Text style={styles.avatarLargeText}>{(item.display_name || item.username).slice(0, 1).toUpperCase()}</Text></View>
              <Pressable style={styles.personInfo} onPress={() => void openPublicProfile(item)}>
                <Text style={styles.authorName}>{item.display_name || item.username}</Text>
                <Text style={styles.handle}>@{item.username}</Text>
                {item.bio ? <Text style={styles.personBio}>{item.bio}</Text> : null}
              </Pressable>
              <Pressable style={[styles.followButton, followingIds.includes(item.id) && styles.followingButton]} onPress={() => toggleFollow(item)} disabled={busy}>
                <Text style={[styles.followButtonText, followingIds.includes(item.id) && styles.followingButtonText]}>{followingIds.includes(item.id) ? "Following" : "Follow"}</Text>
              </Pressable>
            </View>
          )}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.feedContent} keyboardShouldPersistTaps="handled">
          <View style={styles.profileCard}>
            <View style={styles.avatarXL}><Text style={styles.avatarLargeText}>{(myProfile?.display_name || myProfile?.username || "Z").slice(0, 1).toUpperCase()}</Text></View>
            <Text style={styles.profileName}>{myProfile?.display_name || "Your profile"}</Text>
            <Text style={styles.handle}>@{myProfile?.username || "loading"}</Text>
            <View style={styles.stats}>
              <View style={styles.stat}><Text style={styles.statNumber}>{followerCount}</Text><Text style={styles.statLabel}>Followers</Text></View>
              <View style={styles.stat}><Text style={styles.statNumber}>{followingCount}</Text><Text style={styles.statLabel}>Following</Text></View>
            </View>
          </View>
          <View style={styles.composer}>
            <Text style={styles.sectionTitle}>Edit your profile</Text>
            <Text style={styles.fieldLabel}>Display name</Text>
            <TextInput style={styles.input} placeholder="How should people know you?" placeholderTextColor="#777B88" value={displayName} onChangeText={setDisplayName} maxLength={60} />
            <Text style={styles.fieldLabel}>Username</Text>
            <TextInput style={styles.input} placeholder="your_username" placeholderTextColor="#777B88" autoCapitalize="none" value={username} onChangeText={setUsername} maxLength={30} />
            <Text style={styles.fieldLabel}>Bio · {bio.length}/160</Text>
            <TextInput style={[styles.input, styles.bioInput]} placeholder="A little about you…" placeholderTextColor="#777B88" value={bio} onChangeText={setBio} maxLength={160} multiline />
            <Pressable style={[styles.primaryButton, busy && styles.disabled]} onPress={saveProfile} disabled={busy}>
              {busy ? <ActivityIndicator color="#10120C" /> : <Text style={styles.primaryButtonText}>Save profile</Text>}
            </Pressable>
          </View>
        </ScrollView>
      )}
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
  body: { color: "#A1A5B1", fontSize: 15, lineHeight: 23, marginTop: 10, maxWidth: 360 },
  panel: { backgroundColor: "#11131A", borderColor: "#242733", borderWidth: 1, borderRadius: 20, padding: 20, marginTop: 34 },
  panelTitle: { color: "#F4F5F7", fontSize: 20, fontWeight: "700", marginBottom: 18 },
  input: { backgroundColor: "#090B10", borderColor: "#292D39", borderWidth: 1, borderRadius: 12, color: "#F4F5F7", padding: 15, marginBottom: 12, fontSize: 15 },
  primaryButton: { backgroundColor: "#B6FF5C", borderRadius: 12, paddingVertical: 14, paddingHorizontal: 20, alignItems: "center", justifyContent: "center", minHeight: 48 },
  primaryButtonText: { color: "#10120C", fontWeight: "800", fontSize: 15 },
  disabled: { opacity: 0.5 },
  switchMode: { paddingVertical: 16, alignItems: "center" },
  switchText: { color: "#B6FF5C", fontSize: 14, fontWeight: "600" },
  footnote: { color: "#777B88", textAlign: "center", marginTop: 24, fontSize: 12 },
  notice: { color: "#FFD18A", fontSize: 13, lineHeight: 19, flex: 1 },
  noticeBar: { marginHorizontal: 18, marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: "#292316", flexDirection: "row", alignItems: "center", gap: 8 },
  dismiss: { color: "#FFD18A", fontSize: 20 },
  header: { height: 70, paddingHorizontal: 22, borderBottomWidth: 1, borderBottomColor: "#20232D", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerLabel: { color: "#858A98", fontSize: 10, fontWeight: "800", letterSpacing: 2 },
  signOut: { color: "#B6FF5C", fontWeight: "600" },
  nav: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#20232D", paddingHorizontal: 18 },
  navItem: { paddingVertical: 14, paddingHorizontal: 18, borderBottomWidth: 2, borderBottomColor: "transparent" },
  navItemActive: { borderBottomColor: "#B6FF5C" },
  navText: { color: "#858A98", fontWeight: "700" },
  navTextActive: { color: "#B6FF5C" },
  feedContent: { width: "100%", maxWidth: 720, alignSelf: "center", padding: 18, paddingBottom: 60 },
  composer: { backgroundColor: "#11131A", borderWidth: 1, borderColor: "#242733", borderRadius: 18, padding: 18, marginBottom: 18 },
  sectionTitle: { color: "#F4F5F7", fontSize: 20, fontWeight: "800", marginBottom: 8 },
  muted: { color: "#858A98", fontSize: 14 },
  pageIntro: { marginBottom: 18 },
  composerInput: { minHeight: 92, color: "#F4F5F7", fontSize: 16, textAlignVertical: "top", paddingVertical: 12 },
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
  postContent: { color: "#E6E8ED", fontSize: 15, lineHeight: 23, marginTop: 16 },
  postActions: { flexDirection: "row", gap: 24, borderTopWidth: 1, borderTopColor: "#242733", marginTop: 16, paddingTop: 12 },
  postAction: { paddingVertical: 4 },
  postActionText: { color: "#A1A5B1", fontSize: 13, fontWeight: "700" },
  likedText: { color: "#B6FF5C" },
  commentsPanel: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#242733" },
  commentItem: { backgroundColor: "#090B10", borderRadius: 10, padding: 10, marginBottom: 8 },
  commentAuthor: { color: "#B6FF5C", fontSize: 11, fontWeight: "800", marginBottom: 4 },
  commentContent: { color: "#E6E8ED", fontSize: 13, lineHeight: 19 },
  noComments: { color: "#777B88", fontSize: 12, paddingVertical: 8 },
  commentComposer: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  commentInput: { flex: 1, minHeight: 42, backgroundColor: "#090B10", borderColor: "#292D39", borderWidth: 1, borderRadius: 10, color: "#F4F5F7", paddingHorizontal: 12, paddingVertical: 9, fontSize: 13 },
  commentButton: { backgroundColor: "#B6FF5C", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12 },
  commentButtonText: { color: "#10120C", fontSize: 12, fontWeight: "800" },
  personCard: { backgroundColor: "#11131A", borderWidth: 1, borderColor: "#242733", borderRadius: 16, padding: 14, marginBottom: 10, flexDirection: "row", alignItems: "center", gap: 12 },
  avatarLarge: { width: 46, height: 46, borderRadius: 23, backgroundColor: "#252B1D", alignItems: "center", justifyContent: "center" },
  avatarLargeText: { color: "#B6FF5C", fontSize: 19, fontWeight: "900" },
  personInfo: { flex: 1 },
  personBio: { color: "#A1A5B1", fontSize: 12, marginTop: 5 },
  followButton: { backgroundColor: "#B6FF5C", paddingHorizontal: 15, paddingVertical: 9, borderRadius: 10 },
  followingButton: { backgroundColor: "#20232D", borderWidth: 1, borderColor: "#3A3E4B" },
  followButtonText: { color: "#10120C", fontWeight: "800", fontSize: 12 },
  followingButtonText: { color: "#E6E8ED" },
  profileCard: { alignItems: "center", backgroundColor: "#11131A", borderWidth: 1, borderColor: "#242733", borderRadius: 18, padding: 24, marginBottom: 18 },
  backButton: { alignSelf: "flex-start", paddingVertical: 10, paddingHorizontal: 4, marginBottom: 10 },
  backButtonText: { color: "#B6FF5C", fontWeight: "700", fontSize: 14 },
  publicBio: { color: "#A1A5B1", fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 12, maxWidth: 480 },
  publicFollowButton: { marginTop: 20, minWidth: 120, alignItems: "center" },
  avatarXL: { width: 76, height: 76, borderRadius: 38, backgroundColor: "#252B1D", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  profileName: { color: "#F4F5F7", fontSize: 21, fontWeight: "800" },
  stats: { flexDirection: "row", gap: 42, marginTop: 20 },
  stat: { alignItems: "center" },
  statNumber: { color: "#F4F5F7", fontSize: 20, fontWeight: "800" },
  statLabel: { color: "#858A98", fontSize: 12, marginTop: 3 },
  fieldLabel: { color: "#A1A5B1", fontSize: 12, fontWeight: "700", marginBottom: 7, marginTop: 8 },
  bioInput: { minHeight: 90, textAlignVertical: "top" },
});
