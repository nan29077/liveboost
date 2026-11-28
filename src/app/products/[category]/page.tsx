import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductGuide, productPages, type ProductPage } from "@/components/product-guide";

const categories = ["ads", "packages", "membership"] as const;
type Category = Exclude<ProductPage, "all">;
type Props = { params: Promise<{ category: string }> };

export function generateStaticParams() {
  return categories.map((category) => ({ category }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await params;
  if (!categories.includes(category as Category)) notFound();
  const { name, description } = productPages[category as Category];
  return { title: name, description };
}

export default async function ProductCategory({ params }: Props) {
  const { category } = await params;
  if (!categories.includes(category as Category)) notFound();
  return <ProductGuide page={category as Category} />;
}
