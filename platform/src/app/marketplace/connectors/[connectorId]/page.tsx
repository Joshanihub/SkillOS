import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getMarketplaceCollectionHref, getMarketplaceUpdateHref } from "@/lib/marketplace-update-links";

export const dynamic = "force-dynamic";

/** Resolve legacy marketplace connector links that used the database ID. */
export default async function LegacyMarketplaceConnectorPage(props: { params: Promise<{ connectorId: string }> }) {
  const { connectorId } = await props.params;
  const connector = await prisma.connector.findFirst({
    where: { OR: [{ id: connectorId }, { slug: connectorId }] },
    select: { slug: true },
  });

  redirect(connector
    ? getMarketplaceUpdateHref("connector", connector.slug)
    : getMarketplaceCollectionHref("connector"));
}
