import React from "react";
import { getImageUrl } from "@/constants/config";
import styles from "./TemplateGlow.module.css";

interface TemplateGlowProps {
  imageUrl: string;
}

/** A blurred copy of the template image that lights the page behind the ticket. */
export function TemplateGlow({ imageUrl }: TemplateGlowProps) {
  return (
    <img
      src={getImageUrl(imageUrl)}
      alt=""
      aria-hidden="true"
      className={styles.glow}
      data-testid="template-glow"
    />
  );
}
