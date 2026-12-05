/** Fees as a percentage of gross sales, e.g. "4.00". Zero gross sales gives "0.00". */
export function feeShareOfGross(feesPaise: number, grossPaise: number): string {
  if (grossPaise <= 0 || feesPaise <= 0) return "0.00";
  return ((feesPaise / grossPaise) * 100).toFixed(2);
}
