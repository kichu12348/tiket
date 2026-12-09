import React from "react";
import { useParams } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { useTicketPass } from "@/app/passes/[ticketId]/hooks/useTicketPass";
import { PassActions } from "@/app/passes/[ticketId]/components/PassActions";
import { PassError } from "@/app/passes/[ticketId]/components/PassError";
import { PassSkeleton } from "@/app/passes/[ticketId]/components/PassSkeleton";
import { PassFallback } from "@/app/passes/[ticketId]/components/PassFallback";
import { TemplateGlow } from "@/app/passes/[ticketId]/components/TemplateGlow";
import { CustomTicketCanvas } from "@/app/passes/[ticketId]/components/CustomTicketCanvas";
import styles from "@/app/passes/[ticketId]/Pass.module.css";
import { downloadImg } from "@/app/passes/[ticketId]/utils/downloadImage";
import { cn } from "@/lib/utils";

export default function TicketPassPage() {
  const params = useParams({ strict: false });
  const ticketId = params?.ticketId as string | undefined;

  const { ticket, isLoading, error, statusCode, refetch } =
    useTicketPass(ticketId);

  const ticketRef = React.useRef<HTMLDivElement>(null);

  const hasCustomDesign = Boolean(
    ticket?.ticketType?.templateImageUrl ||
    (ticket?.ticketType?.templateConfig?.layers &&
      ticket.ticketType.templateConfig.layers.length > 0),
  );

  // The template is wide, so give it more room than the portrait QR pass. The
  // skeleton and errors also use the wide column until the ticket is known.
  const isWide = !ticket || hasCustomDesign;

  return (
    <div className={styles.pageWrapper}>
      <div className={styles.background} />

      <main className={cn(styles.content, isWide && styles.contentWide)}>
        {isLoading ? (
          <PassSkeleton />
        ) : error ? (
          <PassError message={error} statusCode={statusCode} />
        ) : ticket ? (
          <>
            <motion.div
              className={styles.ticketWrapper}
              initial={{ y: 16, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ type: "spring", stiffness: 120, damping: 18 }}
              ref={ticketRef}
            >
              {hasCustomDesign ? (
                <div className={styles.templateWrap}>
                  {ticket.ticketType.templateImageUrl && (
                    <TemplateGlow
                      imageUrl={ticket.ticketType.templateImageUrl}
                    />
                  )}
                  <div className={styles.templateCard}>
                    <CustomTicketCanvas pass={ticket} />
                  </div>
                </div>
              ) : (
                <PassFallback pass={ticket} />
              )}
            </motion.div>

            <PassActions
              handleDownload={() => {
                downloadImg(ticketRef.current, ticket.event.title, ticket);
              }}
              ticketId={ticket.id}
              isTransferable={ticket.ticketType?.isTransferable}
              isRefundable={ticket.ticketType?.isRefundable}
              price={ticket.ticketType?.price}
              refundRequest={ticket.refundRequest}
              status={ticket.status}
              onTransferSuccess={() => {
                refetch();
              }}
              onCancelSuccess={() => {
                refetch();
              }}
            />
          </>
        ) : null}
      </main>
    </div>
  );
}
