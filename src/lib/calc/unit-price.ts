import { convert, unitDimension } from "./units";

export interface UnitPrice {
  value: number;
  per: "oz" | "fl_oz" | "each";
  label: string;
}

/**
 * Price per standard unit so packages of different sizes compare fairly:
 * mass → per oz, volume → per fl oz, count → per each.
 */
export function unitPrice(price: number, packageSize: number, packageUnit: string): UnitPrice | null {
  if (!(price >= 0) || !(packageSize > 0)) return null;
  const dim = unitDimension(packageUnit);
  if (dim === "mass") {
    const oz = convert(packageSize, packageUnit, "oz");
    if (!oz) return null;
    const value = price / oz;
    return { value, per: "oz", label: `$${value.toFixed(3)}/oz` };
  }
  if (dim === "volume") {
    const floz = convert(packageSize, packageUnit, "fl_oz");
    if (!floz) return null;
    const value = price / floz;
    return { value, per: "fl_oz", label: `$${value.toFixed(3)}/fl oz` };
  }
  if (dim === "count") {
    const each = convert(packageSize, packageUnit, "each") ?? packageSize;
    const value = price / each;
    return { value, per: "each", label: `$${value.toFixed(2)}/each` };
  }
  return null;
}
