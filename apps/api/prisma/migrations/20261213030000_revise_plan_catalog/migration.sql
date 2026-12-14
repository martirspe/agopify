ALTER TABLE "ChatPack" ADD COLUMN "aiReplies" INTEGER NOT NULL DEFAULT 0;
UPDATE "ChatPack" SET "aiReplies" = "chats" * 15;
ALTER TABLE "ChatPack" ALTER COLUMN "aiReplies" DROP DEFAULT;
