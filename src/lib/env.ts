/**
 * Địa chỉ GraphQL của backend. Next.js chỉ nhúng biến NEXT_PUBLIC_* khi được
 * tham chiếu trực tiếp (process.env.TEN_BIEN), nên không đọc động theo key.
 */
export const API_URL: string =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/graphql";
