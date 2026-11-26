export type ApiMessageSource = {
  apiApplicationId: number
  apiEndpoint: string
}

export const API_MESSAGE_ENDPOINTS = {
  notification: "notification",
  hseqcloudNotificationDetail: "hseqcloud/notification-detail",
  send: "send",
} as const

export function apiEndpointLabel(endpoint: string | null | undefined) {
  switch (endpoint) {
    case API_MESSAGE_ENDPOINTS.notification:
      return "Notificación simple"
    case API_MESSAGE_ENDPOINTS.hseqcloudNotificationDetail:
      return "HSEQ Cloud (detallada)"
    case API_MESSAGE_ENDPOINTS.send:
      return "Envío plantilla"
    default:
      return endpoint ?? "—"
  }
}