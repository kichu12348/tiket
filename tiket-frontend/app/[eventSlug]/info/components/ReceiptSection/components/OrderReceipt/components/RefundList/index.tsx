import { formatMoney } from "@/lib/money";
import type { ReceiptRefund } from "@/types/registration";
import { formatDateTime } from "../../../../../../functions/formatSchedule";
import { getRefundLabel } from "../../../../functions/getPaymentLabels";
import StatusChip from "../../../../../StatusChip";
import styles from "./RefundList.module.css";

interface RefundListProps {
  refunds: ReceiptRefund[];
  timeZone: string;
}

export default function RefundList({ refunds, timeZone }: RefundListProps) {
  if (refunds.length === 0) return null;
  return (
    <div className={styles.wrapper} data-testid="receipt-refunds">
      <h4 className={styles.heading}>Refunds</h4>
      <ul className={styles.list}>
        {refunds.map((refund) => {
          const status = getRefundLabel(refund.status);
          return (
            <li key={refund.id} className={styles.item} data-testid="receipt-refund">
              <div className={styles.main}>
                <span className={styles.amount}>
                  {formatMoney(refund.amountPaise)}
                </span>
                <StatusChip label={status.label} tone={status.tone} />
              </div>
              <span className={styles.meta}>
                {formatDateTime(refund.createdAt, timeZone)}
                {refund.providerRefundId && (
                  <>
                    <span aria-hidden="true"> · </span>
                    Ref {refund.providerRefundId}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
