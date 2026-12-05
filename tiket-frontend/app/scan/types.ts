export interface ScanResultItem {
  id: string;
  ticketId?: string;
  code: string;
  status: "success" | "error";
  message: string;
  attendeeName?: string;
  attendeeEmail?: string;
  ticketTier?: string;
  todayCheckInCount?: number;
  totalCheckIns?: number;
  /** ISO timestamp of when the scan happened. */
  scannedAt: string;
  undone?: boolean;
}

export interface DetectedBarcode {
  rawValue: string;
  format: string;
}

export interface BarcodeDetectorInstance {
  detect(
    source: HTMLVideoElement | HTMLCanvasElement | ImageBitmapSource,
  ): Promise<DetectedBarcode[]>;
}

export interface BarcodeDetectorConstructor {
  new (options?: { formats: string[] }): BarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
}
