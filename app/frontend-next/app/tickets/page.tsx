"use client";

import { useQuery } from "@tanstack/react-query";
import { TicketList } from "@/components/ticket/TicketList";
import { Alert, Button } from "@/components/ui";
import { api } from "@/lib/api";
import { canCreateTickets } from "@/lib/auth";

export default function TicketsPage() {
  const meQuery = useQuery({ queryKey: ["auth-me"], queryFn: api.getAuthMe, retry: false });
  const canBulk = !meQuery.isError && canCreateTickets(meQuery.data);
  const account = !meQuery.isError && meQuery.data?.auth_kind === "session" ? meQuery.data.id : undefined;

  return (
    <>
      {meQuery.isError && (
        <div className="mx-auto mb-6 w-full max-w-[1440px]">
          <Alert
            variant="warning"
            title="Ticket controls unavailable"
            action={<Button size="sm" variant="secondary" onClick={() => void meQuery.refetch()} pending={meQuery.isFetching} pendingLabel="Retrying…">Retry</Button>}
          >
            We couldn’t verify your access. You can still browse tickets, but creating tickets and applying bulk changes are unavailable.
          </Alert>
        </div>
      )}
      <TicketList key={JSON.stringify([account, canBulk])} account={account} canBulk={canBulk} />
    </>
  );
}
