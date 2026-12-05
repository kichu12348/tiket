import type { Quote } from "@/types/commerce";

export interface QuoteBreakdown {
  currency: string;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  platformFeePaise: number;
  feeTaxPaise: number;
  gatewayFeePaise: number;
  totalPaise: number;
}

/**
 * Reads the server quote for the single selected ticket. Every amount is taken
 * as returned by the server; the platform fee, its tax and the gateway fee only count when the
 * ticket passes the fee to the customer.
 */
export function getQuoteBreakdown(quote: Quote): QuoteBreakdown {
  const line = quote.lines[0];
  const passesFee = line?.passFeeToCustomer !== false;
  return {
    currency: quote.currency || "INR",
    subtotalPaise: line?.unitPricePaise ?? 0,
    discountPaise: line?.discountPaise ?? 0,
    taxPaise: line?.ticketTaxPaise ?? 0,
    platformFeePaise: passesFee ? (line?.platformFeePaise ?? 0) : 0,
    feeTaxPaise: passesFee ? (line?.feeTaxPaise ?? 0) : 0,
    gatewayFeePaise: passesFee ? (line?.gatewayFeePaise ?? 0) : 0,
    totalPaise: quote.totalPaise,
  };
}
