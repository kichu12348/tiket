import styles from "./UserRow.module.css";
interface UserRowProps {
  name: string;
  email: string;
  avatarUrl?: string | null;
}
export default function UserRow({ name, email, avatarUrl }: UserRowProps) {
  return (
    <div className={styles.userRow}>
      {avatarUrl && <img src={avatarUrl} alt="" referrerPolicy="no-referrer" />}
      <strong>{name}</strong>
      <span>{email}</span>
    </div>
  );
}
