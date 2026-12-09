import type { RegistrationOrder } from "@/types/registration";
import OrderReceipt from "./components/OrderReceipt";
import styles from "./ReceiptSection.module.css";

interface ReceiptSectionProps {
  orders: RegistrationOrder[];
  timeZone: string;
}

export default function ReceiptSection({
  orders,
  timeZone,
}: ReceiptSectionProps) {
  if (orders.length === 0) return null;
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
        {orders.map((order) => (
          <OrderReceipt key={order.id} order={order} timeZone={timeZone} />
        ))}
      </div>
    </section>
  );
}
