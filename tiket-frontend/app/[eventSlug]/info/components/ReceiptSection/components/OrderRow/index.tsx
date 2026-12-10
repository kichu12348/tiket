import { useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { formatMoney } from "@/lib/money";
import type { RegistrationOrder } from "@/types/registration";
import { formatShortDate } from "../../../../functions/formatSchedule";
import { getPaymentLabel } from "../../functions/getPaymentLabels";
import OrderReceipt from "../OrderReceipt";
import styles from "./OrderRow.module.css";

interface OrderRowProps {
  order: RegistrationOrder;
  timeZone: string;
}

/** One payment as a single line; the full receipt opens on demand. */
export default function OrderRow({ order, timeZone }: OrderRowProps) {
  const [open, setOpen] = useState(false);
  const payment = getPaymentLabel(order.paymentStatus);
  const date = formatShortDate(order.paidAt ?? order.createdAt, timeZone);

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className={styles.row}
      data-testid="order-row"
    >
      <CollapsibleTrigger
        className={styles.summary}
        data-testid="receipt-toggle"
      >
        <span className={styles.text}>
          <span className={styles.amount}>
            {formatMoney(order.totals.totalPaise)}
          </span>
          <span className={styles.caption}>
            {payment.label} · {date}
          </span>
        </span>
        <span className={styles.toggle}>
          Receipt
          <ChevronDown
            className={styles.chevron}
            size={16}
            aria-hidden="true"
          />
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className={styles.content}>
        <div className={styles.inner}>
          <OrderReceipt order={order} timeZone={timeZone} />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
