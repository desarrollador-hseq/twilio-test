import { NextRequest, NextResponse } from "next/server"

import { authenticateMessagesApiRequest } from "@/lib/api/messages-api-auth"
import { sendIndividualMessage } from "@/lib/actions/campaigns"
import { API_MESSAGE_ENDPOINTS } from "@/lib/messaging/api-message-context"

export async function POST(request: NextRequest) {
  const authResult = await authenticateMessagesApiRequest(request)
  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error },
      { status: authResult.status }
    )
  }

  const body = (await request.json()) as {
    employeeId?: number
    templateId?: number
    contentVariables?: Record<string, string>
  }

  if (!body.employeeId || !body.templateId) {
    return NextResponse.json(
      { error: "employeeId y templateId son obligatorios." },
      { status: 400 }
    )
  }

  const staticOverrides: Record<string, string> = {}
  if (body.contentVariables && typeof body.contentVariables === "object") {
    for (const [key, value] of Object.entries(body.contentVariables)) {
      if (typeof value === "string") {
        staticOverrides[key] = value
      }
    }
  }

  const result = await sendIndividualMessage(
    body.employeeId,
    body.templateId,
    staticOverrides,
    {
      apiApplicationId: authResult.application.id,
      apiEndpoint: API_MESSAGE_ENDPOINTS.send,
    }
  )

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 400 })
  }

  return NextResponse.json({
    ...result,
    application: authResult.application.name,
  })
}
