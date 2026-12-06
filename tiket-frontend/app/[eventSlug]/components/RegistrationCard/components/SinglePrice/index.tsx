import { formatTicketPrice } from "../../functions/formatTicketPrice";
import styles from "./SinglePrice.module.css";

interface SinglePriceProps {
  name: string;
  price: string;
}

export default function SinglePrice({ name, price }: SinglePriceProps) {
  return (
    <div className={styles.price}>
      <span>{name}</span>
      <strong>{formatTicketPrice(price)}</strong>
    </div>
  );
}