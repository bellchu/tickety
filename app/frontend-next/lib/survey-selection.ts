import type { SurveyOut, SurveyTemplate, Ticket } from "./types";

export interface SurveyDelivery {
  ticketId: string;
  templateId: number;
}

export function surveyAccepted(receipt: SurveyOut | null | undefined, requested: SurveyDelivery) {
  return typeof receipt?.id === "string" && receipt.id.trim().length > 0 &&
    receipt.delivery_status === "accepted" &&
    receipt.ticket_id === requested.ticketId && receipt.template_id === requested.templateId;
}

interface SurveySelection {
  tickets: Ticket[];
  templates: SurveyTemplate[];
  ticketId: string;
  templateId: string;
  ready: boolean;
}

export function surveySelection({ tickets, templates, ticketId, templateId, ready }: SurveySelection) {
  const ticket = tickets.find(item => item.id === ticketId);
  const activeTemplates = templates.filter(item => item.is_active);
  const template = activeTemplates.find(item => String(item.id) === templateId);
  const delivery = ready && ticket && template ? { ticketId: ticket.id, templateId: template.id } : null;
  return { ticket, template, activeTemplates, delivery };
}
