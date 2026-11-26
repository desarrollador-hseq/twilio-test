import Link from "next/link"

import type {
  ApiIntegrationMessageRow,
  ApiIntegrationMessagesPage,
} from "@/lib/actions/api-applications"
import {
  apiIntegrationMessagesQueryString,
  type ApiIntegrationMessagesFilters,
} from "@/lib/integrations/api-messages-list-query"
import {
  API_MESSAGE_ENDPOINTS,
  apiEndpointLabel,
} from "@/lib/messaging/api-message-context"
import { MESSAGE_STATUSES } from "@/lib/messaging/constants"
import { messageStatusLabel } from "@/lib/labels"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

type ApplicationOption = {
  id: number
  name: string
}

type ApiIntegrationMessagesSectionProps = {
  pageData: ApiIntegrationMessagesPage
  filters: ApiIntegrationMessagesFilters
  applications: ApplicationOption[]
}

function resolvePhone(message: ApiIntegrationMessageRow) {
  return message.recipientPhone ?? message.employee?.mobilePhone ?? "—"
}

function previewVariables(raw: string | null) {
  if (!raw?.trim()) {
    return "—"
  }
  const text = raw.trim()
  if (text.length <= 120) {
    return text
  }
  return `${text.slice(0, 117)}…`
}

function FilterSelect({
  id,
  name,
  label,
  defaultValue,
  options,
}: {
  id: string
  name: string
  label: string
  defaultValue: string
  options: { value: string; label: string }[]
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <select
        id={id}
        name={name}
        defaultValue={defaultValue}
        className="border-input bg-background h-9 w-full min-w-[140px] rounded-md border px-3 text-sm shadow-xs"
      >
        {options.map((opt) => (
          <option key={opt.value || "__all"} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function ApiIntegrationMessagesSection({
  pageData,
  filters,
  applications,
}: ApiIntegrationMessagesSectionProps) {
  const { items, total, page, totalPages } = pageData
  const hasFilters = Boolean(
    filters.apiApplicationId ||
      filters.status ||
      filters.endpoint ||
      filters.phoneQuery ||
      filters.dateFrom ||
      filters.dateTo
  )

  const endpointOptions = [
    { value: "", label: "Todos" },
    {
      value: API_MESSAGE_ENDPOINTS.notification,
      label: apiEndpointLabel(API_MESSAGE_ENDPOINTS.notification),
    },
    {
      value: API_MESSAGE_ENDPOINTS.hseqcloudNotificationDetail,
      label: apiEndpointLabel(API_MESSAGE_ENDPOINTS.hseqcloudNotificationDetail),
    },
    {
      value: API_MESSAGE_ENDPOINTS.send,
      label: apiEndpointLabel(API_MESSAGE_ENDPOINTS.send),
    },
  ]

  const statusOptions = [
    { value: "", label: "Todos" },
    ...MESSAGE_STATUSES.map((status) => ({
      value: status,
      label: messageStatusLabel(status),
    })),
  ]

  const appOptions = [
    { value: "", label: "Todas" },
    ...applications.map((app) => ({
      value: String(app.id),
      label: app.name,
    })),
  ]

  const prevHref =
    page > 1
      ? `/integraciones${apiIntegrationMessagesQueryString(filters, {
          page: page - 1,
        })}`
      : null
  const nextHref =
    page < totalPages
      ? `/integraciones${apiIntegrationMessagesQueryString(filters, {
          page: page + 1,
        })}`
      : null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Mensajes enviados por API</CardTitle>
        <CardDescription>
          {total === 0
            ? "Sin resultados con los filtros actuales."
            : `Mostrando ${items.length} de ${total} envío${total === 1 ? "" : "s"} (página ${page} de ${totalPages}).`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          method="get"
          action="/integraciones"
          className="flex flex-wrap items-end gap-3 rounded-md border bg-muted/30 p-4"
        >
          <div className="grid min-w-[160px] flex-1 gap-1.5">
            <Label htmlFor="q" className="text-xs">
              Teléfono
            </Label>
            <Input
              id="q"
              name="q"
              placeholder="300… o +57…"
              defaultValue={filters.phoneQuery ?? ""}
            />
          </div>
          <FilterSelect
            id="app"
            name="app"
            label="Aplicación"
            defaultValue={
              filters.apiApplicationId ? String(filters.apiApplicationId) : ""
            }
            options={appOptions}
          />
          <FilterSelect
            id="endpoint"
            name="endpoint"
            label="Endpoint"
            defaultValue={filters.endpoint ?? ""}
            options={endpointOptions}
          />
          <FilterSelect
            id="status"
            name="status"
            label="Estado"
            defaultValue={filters.status ?? ""}
            options={statusOptions}
          />
          <div className="grid min-w-[140px] gap-1.5">
            <Label htmlFor="from" className="text-xs">
              Desde
            </Label>
            <Input
              id="from"
              name="from"
              type="date"
              defaultValue={filters.dateFrom ?? ""}
            />
          </div>
          <div className="grid min-w-[140px] gap-1.5">
            <Label htmlFor="to" className="text-xs">
              Hasta
            </Label>
            <Input
              id="to"
              name="to"
              type="date"
              defaultValue={filters.dateTo ?? ""}
            />
          </div>
          <Button type="submit">Filtrar</Button>
          {hasFilters && (
            <Button type="button" variant="outline" asChild>
              <Link href="/integraciones">Limpiar</Link>
            </Button>
          )}
        </form>

        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {hasFilters
              ? "No hay envíos que coincidan. Prueba otros filtros."
              : "Aún no hay envíos registrados desde aplicaciones externas."}
          </p>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Aplicación</TableHead>
                  <TableHead>Endpoint</TableHead>
                  <TableHead>Teléfono</TableHead>
                  <TableHead>Plantilla</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>SID</TableHead>
                  <TableHead>Variables</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((message) => (
                  <TableRow key={message.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {message.createdAt.toLocaleString("es-CO")}
                    </TableCell>
                    <TableCell className="text-sm">
                      {message.apiApplication?.name ?? "—"}
                    </TableCell>
                    <TableCell className="text-xs">
                      {apiEndpointLabel(message.apiEndpoint)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {resolvePhone(message)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {message.template.friendlyName}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          message.status === "failed" ||
                          message.status === "undelivered"
                            ? "destructive"
                            : "outline"
                        }
                      >
                        {messageStatusLabel(message.status)}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {message.messageSid ?? "—"}
                    </TableCell>
                    <TableCell
                      className="max-w-[200px] truncate text-xs text-muted-foreground"
                      title={message.contentVariables ?? undefined}
                    >
                      {previewVariables(message.contentVariables)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <p className="text-sm text-muted-foreground">
                  Página {page} de {totalPages}
                </p>
                <div className="flex gap-2">
                  {prevHref ? (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={prevHref}>Anterior</Link>
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" disabled>
                      Anterior
                    </Button>
                  )}
                  {nextHref ? (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={nextHref}>Siguiente</Link>
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" disabled>
                      Siguiente
                    </Button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}