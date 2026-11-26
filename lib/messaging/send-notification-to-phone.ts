import { getNotificationTemplateTextVariableKey } from "@/lib/env"
import type { ApiMessageSource } from "@/lib/messaging/api-message-context"
import { sendTemplateMessageToPhone } from "@/lib/messaging/send-template-message-to-phone"

export async function sendNotificationToPhone(
  rawPhone: string,
  text: string,
  templateId: number,
  apiSource?: ApiMessageSource
) {
  return sendTemplateMessageToPhone(
    rawPhone,
    templateId,
    {
      [getNotificationTemplateTextVariableKey()]: text,
    },
    apiSource
  )
}