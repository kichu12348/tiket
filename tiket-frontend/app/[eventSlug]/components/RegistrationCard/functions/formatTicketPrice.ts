const ticketMoney = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

export function formatTicketPrice(price: string) {
  return Number(price) === 0 ? "Free" : ticketMoney.format(Number(price));
}
