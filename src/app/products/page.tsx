import type { Metadata } from "next";
import { ProductGuide } from "@/components/product-guide";

export const metadata: Metadata = { title: "라이브커머스 광고 상품" };
export const dynamic = "force-dynamic";

export default function Products() {
  return <ProductGuide page="all" />;
}
