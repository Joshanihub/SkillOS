import type { Prisma } from "@prisma/client";

type UpdateEventStateClient = Pick<Prisma.TransactionClient, "updateEvent" | "userUpdateState">;

/** Marks every currently active user event in the supplied sections read for one user. */
export async function markUpdateEventsRead(
  client: UpdateEventStateClient,
  userId: string,
  sections: readonly string[],
  readAt: Date,
): Promise<number> {
  if (sections.length === 0) return 0;

  const events = await client.updateEvent.findMany({
    where: {
      audience: "USER",
      section: { in: [...sections] },
      publishedAt: { lte: readAt },
      OR: [{ expiresAt: null }, { expiresAt: { gt: readAt } }],
    },
    select: { id: true },
  });
  const eventIds = events.map((event) => event.id);
  if (eventIds.length === 0) return 0;

  await client.userUpdateState.updateMany({
    where: { userId, eventId: { in: eventIds } },
    data: { seenAt: readAt, readAt },
  });
  await client.userUpdateState.createMany({
    data: eventIds.map((eventId) => ({ userId, eventId, seenAt: readAt, readAt })),
    skipDuplicates: true,
  });
  return eventIds.length;
}
