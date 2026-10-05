/**
 * prisma.d.ts — Type augmentation for dynamic/unmigrated Prisma models
 *
 * Extends PrismaClient interface to include SupportTicket, SupportTicketResponse,
 * and UserSettings models when client generation is pending or locked on Windows.
 */

import "@prisma/client";

export interface SupportTicketResponseRecord {
  id: string;
  ticketId: string;
  authorId: string | null;
  authorRole: string;
  authorName: string;
  message: string;
  createdAt: Date;
}

export interface SupportTicketRecord {
  id: string;
  ticketNumber: string;
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  priority: string;
  status: string;
  adminNotes: string | null;
  userId: string | null;
  createdAt: Date;
  updatedAt: Date;
  responses: SupportTicketResponseRecord[];
}

export interface SupportTicketDelegate {
  findMany: (args?: Record<string, unknown>) => Promise<SupportTicketRecord[]>;
  findUnique: (args: Record<string, unknown>) => Promise<SupportTicketRecord | null>;
  create: (args: { data: Record<string, unknown> }) => Promise<SupportTicketRecord>;
  update: (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<SupportTicketRecord>;
  delete?: (args: Record<string, unknown>) => Promise<SupportTicketRecord>;
  count?: (args?: Record<string, unknown>) => Promise<number>;
}

export interface SupportTicketResponseDelegate {
  findMany: (args?: Record<string, unknown>) => Promise<SupportTicketResponseRecord[]>;
  create: (args: { data: Record<string, unknown> }) => Promise<SupportTicketResponseRecord>;
}

export interface UserSettingsDelegate {
  findUnique: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  create: (args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  update: (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  upsert: (args: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

declare module "@prisma/client" {
  interface PrismaClient {
    supportTicket: SupportTicketDelegate;
    supportTicketResponse: SupportTicketResponseDelegate;
    userSettings: UserSettingsDelegate;
  }
}
