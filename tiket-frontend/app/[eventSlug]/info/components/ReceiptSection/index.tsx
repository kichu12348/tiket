import type { RegistrationOrder } from "@/types/registration";
import OrderRow from "./components/OrderRow";
import styles from "./ReceiptSection.module.css";

interface ReceiptSectionProps {
  orders: RegistrationOrder[];
  timeZone: string;
}

export default function ReceiptSection({
  orders,
  timeZone,
}: ReceiptSectionProps) {
  // A free registration has nothing to pay or print.
  const paidOrders = orders.filter((order) => !order.isFree);
  if (paidOrders.length === 0) return null;
  return (
    <section
      className={styles.section}
      aria-labelledby="info-payment-heading"
      data-testid="info-payment"
    >
      <h2 id="info-payment-heading" className={styles.heading}>
        Payment
      </h2>
      <div className={styles.list}>
        {paidOrders.map((order) => (
          <OrderRow key={order.id} order={order} timeZone={timeZone} />
        ))}
      </div>
    </section>
  );
}
