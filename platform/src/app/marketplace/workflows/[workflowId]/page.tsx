import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getMarketplaceCollectionHref, getMarketplaceUpdateHref } from "@/lib/marketplace-update-links";

export const dynamic = "force-dynamic";

/** Resolve legacy marketplace workflow links to their current template card. */
export default async function LegacyMarketplaceWorkflowPage(props: { params: Promise<{ workflowId: string }> }) {
  const { workflowId } = await props.params;
  const workflow = await prisma.workflowTemplate.findFirst({
    where: { id: workflowId, archived: false },
    select: { id: true },
  });

  redirect(workflow
    ? getMarketplaceUpdateHref("workflow", workflow.id)
    : getMarketplaceCollectionHref("workflow"));
}
