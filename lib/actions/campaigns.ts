"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import type { ActionState } from "@/lib/actions/types"
import { isSpacesConfigured, isTwilioConfigured } from "@/lib/env"
import { sendWhatsAppMessage } from "@/lib/messaging/send-whatsapp"
import { formatTwilioError } from "@/lib/twilio-errors"
import { CAMPAIGN_CHANNELS } from "@/lib/messaging/constants"
import {
  buildContentVariablesForTemplate,
  recipientFromEmployeeRecord,
} from "@/lib/messaging/content-variables"
import {
  parseCampaignStaticVariables,
  parseStoredContentVariables,
  resolveTemplateVariableSchema,
  schemaHasMediaVariable,
  validateStaticVariables,
} from "@/lib/messaging/template-variable-schema"
import type { ApiMessageSource } from "@/lib/messaging/api-message-context"
import { syncMissingTwilioMessageErrors } from "@/lib/messaging/sync-message-errors"
import { uploadCampaignMedia } from "@/lib/storage/spaces"

function parseCampaignForm(formData: FormData) {
  const companyId = Number(formData.get("companyId"))
  const templateId = Number(formData.get("templateId"))
  const areaScope = formData.get("areaScope")?.toString().trim() || "all"
  const areaIds = formData
    .getAll("areaIds")
    .map((value) => Number(value.toString()))
    .filter((value) => !Number.isNaN(value))

  return {
    name: formData.get("name")?.toString().trim() ?? "",
    companyId,
    templateId,
    channel: formData.get("channel")?.toString().trim() || "whatsapp",
    targetAllAreas: areaScope !== "selected",
    areaIds,
    contentVariables: null,
  }
}

function validateCampaignInput(input: ReturnType<typeof parseCampaignForm>) {
  if (!input.name) {
    return "El nombre de la campaña es obligatorio."
  }

  if (Number.isNaN(input.companyId) || Number.isNaN(input.templateId)) {
    return "Selecciona empresa y plantilla."
  }

  if (
    !CAMPAIGN_CHANNELS.includes(
      input.channel as (typeof CAMPAIGN_CHANNELS)[number]
    )
  ) {
    return "Canal inválido."
  }

  if (!input.targetAllAreas && input.areaIds.length === 0) {
    return "Selecciona al menos un área o elige todas las áreas."
  }

  return null
}

export async function getCampaigns() {
  return prisma.campaign.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    include: {
      company: true,
      template: true,
      _count: { select: { messages: true } },
    },
  })
}

export async function getCampaign(id: number) {
  const campaign = await prisma.campaign.findFirst({
    where: { id, deletedAt: null },
    include: {
      company: true,
      template: true,
      areas: {
        include: {
          area: true,
        },
      },
      messages: {
        orderBy: { createdAt: "desc" },
        include: {
          employee: true,
        },
      },
    },
  })

  if (!campaign) {
    return null
  }

  await syncMissingTwilioMessageErrors(campaign.messages)

  return campaign
}

export async function createCampaign(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const input = parseCampaignForm(formData)
  const validationError = validateCampaignInput(input)
  if (validationError) {
    return { error: validationError }
  }

  const [company, template] = await Promise.all([
    prisma.company.findFirst({
      where: { id: input.companyId, deletedAt: null },
    }),
    prisma.template.findFirst({
      where: { id: input.templateId, deletedAt: null, status: "approved" },
    }),
  ])

  if (!company) {
    return { error: "La empresa seleccionada no existe." }
  }

  if (!template) {
    return { error: "La plantilla seleccionada no existe o no está aprobada." }
  }

  if (template.type !== "whatsapp" && input.channel === "whatsapp") {
    return { error: "La plantilla no es compatible con WhatsApp." }
  }

  const schema = resolveTemplateVariableSchema(template.variableSchema)
  const { values: staticVars, error: staticVarsError } =
    parseCampaignStaticVariables(formData, schema)
  if (staticVarsError) {
    return { error: staticVarsError }
  }

  const contentVariables =
    Object.keys(staticVars).length > 0
      ? JSON.stringify(staticVars)
      : null

  let selectedAreaIds: number[] = []

  if (!input.targetAllAreas) {
    const areas = await prisma.area.findMany({
      where: {
        id: { in: input.areaIds },
        companyId: input.companyId,
        deletedAt: null,
      },
      select: { id: true },
    })

    selectedAreaIds = areas.map((area) => area.id)

    if (selectedAreaIds.length === 0) {
      return { error: "Las áreas seleccionadas no existen en esta empresa." }
    }

    if (selectedAreaIds.length !== input.areaIds.length) {
      return {
        error: "Una o más áreas seleccionadas no pertenecen a la empresa.",
      }
    }
  }

  const mediaFile = formData.get("mediaFile")
  let mediaFileName: string | null = null
  const templateUsesMedia = schemaHasMediaVariable(schema)

  if (mediaFile instanceof File && mediaFile.size > 0) {
    if (!templateUsesMedia) {
      return {
        error: "La plantilla seleccionada no usa archivo multimedia.",
      }
    }
    if (!isSpacesConfigured()) {
      return {
        error:
          "DigitalOcean Spaces no está configurado. Revisa DO_SPACES_KEY, DO_SPACES_SECRET, DO_SPACES_BUCKET y DO_SPACES_REGION.",
      }
    }

    try {
      mediaFileName = await uploadCampaignMedia(mediaFile)
    } catch (error) {
      console.error("uploadCampaignMedia failed:", error)
      return {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo subir el archivo multimedia.",
      }
    }
  }

  let campaignId: number

  try {
    const campaign = await prisma.campaign.create({
      data: {
        name: input.name,
        companyId: input.companyId,
        templateId: input.templateId,
        channel: input.channel,
        targetAllAreas: input.targetAllAreas,
        mediaFileName,
        contentVariables,
        status: "draft",
        areas: input.targetAllAreas
          ? undefined
          : {
              create: selectedAreaIds.map((areaId) => ({ areaId })),
            },
      },
    })
    campaignId = campaign.id
  } catch (error) {
    console.error("createCampaign failed:", error)
    return { error: "No se pudo crear la campaña." }
  }

  revalidatePath("/campanas")
  redirect(`/campanas/${campaignId}`)
}

export async function launchCampaign(campaignId: number) {
  if (!isTwilioConfigured()) {
    return { error: "Twilio no está configurado. Revisa las variables de entorno." }
  }

  const campaign = await getCampaign(campaignId)
  if (!campaign) {
    return { error: "La campaña no existe o fue eliminada." }
  }

  if (campaign.status !== "draft") {
    return { error: "Solo se pueden lanzar campañas en borrador." }
  }

  if (campaign.channel !== "whatsapp") {
    return { error: "Por ahora solo se soporta el canal WhatsApp." }
  }

  const schema = resolveTemplateVariableSchema(campaign.template.variableSchema)
  const campaignStaticVars = parseStoredContentVariables(
    campaign.contentVariables
  )

  const selectedAreaIds = campaign.areas.map((item) => item.areaId)
  const usesMedia = schemaHasMediaVariable(schema)

  const employees = await prisma.employee.findMany({
    where: {
      companyId: campaign.companyId,
      active: true,
      deletedAt: null,
      canSendWhatsapp: true,
      NOT: { mobilePhone: "" },
      ...(campaign.targetAllAreas
        ? {}
        : {
            areaId: { in: selectedAreaIds },
          }),
    },
    include: {
      company: true,
      area: true,
    },
  })

  if (employees.length === 0) {
    return {
      error: campaign.targetAllAreas
        ? "No hay empleados elegibles para WhatsApp en esta empresa."
        : "No hay empleados elegibles para WhatsApp en las áreas seleccionadas.",
    }
  }

  await prisma.campaign.update({
    where: { id: campaignId },
    data: { status: "sending" },
  })

  let successCount = 0
  let failureCount = 0

  for (const employee of employees) {
    const recipient = recipientFromEmployeeRecord(employee)
    const built = buildContentVariablesForTemplate(
      campaign.template.variableSchema,
      recipient,
      {
        campaignStaticVars,
        campaignMediaFileName: usesMedia ? campaign.mediaFileName : null,
        templateMediaBaseUrl: campaign.template.mediaBaseUrl,
        templateMediaFileName: campaign.template.mediaFileName,
      }
    )

    if (built.error || !built.variables) {
      await prisma.campaign.update({
        where: { id: campaignId },
        data: { status: "failed" },
      })
      return {
        error:
          built.error ??
          "No se pudieron construir las variables de contenido.",
      }
    }

    const contentVariables = built.variables

    const message = await prisma.message.create({
      data: {
        campaignId,
        employeeId: employee.id,
        templateId: campaign.templateId,
        status: "queued",
        contentVariables: contentVariables
          ? JSON.stringify(contentVariables)
          : null,
      },
    })

    try {
      const twilioMessage = await sendWhatsAppMessage({
        to: employee.mobilePhone,
        contentSid: campaign.template.contentSid,
        contentVariables,
      })

      await prisma.message.update({
        where: { id: message.id },
        data: {
          messageSid: twilioMessage.sid,
          status: "sent",
          sentAt: new Date(),
        },
      })
      successCount++
    } catch (error) {
      const errorMessage = formatTwilioError(error)

      await prisma.message.update({
        where: { id: message.id },
        data: {
          status: "failed",
          errorMessage,
        },
      })
      failureCount++
    }
  }

  const finalStatus = failureCount === employees.length ? "failed" : "completed"

  await prisma.campaign.update({
    where: { id: campaignId },
    data: {
      status: finalStatus,
      sentAt: new Date(),
    },
  })

  revalidatePath("/campanas")
  revalidatePath(`/campanas/${campaignId}`)

  return {
    success: true,
    sent: successCount,
    failed: failureCount,
    total: employees.length,
  }
}

export async function sendIndividualMessage(
  employeeId: number,
  templateId: number,
  staticOverrides: Record<string, string> = {},
  apiSource?: ApiMessageSource
) {
  if (!isTwilioConfigured()) {
    return { error: "Twilio no está configurado. Revisa las variables de entorno." }
  }

  const employee = await prisma.employee.findFirst({
    where: {
      id: employeeId,
      deletedAt: null,
      active: true,
      canSendWhatsapp: true,
      NOT: { mobilePhone: "" },
    },
    include: {
      company: true,
      area: true,
    },
  })

  if (!employee) {
    return { error: "Empleado no encontrado o no elegible para WhatsApp." }
  }

  const template = await prisma.template.findFirst({
    where: {
      id: templateId,
      deletedAt: null,
      status: "approved",
      type: "whatsapp",
    },
  })

  if (!template) {
    return { error: "Plantilla no encontrada o no aprobada." }
  }

  const schema = resolveTemplateVariableSchema(template.variableSchema)
  const { values: staticVars, error: staticError } = validateStaticVariables(
    schema,
    staticOverrides
  )
  if (staticError) {
    return { error: staticError }
  }

  const built = buildContentVariablesForTemplate(
    template.variableSchema,
    recipientFromEmployeeRecord(employee),
    {
      campaignStaticVars: staticVars,
      templateMediaBaseUrl: template.mediaBaseUrl,
      templateMediaFileName: template.mediaFileName,
    }
  )

  if (built.error || !built.variables) {
    return {
      error:
        built.error ?? "No se pudieron construir las variables de contenido.",
    }
  }

  const contentVariables = built.variables

  const message = await prisma.message.create({
    data: {
      employeeId: employee.id,
      templateId: template.id,
      recipientPhone: apiSource ? employee.mobilePhone : undefined,
      apiApplicationId: apiSource?.apiApplicationId,
      apiEndpoint: apiSource?.apiEndpoint,
      status: "queued",
      contentVariables: contentVariables
        ? JSON.stringify(contentVariables)
        : null,
    },
  })

  try {
    const twilioMessage = await sendWhatsAppMessage({
      to: employee.mobilePhone,
      contentSid: template.contentSid,
      contentVariables,
    })

    await prisma.message.update({
      where: { id: message.id },
      data: {
        messageSid: twilioMessage.sid,
        status: "sent",
        sentAt: new Date(),
      },
    })

    return { success: true, messageSid: twilioMessage.sid }
  } catch (error) {
    const errorMessage = formatTwilioError(error)

    await prisma.message.update({
      where: { id: message.id },
      data: {
        status: "failed",
        errorMessage,
      },
    })

    return { error: errorMessage }
  }
}
