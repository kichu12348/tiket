import { formatMoney } from "@/lib/money";
import type { ReceiptLineItem } from "@/types/registration";
import { buildReceiptRows } from "../../../../functions/buildReceiptRows";
import styles from "./LineItemRows.module.css";

interface LineItemRowsProps {
  items: ReceiptLineItem[];
}

export default function LineItemRows({ items }: LineItemRowsProps) {
  return (
    <div className={styles.items} data-testid="receipt-items">
      {items.map((item) => (
        <div key={item.ticketId} className={styles.item}>
          <h4 className={styles.name}>{item.name}</h4>
          <dl className={styles.rows}>
            {buildReceiptRows(item).map((row) => (
              <div key={row.key} className={styles.row} data-row={row.key}>
                <dt>{row.label}</dt>
                <dd>
                  {row.isDeduction ? "-" : ""}
                  {formatMoney(row.amountPaise)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}
