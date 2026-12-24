import { GridFSBucket } from "mongodb";
import type { Db, ObjectId } from "mongodb";
import { getPreviousDateKey } from "@/lib/cbt-paper-scheduling";

type StoredPracticePaper = {
  _id: string;
  title?: string;
  scheduledAttemptDate: string;
  attemptStartedOn?: string;
  imageFileId?: ObjectId;
};

type StoredPaperNotification = {
  _id: string;
  paperId: string;
  paperTitle: string;
  scheduledAttemptDate: string;
  deletedAt: string;
  reason: string;
  readAt?: string;
};

export async function removeExpiredPracticePapers(database: Db, today: string) {
  const expiredBeforeDate = getPreviousDateKey(today);
  const collection =
    database.collection<StoredPracticePaper>("cbt-papers");
  const notifications =
    database.collection<StoredPaperNotification>("cbt-paper-notifications");
  const bucket = new GridFSBucket(database, { bucketName: "cbt-paper-images" });
  const expired = await collection
    .find({
      scheduledAttemptDate: { $lt: expiredBeforeDate },
      attemptStartedOn: { $exists: false },
    })
    .toArray();

  for (const paper of expired) {
    const filter = {
      _id: paper._id,
      scheduledAttemptDate: { $lt: expiredBeforeDate },
      attemptStartedOn: { $exists: false },
    };
    const deletedAt = new Date().toISOString();
    await notifications.updateOne(
      { _id: paper._id },
      {
        $setOnInsert: {
          paperId: paper._id,
          paperTitle: paper.title ?? "Practice paper",
          scheduledAttemptDate: paper.scheduledAttemptDate,
          deletedAt,
          reason: `The paper was not started during its two-day attempt window after ${paper.scheduledAttemptDate}.`,
        },
      },
      { upsert: true },
    );

    const result = await collection.deleteOne(filter);
    if (result.deletedCount > 0 && paper.imageFileId) {
      const imageExists = await bucket.find({ _id: paper.imageFileId }).hasNext();
      if (imageExists) {
        await bucket.delete(paper.imageFileId);
      }
    }
  }
}
