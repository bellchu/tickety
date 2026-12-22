import { Edit3, PowerOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { ServiceItem, ServiceRequest } from "@/lib/types";

export interface CatalogHandlers {
  onEdit: (service: ServiceItem) => void;
  onDeactivate: (service: ServiceItem) => void;
}

export function CatalogActions({ service, onEdit, onDeactivate }: CatalogHandlers & { service: ServiceItem }) {
  return (
    <div className="flex flex-wrap justify-end gap-2 md:gap-1">
      <Button
        variant="secondary"
        size="sm"
        className="flex-1 md:flex-none"
        leadingIcon={<Edit3 className="h-3.5 w-3.5" />}
        aria-label={`Edit ${service.name}`}
        aria-haspopup="dialog"
        onClick={() => onEdit(service)}
      >
        Edit
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="flex-1 md:flex-none"
        leadingIcon={<PowerOff className="h-3.5 w-3.5" />}
        aria-label={`Deactivate ${service.name}`}
        aria-haspopup="dialog"
        onClick={() => onDeactivate(service)}
      >
        Deactivate
      </Button>
    </div>
  );
}

export const requestActions = {
  approve: {
    label: "Approve",
    title: "Approve this request?",
    consequence: "Approval moves the ticket to Pending Fulfillment.",
    confirmLabel: "Record approval",
    pendingLabel: "Approving…",
    destructive: false,
  },
  reject: {
    label: "Reject",
    title: "Reject this request?",
    consequence: "Rejection will cancel fulfillment and the linked ticket.",
    confirmLabel: "Record rejection",
    pendingLabel: "Rejecting…",
    destructive: true,
  },
  fulfill: {
    label: "Mark fulfilled",
    title: "Mark this request as fulfilled?",
    consequence: "This will resolve the linked ticket.",
    confirmLabel: "Mark fulfilled",
    pendingLabel: "Fulfilling…",
    destructive: false,
  },
  cancel: {
    label: "Cancel fulfillment",
    title: "Cancel fulfillment?",
    consequence: "This will also cancel the linked ticket.",
    confirmLabel: "Cancel fulfillment",
    pendingLabel: "Cancelling…",
    destructive: true,
  },
};

export type RequestAction = {
  request: ServiceRequest;
  kind: keyof typeof requestActions;
};

function availableActions(request: ServiceRequest): RequestAction["kind"][] {
  if (request.fulfillment_status !== "pending") return [];
  switch (request.approval_status) {
    case "pending":
      return ["approve", "reject"];
    case "approved":
    case "not_required":
      return ["fulfill", "cancel"];
    default:
      return [];
  }
}

export function RequestActions({ request, pending, onAction }: {
  request: ServiceRequest;
  pending: boolean;
  onAction: (action: RequestAction) => void;
}) {
  const actions = availableActions(request);
  if (!actions.length) return null;
  return (
    <div className="mt-3 flex flex-wrap justify-end gap-2 lg:mt-0 lg:gap-1">
      {actions.map(kind => {
        const { label, destructive } = requestActions[kind];
        return (
          <Button
            key={kind}
            variant={destructive ? "ghost" : "secondary"}
            size="sm"
            className="flex-auto lg:flex-none"
            disabled={pending}
            aria-label={`${label} for ${request.service_name || "service request"}, ticket ${request.ticket_id}`}
            aria-haspopup="dialog"
            onClick={() => onAction({ request, kind })}
          >
            {label}
          </Button>
        );
      })}
    </div>
  );
}
