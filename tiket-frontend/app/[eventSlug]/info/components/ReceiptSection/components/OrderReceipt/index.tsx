import { useRef } from "react";
import { Printer } from "lucide-react";
import { formatMoney } from "@/lib/money";
import type { RegistrationOrder } from "@/types/registration";
import { formatDateTime } from "../../../../functions/formatSchedule";
import StatusChip from "../../../StatusChip";
import {
  formatProvider,
  getPaymentLabel,
} from "../../functions/getPaymentLabels";
import { printReceipt } from "../../functions/printReceipt";
import buttons from "../../../../InfoButtons.module.css";
import LineItemRows from "./components/LineItemRows";
import RefundList from "./components/RefundList";
import styles from "./OrderReceipt.module.css";

interface OrderReceiptProps {
  order: RegistrationOrder;
  timeZone: string;
}

export default function OrderReceipt({ order, timeZone }: OrderReceiptProps) {
  const ref = useRef<HTMLElement>(null);
  const payment = getPaymentLabel(order.paymentStatus);
  const { totals } = order;
  const hasRefunds = order.refunds.length > 0;

  return (
    <article
      ref={ref}
      className={styles.receipt}
      aria-label={`Receipt ${order.reference}`}
      data-testid="order-receipt"
      data-order-id={order.id}
    >
      <header className={styles.header}>
        <div className={styles.titleBlock}>
          <h3 className={styles.title}>Receipt</h3>
          <p className={styles.reference}>#{order.reference}</p>
        </div>
        {!order.isFree && (
          <StatusChip
            label={payment.label}
            tone={payment.tone}
            testId="payment-status"
          />
        )}
      </header>
      <dl className={styles.meta}>
        <div className={styles.metaRow}>
          <dt>Date</dt>
          <dd>{formatDateTime(order.createdAt, timeZone)}</dd>
        </div>
        {order.paidAt && (
          <div className={styles.metaRow} data-testid="receipt-paid-at">
            <dt>Paid on</dt>
            <dd>{formatDateTime(order.paidAt, timeZone)}</dd>
          </div>
        )}
        {order.paymentProvider && (
          <div className={styles.metaRow} data-testid="receipt-provider">
            <dt>Payment method</dt>
            <dd>{formatProvider(order.paymentProvider)}</dd>
          </div>
        )}
        {order.transactionId && (
          <div className={styles.metaRow} data-testid="receipt-transaction">
            <dt>Transaction ID</dt>
            <dd className={styles.wrap}>{order.transactionId}</dd>
          </div>
        )}
        {order.couponCode && (
          <div className={styles.metaRow} data-testid="receipt-coupon">
            <dt>Coupon</dt>
            <dd>{order.couponCode}</dd>
          </div>
        )}
      </dl>
      {order.isFree ? (
        <p className={styles.free} data-testid="receipt-free">
          Free registration
        </p>
      ) : (
        <>
          <LineItemRows items={order.items} />
          <dl className={styles.totals}>
            <div className={`${styles.totalRow} ${styles.grand}`}>
              <dt>Total paid</dt>
              <dd data-testid="receipt-total">
                {formatMoney(totals.totalPaise)}
              </dd>
            </div>
            {totals.refundedPaise > 0 && (
              <>
                <div className={styles.totalRow}>
                  <dt>Refunded</dt>
                  <dd>-{formatMoney(totals.refundedPaise)}</dd>
                </div>
                <div className={`${styles.totalRow} ${styles.grand}`}>
                  <dt>Net paid</dt>
                  <dd data-testid="receipt-net-paid">
                    {formatMoney(totals.netPaidPaise)}
                  </dd>
                </div>
              </>
            )}
          </dl>
        </>
      )}
      {hasRefunds && <RefundList refunds={order.refunds} timeZone={timeZone} />}
      <footer className={styles.footer}>
        <button
          type="button"
          className={buttons.secondary}
          onClick={() => printReceipt(ref.current)}
          data-testid="download-receipt"
        >
          <Printer size={14} aria-hidden="true" />
          Print receipt
        </button>
      </footer>{" "}
    </article>
  );
}
