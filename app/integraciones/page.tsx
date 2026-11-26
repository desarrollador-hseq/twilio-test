export const dynamic = "force-dynamic"

import {
  getApiApplications,
  getApiIntegrationMessagesPage,
} from "@/lib/actions/api-applications"
import { AppShell } from "@/components/app-shell"
import { ApiIntegrationMessagesSection } from "@/components/integrations/api-integration-messages-section"
import { ApiApplicationsPanel } from "@/components/integrations/api-applications-panel"
import { requireAdminSession } from "@/lib/auth/require-admin"
import { getAppUrl } from "@/lib/env"
import {
  parseApiIntegrationMessagesFilters,
  type ApiIntegrationMessagesSearchParams,
} from "@/lib/integrations/api-messages-list-query"

export default async function IntegracionesPage({
  searchParams,
}: {
  searchParams: Promise<ApiIntegrationMessagesSearchParams>
}) {
  await requireAdminSession()

  const resolvedSearchParams = await searchParams
  const filters = parseApiIntegrationMessagesFilters(resolvedSearchParams)

  const [applications, pageData] = await Promise.all([
    getApiApplications(),
    getApiIntegrationMessagesPage(filters),
  ])

  return (
    <AppShell
      title="Integraciones API"
      description="Registra aplicaciones externas y emite tokens para enviar mensajes por WhatsApp."
    >
      <div className="space-y-6">
        <ApiApplicationsPanel applications={applications} appUrl={getAppUrl()} />
        <ApiIntegrationMessagesSection
          pageData={pageData}
          filters={filters}
          applications={applications.map((app) => ({
            id: app.id,
            name: app.name,
          }))}
        />
      </div>
    </AppShell>
  )
}