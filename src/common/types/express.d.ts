declare global {
  namespace Express {
    interface Request {
      /** Correlation identifier assigned by the request-id middleware. */
      requestId?: string;
      /** Raw request body captured for webhook signature verification. */
      rawBody?: Buffer;
    }
  }
}

export {};
