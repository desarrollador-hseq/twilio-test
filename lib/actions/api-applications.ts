"use server"

import { revalidatePath } from "next/cache"

import type { ActionState } from "@/lib/actions/types"
import {
  apiApplicationTokenPrefix,
  generateApiApplicationToken,
  hashApiApplicationToken,
} from "@/lib/api/api-application-token"
import { assertAdminAction } from "@/lib/auth/require-admin"
import {
  API_INTEGRATION_MESSAGES_PAGE_SIZE,
  type ApiIntegrationMessagesFilters,
  buildApiIntegrationMessagesWhere,
} from "@/lib/integrations/api-messages-list-query"
import { prisma } from "@/lib/prisma"

const apiMessageInclude = {
  apiApplication: { select: { name: true } },
  template: { select: { friendlyName: true } },
  employee: {
    select: { firstName: true, lastName: true, mobilePhone: true },
  },
} as const

export async function getApiIntegrationMessagesPage(
  filters: ApiIntegrationMessagesFilters
) {
  const admin = await assertAdminAction()
  if ("error" in admin) {
    return {
      items: [],
      total: 0,
      page: 1,
      pageSize: API_INTEGRATION_MESSAGES_PAGE_SIZE,
      totalPages: 0,
    }
  }

  const where = buildApiIntegrationMessagesWhere(filters)
  const pageSize = API_INTEGRATION_MESSAGES_PAGE_SIZE

  const total = await prisma.message.count({ where })
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize)
  const page = totalPages > 0 ? Math.min(filters.page, totalPages) : 1
  const skip = (page - 1) * pageSize

  const items = await prisma.message.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip,
    take: pageSize,
    include: apiMessageInclude,
  })

  return {
    items,
    total,
    page,
    pageSize,
    totalPages,
  }
}

export type ApiIntegrationMessageRow = Awaited<
  ReturnType<typeof getApiIntegrationMessagesPage>
>["items"][number]

export type ApiIntegrationMessagesPage = Awaited<
  ReturnType<typeof getApiIntegrationMessagesPage>
>

export async function getApiApplications() {
  const admin = await assertAdminAction()
  if ("error" in admin) {
    return []
  }

  return prisma.apiApplication.findMany({
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      name: true,
      description: true,
      tokenPrefix: true,
      active: true,
      lastUsedAt: true,
      revokedAt: true,
      createdAt: true,
    },
  })
}

export type CreateApiApplicationState = ActionState & {
  token?: string
  tokenPrefix?: string
}

export async function createApiApplication(
  _prevState: CreateApiApplicationState,
  formData: FormData
): Promise<CreateApiApplicationState> {
  const admin = await assertAdminAction()
  if ("error" in admin) {
    return { error: admin.error }
  }

  const name = formData.get("name")?.toString().trim() ?? ""
  const description = formData.get("description")?.toString().trim() || null

  if (!name) {
    return { error: "El nombre de la aplicación es obligatorio." }
  }

  const token = generateApiApplicationToken()
  const tokenHash = hashApiApplicationToken(token)
  const tokenPrefix = apiApplicationTokenPrefix(token)

  await prisma.apiApplication.create({
    data: {
      name,
      description,
      tokenPrefix,
      tokenHash,
      active: true,
    },
  })

  revalidatePath("/integraciones")

  return {
    success: true,
    token,
    tokenPrefix,
  }
}

export async function revokeApiApplication(applicationId: number) {
  const admin = await assertAdminAction()
  if ("error" in admin) {
    return admin
  }

  const existing = await prisma.apiApplication.findUnique({
    where: { id: applicationId },
  })

  if (!existing) {
    return { error: "Aplicación no encontrada." }
  }

  if (existing.revokedAt) {
    return { error: "Esta aplicación ya está revocada." }
  }

  await prisma.apiApplication.update({
    where: { id: applicationId },
    data: {
      active: false,
      revokedAt: new Date(),
    },
  })

  revalidatePath("/integraciones")
  return { success: true }
}

export type RotateApiApplicationTokenState = ActionState & {
  token?: string
  tokenPrefix?: string
}

export async function rotateApiApplicationToken(
  applicationId: number
): Promise<RotateApiApplicationTokenState> {
  const admin = await assertAdminAction()
  if ("error" in admin) {
    return { error: admin.error }
  }

  const existing = await prisma.apiApplication.findUnique({
    where: { id: applicationId },
  })

  if (!existing || existing.revokedAt) {
    return { error: "Aplicación no encontrada o revocada." }
  }

  const token = generateApiApplicationToken()
  const tokenHash = hashApiApplicationToken(token)
  const tokenPrefix = apiApplicationTokenPrefix(token)

  await prisma.apiApplication.update({
    where: { id: applicationId },
    data: {
      tokenHash,
      tokenPrefix,
      active: true,
    },
  })

  revalidatePath("/integraciones")

  return {
    success: true,
    token,
    tokenPrefix,
  }
}
