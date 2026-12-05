import { Card } from "@/components/ui/card";
import { formatMoney } from "@/lib/money";
import type { EventFees } from "@/types/event";
import { feeShareOfGross } from "./functions/feeShare";
import styles from "./FeesCard.module.css";

interface FeesCardProps {
  platformFeesPaise: number;
  gatewayFeesPaise: number;
  grossSalesPaise: number;
  /** Current event rates. Past orders keep the rate they were charged at. */
  fees: EventFees | null;
}

export default function FeesCard({
  platformFeesPaise,
  gatewayFeesPaise,
  grossSalesPaise,
  fees,
}: FeesCardProps) {
  const totalFeesPaise = platformFeesPaise + gatewayFeesPaise;

  return (
    <Card className={styles.card} data-testid="fees-card">
      <div className={styles.summary}>
        <span className={styles.label}>Fees</span>
        <span className={styles.total} data-testid="fees-total">
          {formatMoney(totalFeesPaise)}
        </span>
        <span className={styles.desc} data-testid="fees-share">
          {feeShareOfGross(totalFeesPaise, grossSalesPaise)}% of gross sales
        </span>
      </div>

      <dl className={styles.breakdown}>
        <div className={styles.row}>
          <dt className={styles.rowLabel}>
            Platform
            {fees && (
              <span className={styles.rate} data-testid="platform-rate">
                {fees.platformFeePercent}%
              </span>
            )}
          </dt>
          <dd className={styles.rowValue} data-testid="platform-fees-amount">
            {formatMoney(platformFeesPaise)}
          </dd>
        </div>
        <div className={styles.row}>
          <dt className={styles.rowLabel}>
            Gateway
            {fees && (
              <span className={styles.rate} data-testid="gateway-rate">
                {fees.gatewayFeePercent}%
              </span>
            )}
          </dt>
          <dd className={styles.rowValue} data-testid="gateway-fees-amount">
            {formatMoney(gatewayFeesPaise)}
          </dd>
        </div>
      </dl>
    </Card>
  );
}
