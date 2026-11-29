import { La_Belle_Aurore } from "next/font/google";

/** Stand-in handwriting for landing illustrations only; real output is the user's own ink. */
export const handFont = La_Belle_Aurore({
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-hand",
  display: "swap",
});
