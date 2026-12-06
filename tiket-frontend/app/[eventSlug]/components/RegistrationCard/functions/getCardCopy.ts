interface CopyInput {
  isAssociated: boolean;
  hasOrder: boolean;
  multiple: boolean;
  hasPaidTicket: boolean;
  selectedIsFree: boolean;
  requireApproval: boolean;
  userName?: string | null;
}

export interface CardCopy {
  title: string;
  cta: string;
  welcome: string;
}

/** Paid or multi-ticket events use "Get Ticket(s)"; a lone free ticket uses "Register". */
export function getCardCopy({
  isAssociated,
  hasOrder,
  multiple,
  hasPaidTicket,
  selectedIsFree,
  requireApproval,
  userName,
}: CopyInput): CardCopy {
  const ticketed = multiple || hasPaidTicket;
  const title = isAssociated
    ? "Event Dashboard"
    : hasOrder
      ? "Your Registration"
      : ticketed
        ? "Get Tickets"
        : "Registration";
  const cta = ticketed
    ? "Get Ticket"
    : requireApproval && selectedIsFree
      ? "Request to Join"
      : "Register";
  const firstName = userName?.trim().split(/\s+/)[0];
  const greeting = firstName ? `Welcome, ${firstName}!` : "Welcome!";
  const instruction = multiple
    ? "Please choose your desired ticket type:"
    : ticketed
      ? "To join the event, please get your ticket below."
      : "To join the event, please register below.";
  return { title, cta, welcome: `${greeting} ${instruction}` };
}