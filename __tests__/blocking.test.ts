import AsyncStorage from "@react-native-async-storage/async-storage";
import { demoBackend, DEMO_MEMBERS } from "@/lib/demoBackend";

const A = DEMO_MEMBERS[0].id;
const B = DEMO_MEMBERS[1].id;

beforeEach(async () => {
  await AsyncStorage.clear();
  await demoBackend.ensureSeeded();
});

describe("blocking", () => {
  it("lists blocks in both directions for the involved users only", async () => {
    await demoBackend.blockUser(A, B);
    const forA = await demoBackend.listBlocks(A);
    const forB = await demoBackend.listBlocks(B);
    const forOthers = await demoBackend.listBlocks(DEMO_MEMBERS[2].id);
    expect(forA).toEqual([expect.objectContaining({ blocker_id: A, blocked_id: B })]);
    expect(forB).toHaveLength(1);
    expect(forOthers).toHaveLength(0);
  });

  it("is idempotent", async () => {
    await demoBackend.blockUser(A, B);
    await demoBackend.blockUser(A, B);
    expect(await demoBackend.listBlocks(A)).toHaveLength(1);
  });

  it("stops new chats and messages in either direction", async () => {
    const conv = await demoBackend.startConversation(A, B);
    await demoBackend.blockUser(A, B);

    await expect(demoBackend.startConversation(A, B)).rejects.toThrow("blocked");
    await expect(demoBackend.startConversation(B, A)).rejects.toThrow("blocked");
    await expect(demoBackend.sendMessage(A, conv, "hello", null)).rejects.toThrow("blocked");
    await expect(demoBackend.sendMessage(B, conv, "hello", null)).rejects.toThrow("blocked");
  });

  it("lets messaging resume after unblocking", async () => {
    const conv = await demoBackend.startConversation(A, B);
    await demoBackend.blockUser(A, B);
    await demoBackend.unblockUser(A, B);

    await expect(demoBackend.startConversation(A, B)).resolves.toBe(conv);
    const msg = await demoBackend.sendMessage(A, conv, "we are good again", null);
    expect(msg.text).toBe("we are good again");
  });

  it("ignores self-blocks", async () => {
    await demoBackend.blockUser(A, A);
    expect(await demoBackend.listBlocks(A)).toHaveLength(0);
  });
});
