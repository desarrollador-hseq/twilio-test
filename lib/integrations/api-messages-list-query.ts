import { Prisma } from "@/lib/generated/prisma/client"
import { API_MESSAGE_ENDPOINTS } from "@/lib/messaging/api-message-context"
import { MESSAGE_STATUSES } from "@/lib/messaging/constants"
import { normalizePhoneToE164 } from "@/lib/phone"

export const API_INTEGRATION_MESSAGES_PAGE_SIZE = 20

export type ApiIntegrationMessagesSearchParams = {
  page?: string
  app?: string
  status?: string
  endpoint?: string
  q?: string
  from?: string
  to?: string
}

export type ApiIntegrationMessagesFilters = {
  page: number
  apiApplicationId: number | null
  status: string | null
  endpoint: string | null
  phoneQuery: string | null
  /** YYYY-MM-DD, inclusive inicio del día */
  dateFrom: string | null
  /** YYYY-MM-DD, inclusive fin del día */
  dateTo: string | null
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function parseIsoDateOnly(value: string | undefined): string | null {
  const raw = value?.trim()
  if (!raw || !ISO_DATE_PATTERN.test(raw)) {
    return null
  }
  const date = new Date(`${raw}T12:00:00`)
  if (Number.isNaN(date.getTime())) {
    return null
  }
  return raw
}

function startOfLocalDay(isoDate: string) {
  return new Date(`${isoDate}T00:00:00`)
}

function endOfLocalDay(isoDate: string) {
  return new Date(`${isoDate}T23:59:59.999`)
}

const ENDPOINT_VALUES = new Set<string>(Object.values(API_MESSAGE_ENDPOINTS))
const STATUS_VALUES = new Set<string>(MESSAGE_STATUSES)

function parsePositiveInt(value: string | undefined) {
  if (!value?.trim()) {
    return null
  }
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

export function parseApiIntegrationMessagesFilters(
  searchParams: ApiIntegrationMessagesSearchParams
): ApiIntegrationMessagesFilters {
  const page = Math.max(1, parsePositiveInt(searchParams.page) ?? 1)
  const apiApplicationId = parsePositiveInt(searchParams.app)

  const statusRaw = searchParams.status?.trim()
  const status =
    statusRaw && STATUS_VALUES.has(statusRaw) ? statusRaw : null

  const endpointRaw = searchParams.endpoint?.trim()
  const endpoint =
    endpointRaw && ENDPOINT_VALUES.has(endpointRaw) ? endpointRaw : null

  const phoneQuery = searchParams.q?.trim() || null

  let dateFrom = parseIsoDateOnly(searchParams.from)
  let dateTo = parseIsoDateOnly(searchParams.to)

  if (dateFrom && dateTo && dateFrom > dateTo) {
    ;[dateFrom, dateTo] = [dateTo, dateFrom]
  }

  return {
    page,
    apiApplicationId,
    status,
    endpoint,
    phoneQuery,
    dateFrom,
    dateTo,
  }
}

export function buildApiIntegrationMessagesWhere(
  filters: ApiIntegrationMessagesFilters
): Prisma.MessageWhereInput {
  const where: Prisma.MessageWhereInput = {
    apiApplicationId: { not: null },
  }

  if (filters.apiApplicationId) {
    where.apiApplicationId = filters.apiApplicationId
  }

  if (filters.status) {
    where.status = filters.status
  }

  if (filters.endpoint) {
    where.apiEndpoint = filters.endpoint
  }

  if (filters.phoneQuery) {
    const normalized = normalizePhoneToE164(filters.phoneQuery)
    const variants = [filters.phoneQuery]
    if (normalized && normalized !== filters.phoneQuery) {
      variants.push(normalized)
    }
    where.OR = variants.map((value) => ({
      OR: [
        { recipientPhone: { contains: value } },
        { employee: { is: { mobilePhone: { contains: value } } } },
      ],
    }))
  }

  if (filters.dateFrom || filters.dateTo) {
    where.createdAt = {}
    if (filters.dateFrom) {
      where.createdAt.gte = startOfLocalDay(filters.dateFrom)
    }
    if (filters.dateTo) {
      where.createdAt.lte = endOfLocalDay(filters.dateTo)
    }
  }

  return where
}

export function apiIntegrationMessagesQueryString(
  filters: ApiIntegrationMessagesFilters,
  overrides: Partial<ApiIntegrationMessagesFilters> = {}
): string {
  const merged = { ...filters, ...overrides }
  const params = new URLSearchParams()

  if (merged.page > 1) {
    params.set("page", String(merged.page))
  }
  if (merged.apiApplicationId) {
    params.set("app", String(merged.apiApplicationId))
  }
  if (merged.status) {
    params.set("status", merged.status)
  }
  if (merged.endpoint) {
    params.set("endpoint", merged.endpoint)
  }
  if (merged.phoneQuery) {
    params.set("q", merged.phoneQuery)
  }
  if (merged.dateFrom) {
    params.set("from", merged.dateFrom)
  }
  if (merged.dateTo) {
    params.set("to", merged.dateTo)
  }

  const qs = params.toString()
  return qs ? `?${qs}` : ""
}