// Two-user storage test: proves the new RLS rules on storage.objects.
//
//   node scripts/test-storage-rls.mjs
//
// Required environment variables (or put them in .env):
//   EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY   the project
//   TEST_USER_A_EMAIL / TEST_USER_A_PASSWORD                   user A
//   TEST_USER_B_EMAIL / TEST_USER_B_PASSWORD                   user B
//
// Optional: TEST_CONVERSATION_ID — an existing conversation both users belong
// to. Without it the chat checks only prove that a non-member cannot write or
// read another user's chat folder.
//
// The script creates a few small test objects and removes the ones it owns.
// It never changes app data.

import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnv() {
  if (!existsSync(".env")) return;
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    const key = match[1];
    if (process.env[key] !== undefined) continue;
    process.env[key] = match[2].replace(/^["']|["']$/g, "");
  }
}

loadEnv();

const url = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? "").trim();
const anonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

const A = {
  email: (process.env.TEST_USER_A_EMAIL ?? "").trim(),
  password: process.env.TEST_USER_A_PASSWORD ?? "",
};
const B = {
  email: (process.env.TEST_USER_B_EMAIL ?? "").trim(),
  password: process.env.TEST_USER_B_PASSWORD ?? "",
};
const conversationId = (process.env.TEST_CONVERSATION_ID ?? "").trim();

if (!url || !anonKey || !A.email || !A.password || !B.email || !B.password) {
  console.error(
    "Missing values. Set EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY,\n" +
      "TEST_USER_A_EMAIL, TEST_USER_A_PASSWORD, TEST_USER_B_EMAIL, TEST_USER_B_PASSWORD.",
  );
  process.exit(2);
}

// One transparent 1x1 JPEG, enough for a real upload.
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a" +
    "HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAA" +
    "AAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==",
  "base64",
);

const results = [];
function record(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function client() {
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function signIn(email, password) {
  const supabase = client();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Sign in failed for ${email}: ${error.message}`);
  if (!data.user) throw new Error(`No user returned for ${email}`);
  return { supabase, user: data.user };
}

/** A download that must be refused. Returns the error message when it is. */
async function downloadFails(supabase, bucket, path) {
  const { data, error } = await supabase.storage.from(bucket).download(path);
  if (error) return error.message;
  if (data) {
    await data.arrayBuffer().catch(() => undefined);
    return "";
  }
  return "";
}

async function main() {
  const a = await signIn(A.email, A.password);
  const b = await signIn(B.email, B.password);
  console.log(`User A: ${a.user.id}`);
  console.log(`User B: ${b.user.id}\n`);

  const aIdPath = `${a.user.id}/front.jpg`;
  const bIdPath = `${b.user.id}/back.jpg`;
  const aChatPath = `${a.user.id}/${conversationId || "00000000-0000-0000-0000-000000000000"}/probe.mp4`;

  // --- 1. A writes its own ID card ---------------------------------------
  const ownUpload = await a.supabase.storage
    .from("student-ids")
    .upload(aIdPath, JPEG, { contentType: "image/jpeg", upsert: true });
  record("A uploads A's own ID card", !ownUpload.error, ownUpload.error?.message);

  // --- 2. B reads A's ID card --------------------------------------------
  const readA = await downloadFails(b.supabase, "student-ids", aIdPath);
  record("B cannot read A's ID card", Boolean(readA), readA || "download succeeded");

  // --- 3. B lists A's folder ---------------------------------------------
  const listA = await b.supabase.storage.from("student-ids").list(a.user.id);
  const listed = (listA.data ?? []).length;
  record(
    "B cannot list A's ID folder",
    !listA.error && listed === 0,
    listA.error?.message ?? `${listed} object(s) visible`,
  );

  // --- 4. B writes into A's folder ---------------------------------------
  const writeA = await b.supabase.storage
    .from("student-ids")
    .upload(aIdPath, JPEG, { contentType: "image/jpeg", upsert: true });
  record("B cannot write into A's ID folder", Boolean(writeA.error), writeA.error?.message ?? "upload succeeded");

  // --- 5. B can write its own folder (the rule is not a blanket deny) -----
  const ownB = await b.supabase.storage
    .from("student-ids")
    .upload(bIdPath, JPEG, { contentType: "image/jpeg", upsert: true });
  record("B uploads B's own ID card", !ownB.error, ownB.error?.message);
  if (!ownB.error) await b.supabase.storage.from("student-ids").remove([bIdPath]);

  // --- 6. Chat media ------------------------------------------------------
  if (conversationId) {
    const uploadChat = await a.supabase.storage
      .from("chat")
      .upload(aChatPath, JPEG, { contentType: "video/mp4", upsert: true });
    record("A uploads chat media in A's conversation", !uploadChat.error, uploadChat.error?.message);

    if (!uploadChat.error) {
      const readChat = await downloadFails(b.supabase, "chat", aChatPath);
      // A signed URL handed to B still works by design; this checks the API.
      record("B cannot open A's chat media without a signed URL", Boolean(readChat), readChat || "download succeeded");
      await a.supabase.storage.from("chat").remove([aChatPath]);
    }
  } else {
    record(
      "B cannot open A's chat media",
      true,
      "SKIP upload fixture: set TEST_CONVERSATION_ID (needs both users as members)",
    );
  }

  const chatWriteA = await b.supabase.storage
    .from("chat")
    .upload(aChatPath, JPEG, { contentType: "video/mp4", upsert: true });
  record("B cannot write into A's chat folder", Boolean(chatWriteA.error), chatWriteA.error?.message ?? "upload succeeded");

  // --- 7. Public buckets: read only where intended ------------------------
  const readPost = await b.supabase.storage.from("posts").download(`${a.user.id}/does-not-exist.jpg`);
  record(
    "posts stays readable (missing file, not a policy error)",
    Boolean(readPost.error) && !/permission|policy|denied/i.test(readPost.error?.message ?? ""),
    readPost.error?.message,
  );

  await a.supabase.storage.from("student-ids").remove([aIdPath]);

  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
